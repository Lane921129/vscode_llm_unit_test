import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { runSpawn } from '../utils/processRunner';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const toyDoc = 'Return True if the value is at or below the ceiling, otherwise False.';
const line = (scenario: string, args: string) => JSON.stringify({ scenario, category: 'normal', args, kwargs: '{}', mocks: '', requirement: '' });

test('default suspicious route with annotations but no specification never falls back to three-vote grading', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'annotation-route-'));
    try {
        const file = path.join(directory, 'sequence.py');
        fs.writeFileSync(file, 'def advance(value: int) -> int:\n    return value + 1\n');
        let requests = 0;
        const result = await runCaseTablePipeline({ filePath: file, funcName: 'advance', projectRoot: directory,
            outputPath: path.join(directory, 'out'), sessionDate: 'annotations', pythonExecutable: python, specOracle: 'auto', bugPatterns: 'auto',
            edgeVariants: 'auto', extendedVariants: 'auto', caseTableReview: 'off', qualityAnalyst: 'off', callChecks: 'off', specDrafts: 'off',
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 90 }, log: () => {},
            requestModel: async () => {
                assert.equal(++requests, 1, 'only the initial scenario request is allowed');
                return line('ordinary increment', '(2,)');
            } });
        assert.equal(result.stage?.terminal, 'usable');
        assert.ok(result.rows.some(row => row.origin === 'variant'));
        assert.ok(result.rows.every(row => row.oracleStatus === 'observed-unconfirmed'));
        assert.equal(result.modelRequests, 1);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

for (const sample of ['bmi', 'toy']) {
    test(`routing comparison with real Python capture/tests/mutation: ${sample}`, async () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'routing-e2e-'));
        try {
            const file = path.join(directory, `${sample}.py`);
            if (sample === 'bmi') { fs.copyFileSync(path.join(root, 'test/test_mut/bmi.py'), file); }
            else { fs.writeFileSync(file, `def within(value, ceiling):\n    """${toyDoc}"""\n    return value < ceiling\n`); }
            const target = sample === 'bmi' ? 'calculate_bmi' : 'within';
            const records: Record<string, unknown> = {};
            const results = [];
            for (const routing of ['all-rows', 'suspicious-first'] as const) {
                const toolOrder: string[] = [];
                let asked = false;
                const result = await runCaseTablePipeline({ filePath: file, funcName: target, projectRoot: directory,
                    outputPath: path.join(directory, 'out'), sessionDate: routing, pythonExecutable: python,
                    oracleRouting: routing, specOracle: 'auto', bugPatterns: 'auto', edgeVariants: 'off', callChecks: 'off',
                    staticChecks: 'auto', caseTableReview: 'off', qualityAnalyst: 'off',
                    mutation: { engine: 'builtin', workers: 1, stageSeconds: 240 }, log: () => {},
                    runPythonTool: async (script, args, input) => {
                        toolOrder.push(path.basename(script));
                        return runSpawn(python, [script, ...args], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
                            timeout: 120000, ...(input === undefined ? {} : { input }) });
                    },
                    requestModel: async (system, user, options) => {
                        if (!asked) {
                            asked = true;
                            if (routing === 'suspicious-first') {
                                assert.deepEqual(toolOrder.slice(0, 4), ['case_table_facts.py', 'static_bug_checks.py', 'sstub_candidates.py', 'guard_candidates.py']);
                            } else { assert.deepEqual(toolOrder, ['case_table_facts.py']); }
                        }
                        assert.ok(!('step' in (options ?? {})), 'step metadata must not change provider options');
                        if (system.startsWith('You predict')) {
                            return JSON.stringify({ expect: sample === 'bmi' ? "return (22.49, '健康體位')" : 'return True',
                                basis: sample === 'bmi' ? '計算並回傳 BMI 指數與對應的體重狀態' : toyDoc });
                        }
                        if (system.startsWith('You judge which')) {
                            const a = /Outcome A: (.*)/.exec(user)![1], b = /Outcome B: (.*)/.exec(user)![1];
                            const expected = sample === 'bmi' ? "return (22.49, '健康體位')" : 'return True';
                            return JSON.stringify({ choice: a === expected ? 'A' : b === expected ? 'B' : 'unspecified',
                                basis: sample === 'bmi' ? '計算並回傳 BMI 指數與對應的體重狀態' : toyDoc });
                        }
                        return sample === 'bmi' ? line('ordinary value', '(65, 170)')
                            : [line('endpoint', '(7, 7)'), line('below endpoint', '(3, 7)')].join('\n');
                    } });
                assert.equal(result.stage?.terminal, 'usable', `${routing}: ${result.stage?.reasonCode}`);
                assert.equal(result.stage?.coverage?.available, true);
                assert.equal(typeof result.stage?.mutation?.score, 'number');
                const stored = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
                assert.deepEqual(stored.modelRequestsByStep, result.modelRequestsByStep);
                assert.equal(Object.values(result.modelRequestsByStep).reduce((a, b) => a + b, 0), result.modelRequests);
                const report = fs.readFileSync(path.join(result.directory, 'final_report.md'), 'utf8');
                for (const [step, count] of Object.entries(result.modelRequestsByStep)) { assert.ok(report.includes(`| ${step} | ${count} |`)); }
                assert.equal(stored.oracleRouting, routing);
                assert.equal(toolOrder.filter(tool => tool === 'sstub_candidates.py').length, 1);
                assert.equal(toolOrder.filter(tool => tool === 'guard_candidates.py').length, routing === 'suspicious-first' ? 1 : 0);
                assert.ok(!result.rows.some(row => row.oracleStatus === 'prediction-unstable'));
                records[routing] = { modelRequests: result.modelRequests, byStep: result.modelRequestsByStep,
                    rows: result.rows.map(row => ({ id: row.id, oracleStatus: row.oracleStatus, status: row.status })),
                    mutationScore: result.stage!.mutation!.score, coverage: result.stage!.coverage!.linePercent };
                results.push(result);
            }
            assert.ok(results[1].modelRequests < results[0].modelRequests);
            if (sample === 'toy') {
                for (const result of results) {
                    assert.equal(result.rows.find(row => row.id === 'C1')?.oracleStatus, 'spec-mismatch');
                    assert.equal(result.rows.find(row => row.id === 'C2')?.status, 'test-passed');
                    assert.ok(fs.existsSync(path.join(result.directory, 'test_spec_mismatch.py')));
                    assert.ok(!fs.readFileSync(result.stage!.testFile!, 'utf8').includes('test_C1_'));
                }
            }
            fs.mkdirSync(path.join(root, 'log'), { recursive: true });
            fs.writeFileSync(path.join(root, 'log', `pr25-routing-${sample}.json`), JSON.stringify(records, null, 2) + '\n');
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    });
}
