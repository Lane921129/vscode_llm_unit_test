/**
 * PR #34 tests:
 * 1. oracleMode ('teacher' | 'hybrid') defaults and individual setting overrides.
 * 2. expectedSource derivation and Chinese labels in final_report.md and 報告.md.
 * 3. Per-row capture-timeout isolation (one timed-out row does not fail the function;
 *    enters confirmation_queue.json as type 'timeout'; all-timeout fails cleanly).
 */
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { readOracleMode, resolveOracleModeSettings } from '../pipeline/caseTable/caseTableSettings';
import { CaseRow, deriveExpectedSource } from '../pipeline/caseTable/caseTable';
import { expectedSourceLabel, renderReadableHead } from '../pipeline/caseTable/readableReport';
import { renderReadableBatchReport } from '../pipeline/readableBatchReport';
import { readConfirmationQueue } from '../pipeline/caseTable/confirmationQueue';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);

test('PR #34: oracleMode resolution defaults and explicit overrides', () => {
    assert.equal(readOracleMode(undefined), 'teacher');
    assert.equal(readOracleMode('teacher'), 'teacher');
    assert.equal(readOracleMode('hybrid'), 'hybrid');
    assert.throws(() => readOracleMode('unknown'), /oracleMode must be teacher or hybrid/);

    assert.deepEqual(resolveOracleModeSettings({ oracleMode: 'teacher' }), {
        oracleMode: 'teacher',
        specFirst: 'auto',
        bugPatterns: 'off',
        nonSuspiciousScan: 'off'
    });
    assert.deepEqual(resolveOracleModeSettings({ oracleMode: 'hybrid' }), {
        oracleMode: 'hybrid',
        specFirst: 'off',
        bugPatterns: 'auto',
        nonSuspiciousScan: 'auto'
    });
    // Legacy programmatic callers without oracleMode stay hybrid.
    assert.deepEqual(resolveOracleModeSettings({}), {
        oracleMode: 'hybrid',
        specFirst: 'off',
        bugPatterns: 'auto',
        nonSuspiciousScan: 'auto'
    });
    // Individual overrides win over oracleMode.
    assert.deepEqual(resolveOracleModeSettings({ oracleMode: 'teacher', bugPatterns: 'auto', nonSuspiciousScan: 'auto' }), {
        oracleMode: 'teacher',
        specFirst: 'auto',
        bugPatterns: 'auto',
        nonSuspiciousScan: 'auto'
    });
    assert.deepEqual(resolveOracleModeSettings({ oracleMode: 'hybrid', specFirst: 'auto' }), {
        oracleMode: 'hybrid',
        specFirst: 'auto',
        bugPatterns: 'auto',
        nonSuspiciousScan: 'auto'
    });
});

test('PR #34: expectedSource derivation and Chinese labels in final_report.md and 報告.md', t => {
    const base: CaseRow = {
        id: 'C1', origin: 'analyst', scenario: 's', category: 'normal',
        call: { args: '(1,)', kwargs: '{}' }, mocks: [], status: 'test-passed'
    };
    const specRefRow: CaseRow = { ...base, id: 'C1', oracleStatus: 'spec-matched', oracleSource: 'spec-first' };
    const docRow: CaseRow = { ...base, id: 'C2', origin: 'docstring-example', oracleStatus: 'spec-matched', oracleSource: 'docstring-example' };
    const pairRow: CaseRow = { ...base, id: 'C3', oracleStatus: 'spec-mismatch', oracleSource: 'pattern-fix' };
    const obsRow: CaseRow = { ...base, id: 'C4', oracleStatus: 'observed-unconfirmed' };
    const timeoutRow: CaseRow = { ...base, id: 'C5', status: 'capture-failed', reason: 'capture-timeout', timeoutMs: 1000, elapsedMs: 1012 };

    assert.equal(deriveExpectedSource(specRefRow), 'spec-reference');
    assert.equal(deriveExpectedSource(docRow), 'docstring-example');
    assert.equal(deriveExpectedSource(pairRow), 'pairwise');
    assert.equal(deriveExpectedSource(obsRow), 'observed');
    assert.equal(deriveExpectedSource(timeoutRow), undefined);

    assert.equal(expectedSourceLabel(specRefRow), '規格（參考實作）');
    assert.equal(expectedSourceLabel(docRow), '規格（docstring 範例）');
    assert.equal(expectedSourceLabel(pairRow), '規格（二選一裁判）');
    assert.equal(expectedSourceLabel(obsRow), '實際結果（未經規格確認）');

    const head = renderReadableHead({
        target: 'demo', rows: [specRefRow, docRow, pairRow, obsRow, timeoutRow],
        terminal: 'usable', reasonCode: 'usable', coveragePercent: 100, mutationScore: 100,
        mutationNotApplicable: false, timing: { modelMs: 1000, toolMs: 500 },
        requestsByStep: { 'spec-first': 3 }, modelRequests: 4, oracleMode: 'teacher'
    }).join('\n');
    assert.match(head, /流程：老師版（預期輸出由看不到程式碼的 LLM 依規格算出）/);
    assert.match(head, /規格（參考實作）/);
    assert.match(head, /規格（docstring 範例）/);
    assert.match(head, /規格（二選一裁判）/);
    assert.match(head, /實際結果（未經規格確認）/);
    assert.match(head, /另有 1 列執行逾時/);

    const batchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr34-batch-report-'));
    t.after(() => fs.rmSync(batchDir, { recursive: true, force: true }));
    const t1 = path.join(batchDir, 'mod_a', 'f1');
    const t2 = path.join(batchDir, 'mod_b', 'f2');
    fs.mkdirSync(t1, { recursive: true });
    fs.mkdirSync(t2, { recursive: true });
    fs.writeFileSync(path.join(t1, 'v2_result.json'), JSON.stringify({
        terminal: 'usable', reasonCode: 'usable', oracleMode: 'teacher',
        rows: { testPassed: 2 }, coverage: { available: true, linePercent: 100 },
        mutation: { score: 100 }, modelRequests: 4, specFirst: { applied: true, skippedReason: null }
    }), 'utf8');
    fs.writeFileSync(path.join(t1, 'case_table.json'), JSON.stringify({
        rows: [
            { ...specRefRow, expectedSource: 'spec-reference' },
            { ...docRow, expectedSource: 'docstring-example' },
            timeoutRow
        ]
    }), 'utf8');
    fs.writeFileSync(path.join(t2, 'v2_result.json'), JSON.stringify({
        terminal: 'usable', reasonCode: 'usable', oracleMode: 'teacher',
        rows: { testPassed: 1 }, coverage: { available: true, linePercent: 100 },
        mutation: { score: 100 }, modelRequests: 1, specFirst: { applied: false, skippedReason: 'no-spec' }
    }), 'utf8');
    fs.writeFileSync(path.join(t2, 'case_table.json'), JSON.stringify({
        rows: [{ ...obsRow, expectedSource: 'observed' }]
    }), 'utf8');
    fs.writeFileSync(path.join(batchDir, 'batch_manifest.json'), JSON.stringify({
        targets: [
            { file: 'mod_a.py', target: 'f1', reportDirectory: 'mod_a/f1' },
            { file: 'mod_b.py', target: 'f2', reportDirectory: 'mod_b/f2' }
        ]
    }), 'utf8');

    const batchMd = renderReadableBatchReport(batchDir);
    assert.match(batchMd, /流程：老師版（預期輸出由看不到程式碼的 LLM 依規格算出）/);
    assert.match(batchMd, /預期值來源：規格（參考實作） 1 列、規格（docstring 範例） 1 列、規格（二選一裁判） 0 列、實際結果（未經規格確認） 1 列/);
    assert.match(batchMd, /規格先行不適用：1 個函式（沒有規格 1 題）/);
    assert.match(batchMd, /這個輸入在時限內跑不完/);
});

test('PR #34: single-row capture-timeout isolates only that row and records confirmation queue item', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pr34-row-timeout-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'loop_demo.py');
    fs.writeFileSync(filePath, [
        'def countdown(n: int) -> int:',
        '    """Return 0 when n >= 0; raise ValueError when n < 0."""',
        '    if n < 0:',
        '        raise ValueError("negative")',
        '    if n == 999:',
        '        while True:',
        '            pass',
        '    return 0',
        ''
    ].join('\n'), 'utf8');

    const result = await runCaseTablePipeline({
        filePath, funcName: 'countdown', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'timeout', pythonExecutable: python,
        oracleMode: 'hybrid', specOracle: 'off', bugPatterns: 'off', nonSuspiciousScan: 'off',
        staticChecks: 'off', edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off',
        caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off', confirmationQueue: 'auto',
        captureTimeoutMs: 1200,
        log: () => undefined,
        requestModel: async () => [
            JSON.stringify({ scenario: '正常正數', category: 'normal', args: '(5,)', kwargs: '{}', mocks: '', requirement: '' }),
            JSON.stringify({ scenario: '會卡住的無窮迴圈輸入', category: 'boundary', args: '(999,)', kwargs: '{}', mocks: '', requirement: '' }),
            JSON.stringify({ scenario: '負數拋錯', category: 'error', args: '(-1,)', kwargs: '{}', mocks: '', requirement: '' })
        ].join('\n')
    });

    assert.equal(result.stage?.terminal, 'usable');
    const c1 = result.rows.find(r => r.id === 'C1');
    const c2 = result.rows.find(r => r.id === 'C2');
    const c3 = result.rows.find(r => r.id === 'C3');
    assert.equal(c1?.status, 'test-passed');
    assert.equal(c2?.status, 'capture-failed');
    assert.equal(c2?.reason, 'capture-timeout');
    assert.equal(typeof c2?.timeoutMs, 'number');
    assert.equal(typeof c2?.elapsedMs, 'number');
    assert.equal(c3?.status, 'test-passed');

    const queue = readConfirmationQueue(result.directory);
    const timeoutItem = queue.items.find(item => item.type === 'timeout');
    assert.ok(timeoutItem, 'timed-out row must enter confirmation_queue.json as type timeout');
    assert.equal(timeoutItem?.rowId, 'C2');
    assert.equal(timeoutItem?.reason, '這個輸入在時限內跑不完');
    assert.equal(typeof timeoutItem?.timeoutMs, 'number');
    assert.equal(typeof timeoutItem?.elapsedMs, 'number');
});

test('PR #34: when all rows time out, the function fails cleanly with no-passing-row-tests', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pr34-all-timeout-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'hang_all.py');
    fs.writeFileSync(filePath, [
        'def always_hang(n: int) -> int:',
        '    while True:',
        '        pass',
        ''
    ].join('\n'), 'utf8');

    const result = await runCaseTablePipeline({
        filePath, funcName: 'always_hang', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'timeout-all', pythonExecutable: python,
        oracleMode: 'hybrid', specOracle: 'off', bugPatterns: 'off', nonSuspiciousScan: 'off',
        staticChecks: 'off', edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off',
        caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off', confirmationQueue: 'auto',
        captureTimeoutMs: 1000,
        log: () => undefined,
        requestModel: async () => JSON.stringify({ scenario: '無窮迴圈', category: 'normal', args: '(1,)', kwargs: '{}', mocks: '', requirement: '' })
    });

    assert.equal(result.stage?.terminal, 'failed');
    assert.equal(result.stage?.reasonCode, 'no-passing-row-tests');
    assert.equal(result.rows[0].status, 'capture-failed');
    assert.equal(result.rows[0].reason, 'capture-timeout');
});
