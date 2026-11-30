import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline, SpecOracleSetting } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { AnalysisStageError } from '../utils/executionFailureCategory';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const line = (fields: Record<string, string>) => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...fields });
const DOCSTRING = 'Return value, but never more than high.\n\n    Values equal to high are returned unchanged.\n    ';
const buggy = (doc: boolean) => `def clamp(value, high=10):\n${doc ? `    """${DOCSTRING}"""\n` : ''}    if value >= high:\n        return high - 1\n    return value\n`;
const scenario = [line({ scenario: 'value below high', category: 'normal', args: '(5,)' }),
    line({ scenario: 'value equal to high', category: 'boundary', args: '(10,)' })].join('\n');
const spec = (expect: string, basis: string) => JSON.stringify({ expect, basis });
const callOf: Record<string, string> = { 'value below high': 'clamp(5)', 'value equal to high': 'clamp(10)' };

async function run(source: string, specReplies: Record<string, (string | Error)[]>, setting: SpecOracleSetting = 'auto') {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-spec-'));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'limits.py'), source, 'utf8');
    const specPrompts: string[] = [];
    let scenarioRequests = 0;
    const messages: Record<string, any>[] = [];
    try {
        const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', caseTableReview: 'off', edgeVariants: 'off', bugPatterns: 'off',
            filePath: path.join(project, 'limits.py'), funcName: 'clamp', projectRoot: project, outputPath: path.join(directory, 'out'),
            sessionDate: 'spec', pythonExecutable: python, specOracle: setting, qualityAnalyst: 'off', log: () => undefined,
            postMessage: message => messages.push(message),
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
            requestModel: async (system, user, options) => {
                assert.equal(options?.temperature, system.startsWith('You predict') ? 0.7 : undefined,
                    'only spec predictions carry a temperature (0.7)');
                if (system.startsWith('You predict')) {
                    specPrompts.push(system + '\n' + user);
                    assert.ok(!/Scenario:|value below high|value equal to high/.test(user), 'spec prompts carry no scenario text');
                    const key = Object.keys(specReplies).find(name => user.includes(`Call: ${callOf[name]}`))!;
                    const reply = specReplies[key].shift();
                    if (reply === undefined) { throw new Error(`no spec reply for ${key}`); }
                    if (reply instanceof Error) { throw reply; }
                    return reply;
                }
                scenarioRequests += 1;
                return scenario;
            }
        });
        const files = (name: string) => fs.existsSync(path.join(result.directory, name)) ? fs.readFileSync(path.join(result.directory, name), 'utf8') : null;
        return { result, specPrompts, scenarioRequests, messages, files, table: readCaseTable(result.directory),
            formal: fs.readFileSync(result.stage!.testFile!, 'utf8') };
    } finally { setTimeout(() => fs.rmSync(directory, { recursive: true, force: true }), 0); }
}

test('a boundary bug is listed as spec-mismatch and kept out of the formal tests; prompts stay blind', async () => {
    const sentence = 'Values equal to high are returned unchanged.';
    const { result, specPrompts, messages, files, table, formal } = await run(buggy(true), {
        'value below high': Array(3).fill(spec('return 5', 'Return value, but never more than high.')),
        'value equal to high': Array(3).fill(spec('return 10', sentence))
    });
    assert.equal(specPrompts.length, 6, 'k = 3 independent predictions per row');
    for (const prompt of specPrompts) {
        assert.ok(!prompt.includes('high - 1') && !prompt.includes('value >= high'), 'no function body in the spec prompt');
        assert.ok(!/\b9\b/.test(prompt) && !/verified|已驗證/i.test(prompt));
    }
    assert.deepEqual(table.rows.map(row => [row.id, row.status, row.oracleStatus]), [['C1', 'test-passed', 'spec-matched'], ['C2', 'captured', 'spec-mismatch']]);
    assert.deepEqual(table.rows[1].expected, { kind: 'return', value: '10', source: 'spec', confirmedBySpec: true });
    assert.deepEqual(table.rows[1].actual, { kind: 'return', value: '9' });
    assert.ok(formal.includes('def test_c1') && !formal.includes('def test_c2'), 'spec-mismatch rows are not in the formal test file');
    assert.match(files('test_spec_mismatch.py')!, /def test_c2[\s\S]*self\.assertEqual\(result, 10\)/);
    const report = JSON.parse(files('spec_mismatch.json')!);
    assert.equal(report.specMismatch.length, 1);
    assert.equal(report.specMismatch[0].predictions[0].basisVerified, true);
    assert.equal(result.specMismatch!.specMismatchCount, 1);
    assert.equal(JSON.parse(files('function_knowledge.json')!).specMismatchCount, 1);
    assert.equal(result.stage!.terminal, 'usable');
    assert.equal(path.relative(result.directory, result.stage!.testFile!).replace(/\\/g, '/'), 'r/t.py');
    assert.equal(JSON.parse(files('v2_result.json')!).testFile, 'r/t.py');
    const card = messages.find(message => message.command === 'updateOutcome');
    assert.equal(card!.caseTable.specMismatch, 1);
    assert.equal(card!.caseTable.specMismatchDetails.mismatches[0].expected, 'return 10');
    assert.equal(card!.caseTable.specMismatchDetails.mismatches[0].actual, 'return 9');
    assert.equal(result.specMismatch!.testFile, path.join(result.directory, 'test_spec_mismatch.py'));

});

test('an unverifiable basis becomes needs-review with the observed value; disagreeing predictions are unstable', async () => {
    const { table, files, formal } = await run(buggy(true), {
        'value below high': [spec('return 5', 'Return value, but never more than high.'), spec('return 6', 'Return value, but never more than high.'),
            spec('return 5', 'Return value, but never more than high.')],
        'value equal to high': Array(3).fill(spec('return 10', 'The name clamp suggests it.'))
    });
    assert.deepEqual(table.rows.map(row => [row.id, row.status, row.oracleStatus]), [['C1', 'test-passed', 'prediction-unstable'], ['C2', 'test-passed', 'needs-review']]);
    assert.deepEqual(table.rows[1].expected, { kind: 'return', value: '9', source: 'observed', confirmedBySpec: false });
    assert.match(formal, /def test_c2[\s\S]*self\.assertEqual\(result, 9\)/);
    assert.equal(JSON.parse(files('spec_mismatch.json')!).needsReview.length, 1);
    assert.equal(files('test_spec_mismatch.py'), null);
});

test('without a docstring, or with specOracle off, no spec prediction is requested at all', async () => {
    const noDoc = await run(buggy(false), {});
    assert.equal(noDoc.specPrompts.length, 0);
    assert.equal(noDoc.result.specOracleUsed, false);
    assert.ok(noDoc.table.rows.every(row => row.oracleStatus === 'observed-unconfirmed'));
    const off = await run(buggy(true), {}, 'off');
    assert.equal(off.specPrompts.length, 0);
    assert.equal(off.scenarioRequests, 1);
    assert.ok(off.table.rows.every(row => row.oracleStatus === 'observed-unconfirmed'));
});

test('a spec request that still fails with HTTP 503 after retries leaves only that row without a spec judgment', async () => {
    const exhausted = new AnalysisStageError('model-api', 'model-request', 'API server error (HTTP 503)', { httpStatus: 503 });
    const { result, files, table, formal } = await run(buggy(true), {
        'value below high': Array(3).fill(spec('return 5', 'Return value, but never more than high.')),
        'value equal to high': [exhausted]
    });
    assert.deepEqual(table.rows.map(row => [row.id, row.status, row.oracleStatus]),
        [['C1', 'test-passed', 'spec-matched'], ['C2', 'test-passed', 'observed-unconfirmed']]);
    assert.deepEqual(table.rows[1].expected, { kind: 'return', value: '9', source: 'observed', confirmedBySpec: false });
    assert.match(formal, /def test_c2[\s\S]*self\.assertEqual\(result, 9\)/);
    assert.equal(result.stage!.terminal, 'usable');
    const summary = JSON.parse(files('v2_result.json')!);
    assert.deepEqual(summary.specOracle.requestFailures, { count: 1, reasonCodes: { 'http-503': 1 }, rowIds: ['C2'] });
    assert.deepEqual(summary.optionalModelFailures.count, 0);
    assert.match(files('final_report.md')!, /Spec requests failed[^\n]*1 rows without a spec judgment \(C2; http-503 ×1\)/);
});

test('a spec request failure that is not a model failure still aborts the target', async () => {
    await assert.rejects(run(buggy(true), {
        'value below high': Array(3).fill(spec('return 5', 'Return value, but never more than high.')),
        'value equal to high': [new Error('spec tool crashed')]
    }), /spec tool crashed/);
    const budget = new AnalysisStageError('timeout', 'target-budget', 'target deadline reached', { reasonCode: 'target-deadline' });
    await assert.rejects(run(buggy(true), {
        'value below high': Array(3).fill(spec('return 5', 'Return value, but never more than high.')),
        'value equal to high': [budget]
    }), (error: unknown) => error === budget);
});

test('the readable final_report.md opens with a conclusion naming the possible bug and ends with the glossary', async () => {
    const { files } = await run(buggy(true), {
        'value below high': Array(3).fill(spec('return 5', 'Return value, but never more than high.')),
        'value equal to high': Array(3).fill(spec('return 10', 'Values equal to high are returned unchanged.'))
    });
    const report = files('final_report.md')!;
    const order = ['# clamp 測試報告', '## 結論', '## 測資', '## 時間與請求數', '## 量測紀錄（原始欄位）', '## 附錄', '## 名詞說明'];
    const positions = order.map(heading => report.indexOf(heading));
    assert.ok(positions.every(position => position >= 0), JSON.stringify(positions));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'sections appear in the planned order');
    assert.match(report, /## 結論\n\n交出 1 個測試，覆蓋率 [\d.]+%，突變分數 [\d.]+%。發現 1 個可能的 bug：輸入 `clamp\(10\)` 時規格要求 `10`，實際是 `9`。/);
    assert.match(report, /\| C2 \| value equal to high \| `clamp\(10\)` \| `10` \| 規格不符 \| 規格不符，未放進正式測試/);
    assert.match(report, /\| C1 \| value below high \| `clamp\(5\)` \| `5` \| 規格確認 \| 已交出測試 \|/);
    assert.match(report, /- 模型時間 [\d.]+ (秒|分鐘)；程式執行時間 [\d.]+ (秒|分鐘)；總時間 /);
    assert.match(report, /- \[spec_mismatch\.md\]\(spec_mismatch\.md\)/);
    assert.ok(report.trimEnd().endsWith(report.slice(report.indexOf('## 名詞說明')).trimEnd()), 'the glossary is the last section');
    assert.match(report, /- Terminal: \*\*usable\*\*/, 'the original measurement lines are kept');
});
