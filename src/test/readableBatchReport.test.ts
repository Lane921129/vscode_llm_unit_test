import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { appendReadableTail, callText, oracleLabel, renderReadableHead, rowStatusLabel } from '../pipeline/caseTable/readableReport';
import { renderReadableBatchReport, summarizeCaseTableTarget } from '../pipeline/readableBatchReport';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { BatchJournal } from '../pipeline/batchJournal';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const write = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
};
const row = (id: string, fields: Partial<CaseRow>): CaseRow => ({ id, origin: 'analyst', scenario: `scenario ${id}`, category: 'normal',
    call: { args: '([1, 2, -4, 5],)', kwargs: '{}' }, mocks: [], status: 'test-passed', ...fields } as CaseRow);

test('calls, sources and statuses read as plain Chinese; simple keyword dicts become keyword arguments', () => {
    assert.equal(callText('below_zero', row('C1', {})), 'below_zero([1, 2, -4, 5])');
    assert.equal(callText('Box.grow', row('C1', { call: { args: '(5,)', kwargs: "{'high': 10, 'label': 'a, b'}" } })), "grow(5, high=10, label='a, b')");
    assert.equal(callText('f', row('C1', { call: { args: '()', kwargs: '{**base}' } })), 'f(**{**base})');
    assert.equal(callText('f', row('C1', { call: { needsSetup: 'an open file' } })), '（需要前置設定：an open file）');
    assert.equal(oracleLabel({ oracleStatus: 'observed-unconfirmed' }), '實際結果（未經規格確認）');
    assert.equal(oracleLabel({ oracleStatus: 'spec-matched', oracleSource: 'user' }), '規格確認（使用者確認）');
    assert.equal(rowStatusLabel({ status: 'capture-failed', reason: 'unknown-dependency' }), '無法執行：用到未知的外部依賴');
    const head = renderReadableHead({ target: 'below_zero', terminal: 'failed', reasonCode: 'no-valid-case-rows', coveragePercent: null,
        mutationScore: null, mutationNotApplicable: false, timing: { modelMs: 1500, toolMs: 61000 }, requestsByStep: { analyst: 2, review: 0 }, modelRequests: 2,
        rows: [] }).join('\n');
    assert.match(head, /沒有交出可用的測試：模型沒有產生任何格式正確的測資列。/);
    assert.match(head, /- 模型時間 1\.5 秒；程式執行時間 1\.0 分鐘。/);
    assert.match(head, /- 模型請求共 2 次：analyst 2。/);
});

test('報告.md lists the summary, each function, possible bugs with quotes, votes and fix, items to confirm and grouped failures', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-batch-'));
    try {
        write(path.join(root, 'batch_manifest.json'), { startedAt: '2026-11-28T00:00:00Z', finishedAt: '2026-11-28T00:10:00Z', targets: [
            { file: 'pkg/bank.py', target: 'below_zero', terminalStatus: 'usable', reportDirectory: 'bank/below_zero' },
            { file: 'pkg/xor.py', target: 'string_xor', terminalStatus: 'failed', reportDirectory: 'xor/string_xor' },
            { file: 'pkg/empty.py', target: 'noop', terminalStatus: 'usable', reportDirectory: 'empty/noop' }] });
        const bank = path.join(root, 'bank', 'below_zero');
        write(path.join(bank, 'v2_result.json'), { terminal: 'usable', reasonCode: 'usable', rows: { testPassed: 8 }, modelRequests: 31,
            coverage: { available: true, linePercent: 100 }, mutation: { score: 85.71428571428571 } });
        write(path.join(bank, 'final_report.md'), '# report\n');
        write(path.join(bank, 'case_table.json'), { rows: [
            row('C8', { status: 'captured', oracleStatus: 'spec-mismatch', oracleSource: 'pattern-fix', expected: { kind: 'return', value: 'True', source: 'spec', confirmedBySpec: true },
                actual: { kind: 'return', value: 'False' } }),
            row('C9', { oracleStatus: 'needs-review', downgradeReason: 'representation-only' })] });
        write(path.join(bank, 'pattern_findings.json'), { findings: [{ rowId: 'C8', decision: 'alternative-supported', line: 7, before: 'if balance < 0:', after: 'if balance <= 0:',
            votes: [1, 2, 3].map(() => ({ supports: 'alternative', basisVerified: true, basis: 'return True when the balance falls below zero' })) }] });
        write(path.join(bank, 'review.json'), { flags: [{ id: 'C3', reason: 'Returns True when balance equals zero.' }] });
        write(path.join(bank, 'role_events.jsonl'), [{ stage: 'model-request', status: 'completed', detail: { elapsedMs: 30000 } }].map(item => JSON.stringify(item)).join('\n'));
        write(path.join(bank, 'tool_timings.jsonl'), [{ status: 'requested', elapsedMs: 0, timeoutMs: 900000, limitedByTarget: true },
            { status: 'completed', elapsedMs: 4000, timeoutMs: 900000, limitedByTarget: true },
            { status: 'completed', elapsedMs: 2000, timeoutMs: 800000, limitedByTarget: true }].map(item => JSON.stringify(item)).join('\n'));
        write(path.join(root, 'xor', 'string_xor', 'v2_result.json'), { terminal: 'failed', reasonCode: 'no-valid-case-rows', rows: { testPassed: 0 }, modelRequests: 2,
            coverage: null, mutation: { score: null, failure: null } });
        write(path.join(root, 'empty', 'noop', 'v2_result.json'), { terminal: 'usable', reasonCode: 'usable', rows: { testPassed: 1 }, modelRequests: 1,
            coverage: { available: true, linePercent: 100 }, mutation: { score: null, reasonCode: 'no-scorable-mutants' } });
        const report = renderReadableBatchReport(root);
        assert.match(report, /- 函式數：3；交出可用測試：2。/);
        assert.match(report, /- 可能的 bug：1 個函式、共 1 列（規格不符）；待確認：2 項（審查員意見不計入 bug 數）。/);
        assert.match(report, /- 平均突變分數：42\.9%（所有函式平均，失敗算 0；沒有可計分突變體而排除 1 題）；只算有分數的函式：85\.7%（1 題）。/);
        assert.match(report, /- 時間：總時間 10\.0 分鐘；模型時間 30\.0 秒；程式執行時間 6\.0 秒。/);
        assert.match(report, /- 模型請求：共 34 次；平均每個函式 11\.3 次。/);
        assert.match(report, /\| pkg\/bank\.py \| below_zero \| 可能有 bug \| 8 \| 100% \| 85\.7% \| 1 \| 31 \| 約 1\.7 分鐘 \| \[報告\]\(bank\/below_zero\/final_report\.md\) \|/);
        assert.match(report, /\| pkg\/empty\.py \| noop \| 交出測試 \| 1 \| 100% \| 不適用 \|/);
        assert.match(report, /- 輸入：`below_zero\(\[1, 2, -4, 5\]\)`\n- 規格要求：`True`；實際結果：`False`\n- 規格原文：「return True when the balance falls below zero」\n- 投票：二選一投票 3 票中 3 票支持規格\n- 建議修正（候選/);
        assert.match(report, /`if balance < 0:` → `if balance <= 0:`/);
        assert.match(report, /- `below_zero` C9（降級）：.*只差在寫法/);
        assert.match(report, /- `below_zero` C3（審查員意見）：Returns True when balance equals zero\.（審查員意見，未經規格裁判確認，不計入 bug 數）/);
        assert.match(report, /### 模型沒有產生任何格式正確的測資列（`no-valid-case-rows`，1 題）\n\n- 建議：查看 case_table_rejections\.json/);
        assert.ok(report.trimEnd().endsWith(report.slice(report.indexOf('## 名詞說明')).trimEnd()));
        assert.deepEqual(summarizeCaseTableTarget(bank, 'below_zero'), { included: true, outcome: '可用（交出測試）', reason: '可能有 1 個 bug（規格不符）',
            coverage: '100%', mutation: '85.7%' });
        assert.equal(summarizeCaseTableTarget(path.join(root, 'empty', 'noop'), 'noop')!.mutation, '不適用（沒有可計分的突變體）');
        assert.equal(summarizeCaseTableTarget(path.join(root, 'xor', 'string_xor'), 'string_xor')!.reason, '模型沒有產生任何格式正確的測資列');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('readable reports redact credentials and email without changing source records, metrics or relative links', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-report-privacy-'));
    const secret = 'sk-' + 'fixture'.repeat(6), email = 'private-person' + '@example.invalid';
    const opaqueSecret = 'private-fixture-credential-without-provider-prefix';
    const rows = [row('C1', { scenario: email, call: { args: `('${secret}',)`, kwargs: '{}' }, actual: { kind: 'return', value: `'${secret}'` } }),
        row('C2', { scenario: 'preserved input', actual: { kind: 'return', value: '1' } })];
    try {
        const head = renderReadableHead({ target: 'f', terminal: 'usable', reasonCode: 'usable', rows, coveragePercent: 100,
            mutationScore: 80, mutationNotApplicable: false, timing: { modelMs: 0, toolMs: 0 }, requestsByStep: { analyst: 1 }, modelRequests: 1 }).join('\n');
        assert.ok(!head.includes(secret)); assert.ok(!head.includes(email));
        assert.match(head, /preserved input/); assert.match(head, /覆蓋率 100%/);
        write(path.join(root, 'batch_manifest.json'), { targets: [{ file: 'pkg/sample.py', target: 'f',
            terminalStatus: 'usable', reportDirectory: 'sample/f' }] });
        const directory = path.join(root, 'sample', 'f');
        write(path.join(directory, 'final_report.md'), `# report\n${opaqueSecret}\n${email}\n[link](sample/f/final_report.md)\n`);
        write(path.join(directory, 'v2_result.json'), { terminal: 'usable', rows: { testPassed: 2 }, modelRequests: 1,
            coverage: { available: true, linePercent: 100 }, mutation: { score: 80 } });
        write(path.join(directory, 'case_table.json'), { rows });
        write(path.join(directory, 'review.json'), { flags: [{ id: 'C1', reason: `${email}: ${secret}` },
            { id: 'C2', reason: opaqueSecret }] });
        const file = path.join(directory, 'case_table.json'), before = fs.readFileSync(file, 'utf8');
        const report = renderReadableBatchReport(root, [opaqueSecret]);
        assert.ok(!report.includes(secret)); assert.ok(!report.includes(email));
        assert.ok(!report.includes(opaqueSecret));
        assert.match(report, /100%/); assert.match(report, /80%/);
        assert.ok(report.includes('[報告](sample/f/final_report.md)'), 'privacy must preserve project-relative report links');
        assert.equal(fs.readFileSync(file, 'utf8'), before, 'redaction is presentation only');
        appendReadableTail(directory, [opaqueSecret]);
        const finalReport = fs.readFileSync(path.join(directory, 'final_report.md'), 'utf8');
        assert.ok(!finalReport.includes(opaqueSecret)); assert.ok(!finalReport.includes(email));
        assert.ok(finalReport.includes('[link](sample/f/final_report.md)'));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('batch report errors are redacted before truncation and transient keys never enter the journal', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-error-privacy-'));
    const reports = require('../pipeline/readableBatchReport');
    const original = reports.writeReadableBatchReport;
    const secret = 'opaque-fixture-' + 'credential'.repeat(12);
    try {
        reports.writeReadableBatchReport = () => { throw new Error('x'.repeat(290) + secret); };
        const journal = new BatchJournal(root, root, { model: 'fixture', buildTimestamp: 'fixed', python: 'python' });
        journal.start(); journal.finish('completed', [secret]);
        const report = fs.readFileSync(path.join(root, '報告.md'), 'utf8');
        assert.ok(!report.includes('opaque-fixture-'), 'even a truncated credential prefix must not leak');
        assert.match(report, /withheld-sensitive-content/);
        assert.ok(!fs.readFileSync(path.join(root, 'batch_manifest.json'), 'utf8').includes(secret));
        assert.match(report, /batch_summary\.md/);
    } finally { reports.writeReadableBatchReport = original; fs.rmSync(root, { recursive: true, force: true }); }
});

test('an unwritable readable report and fallback preserve the completed batch and its existing summary', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-report-unwritable-'));
    const warn = console.warn, warnings: unknown[][] = [];
    try {
        const journal = new BatchJournal(root, root, { model: 'fixture', buildTimestamp: 'fixed', python: 'python' });
        journal.start();
        fs.mkdirSync(path.join(root, '報告.md'));
        console.warn = (...messages: unknown[]) => { warnings.push(messages); };
        assert.doesNotThrow(() => journal.finish('completed'));
        assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'batch_manifest.json'), 'utf8')).status, 'completed');
        assert.ok(fs.readFileSync(path.join(root, 'batch_summary.md'), 'utf8').length > 0);
        assert.equal(warnings.length, 1);
        assert.match(String(warnings[0][0]), /batch_summary\.md/);
    } finally { console.warn = warn; fs.rmSync(root, { recursive: true, force: true }); }
});

test('known secrets are redacted before every function report disk write while execution records stay intact', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-report-before-write-'));
    const secret = 'opaque-before-write-' + 'credential'.repeat(6);
    const file = path.join(root, 'sample.py');
    fs.writeFileSync(file, 'def echo(value):\n    return value\n');
    const disk = require('node:fs') as { writeFileSync: typeof fs.writeFileSync };
    const original = disk.writeFileSync, writes: string[] = [];
    try {
        disk.writeFileSync = (...args: Parameters<typeof fs.writeFileSync>) => {
            if (typeof args[0] === 'string' && path.basename(args[0]) === 'final_report.md') { writes.push(String(args[1])); }
            original(...args);
        };
        const result = await runCaseTablePipeline({ filePath: file, funcName: 'echo', projectRoot: root,
            outputPath: path.join(root, 'out'), sessionDate: 'privacy', knownSecrets: [secret],
            pythonExecutable: resolvePythonExecutable(undefined, path.resolve(__dirname, '../..')),
            caseTableReview: 'off', qualityAnalyst: 'off', specOracle: 'off', edgeVariants: 'off', bugPatterns: 'off',
            specDrafts: 'off', confirmationQueue: 'off', log: () => undefined,
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 30 },
            requestModel: async () => JSON.stringify({ scenario: 'Echo a string', category: 'normal',
                args: `(${JSON.stringify(secret)},)`, kwargs: '{}', mocks: '', requirement: '' }) });
        assert.equal(result.stage!.terminal, 'usable');
        assert.ok(writes.length >= 2, 'observe both the initial report and its finalized version');
        assert.ok(writes.every(content => !content.includes(secret)), 'never write plaintext and clean it up afterwards');
        const table = JSON.parse(fs.readFileSync(path.join(result.directory, 'case_table.json'), 'utf8'));
        assert.ok(table.rows[0].actual.value.includes(secret), 'presentation must not rewrite captured execution data');
    } finally { disk.writeFileSync = original; fs.rmSync(root, { recursive: true, force: true }); }
});
