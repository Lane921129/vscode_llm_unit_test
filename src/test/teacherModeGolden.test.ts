/**
 * PR #34 new golden snapshots:
 * 1. test/fixtures/golden/v2/bmi-teacher-mode.json
 * 2. test/fixtures/golden/v2/row-timeout.json
 *
 * Existing v2 goldens remain untouched (0 diff). Record these two new snapshots
 * only with UPDATE_CASE_TABLE_GOLDEN=1 when the golden file does not exist yet.
 */
import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { readConfirmationQueue } from '../pipeline/caseTable/confirmationQueue';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { CLASS_RULE, bmiRows, referenceReply } from './specFirstFixtures';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const coverageInstalled = spawnSync(python, ['-c', 'import coverage'], { stdio: 'ignore' }).status === 0;
const COVERAGE_MISSING_NOTICE = '[PR34 golden] coverage 套件不存在，覆蓋率成功路徑未驗證 (coverage package missing; coverage success path NOT verified)';

test('v2 golden: bmi-teacher-mode runs spec-first by default with 0 bugPatterns and scan requests', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher-mode-golden-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/spec_first_bmi.py'), filePath);
    let references = 0;
    const result = await runCaseTablePipeline({
        filePath, funcName: 'calculate_bmi', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'golden', pythonExecutable: python,
        oracleMode: 'teacher', specFirstSamples: 3, specOracle: 'auto', oracleRouting: 'suspicious-first',
        edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'off',
        qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off',
        mutation: { engine: 'builtin', workers: 1, stageSeconds: 120 },
        log: () => undefined,
        requestModel: async (system, user, request) => {
            if (request?.role === 'spec-reference') { return referenceReply(references++); }
            if (system.startsWith('You judge')) {
                if (user.includes('Call: calculate_bmi(24, 100)')) {
                    return JSON.stringify({ choice: /Outcome B:.*體重過重/.test(user) ? 'B' : 'A', basis: CLASS_RULE });
                }
                return '{"choice":"unspecified","basis":""}';
            }
            if (system.startsWith('You predict')) { return '{"expect":"unspecified","basis":""}'; }
            if (system.startsWith('You compare')) { return '{"relation":"unspecified","basis":""}'; }
            return bmiRows();
        }
    });

    assert.equal(references, 3);
    assert.equal(result.stage?.terminal, 'usable');
    if (coverageInstalled) {
        assert.equal(result.stage?.coverage?.available, true);
        assert.equal(result.stage?.coverage?.linePercent, 100);
    } else {
        console.log(COVERAGE_MISSING_NOTICE);
        t.diagnostic(COVERAGE_MISSING_NOTICE);
    }

    const v2Result = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
    assert.equal(v2Result.oracleMode, 'teacher');
    assert.deepEqual(v2Result.effectiveOracleSettings, {
        specFirst: 'auto',
        bugPatterns: 'off',
        nonSuspiciousScan: 'off'
    });
    assert.equal(result.modelRequestsByStep.scan, 0, 'nonSuspiciousScan must be off in teacher mode');

    const rows = readCaseTable(result.directory).rows;
    assert.equal(rows.find(row => row.id === 'C3')?.oracleStatus, 'spec-mismatch');
    assert.equal(rows.find(row => row.id === 'C3')?.expectedSource, 'spec-reference');
    assert.equal(rows.find(row => row.id === 'C1')?.expectedSource, 'spec-reference');

    const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
    assert.equal(report.candidateCount, 0, 'bugPatterns must be off in teacher mode');
    const mutation = result.stage!.mutation!, run = mutation.run!;
    const snapshot = {
        scenario: 'bmi-teacher-mode',
        oracleMode: v2Result.oracleMode,
        effectiveOracleSettings: v2Result.effectiveOracleSettings,
        terminal: result.stage!.terminal,
        reasonCode: result.stage!.reasonCode,
        modelRequests: result.modelRequests,
        modelRequestsByStep: result.modelRequestsByStep,
        specFirst: report.specFirst,
        candidateCount: report.candidateCount,
        rows: rows.map(row => ({
            id: row.id, call: row.call, status: row.status, actual: row.actual ?? null,
            expected: row.expected ?? null, expectedSource: row.expectedSource ?? null,
            oracleStatus: row.oracleStatus ?? null, oracleSource: row.oracleSource ?? null,
            specFirst: row.specFirst ?? null, testMethod: row.testMethod ?? null
        })),
        testFile: fs.readFileSync(result.stage!.testFile!, 'utf8').replace(/\r\n/g, '\n'),
        mutation: {
            engine: run.engine, selected: run.counts.selected, executed: run.counts.executed,
            killed: run.counts.killed, survived: run.counts.survived, score: mutation.score
        }
    };
    const golden = path.join(root, 'test/fixtures/golden/v2/bmi-teacher-mode.json');
    if (process.env.UPDATE_CASE_TABLE_GOLDEN === '1' && !fs.existsSync(golden)) {
        fs.mkdirSync(path.dirname(golden), { recursive: true });
        fs.writeFileSync(golden, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    }
    assert.ok(fs.existsSync(golden), `missing v2 golden ${golden}; record it with UPDATE_CASE_TABLE_GOLDEN=1`);
    assert.deepEqual(snapshot, JSON.parse(fs.readFileSync(golden, 'utf8')));
});

test('v2 golden: row-timeout isolates infinite-loop row, delivers other rows and queues timeout item', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'row-timeout-golden-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'row_timeout_fixture.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/row_timeout_fixture.py'), filePath);
    const result = await runCaseTablePipeline({
        filePath, funcName: 'bounded_step', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'golden', pythonExecutable: python,
        oracleMode: 'hybrid', specOracle: 'off', bugPatterns: 'off', nonSuspiciousScan: 'off',
        edgeVariants: 'off', extendedVariants: 'off', callChecks: 'off', staticChecks: 'off',
        qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off', confirmationQueue: 'auto',
        captureTimeoutMs: 1200,
        mutation: { engine: 'builtin', workers: 1, stageSeconds: 120 },
        log: () => undefined,
        requestModel: async () => [
            JSON.stringify({ scenario: '正常正數', category: 'normal', args: '(4,)', kwargs: '{}', mocks: '', requirement: '' }),
            JSON.stringify({ scenario: '無窮迴圈輸入', category: 'boundary', args: '(999,)', kwargs: '{}', mocks: '', requirement: '' }),
            JSON.stringify({ scenario: '負數拋出 ValueError', category: 'error', args: '(-1,)', kwargs: '{}', mocks: '', requirement: '' })
        ].join('\n')
    });

    assert.equal(result.stage?.terminal, 'usable');
    if (coverageInstalled) {
        assert.equal(result.stage?.coverage?.available, true);
        assert.ok(typeof result.stage?.coverage?.linePercent === 'number' && result.stage.coverage.linePercent > 0);
    } else {
        console.log(COVERAGE_MISSING_NOTICE);
        t.diagnostic(COVERAGE_MISSING_NOTICE);
    }

    const rows = readCaseTable(result.directory).rows;
    const timedOutRow = rows.find(row => row.id === 'C2');
    assert.equal(timedOutRow?.status, 'capture-failed');
    assert.equal(timedOutRow?.reason, 'capture-timeout');
    assert.equal(timedOutRow?.timeoutMs, 1200);
    assert.ok(typeof timedOutRow?.elapsedMs === 'number' && timedOutRow.elapsedMs >= 0);

    const queue = readConfirmationQueue(result.directory);
    const timeoutItems = queue.items.filter(item => item.type === 'timeout');
    assert.equal(timeoutItems.length, 1);
    assert.equal(timeoutItems[0].rowId, 'C2');
    assert.equal(timeoutItems[0].reason, '這個輸入在時限內跑不完');

    const mutation = result.stage!.mutation!, run = mutation.run!;
    const snapshot = {
        scenario: 'row-timeout',
        terminal: result.stage!.terminal,
        reasonCode: result.stage!.reasonCode,
        modelRequests: result.modelRequests,
        rows: rows.map(row => ({
            id: row.id, call: row.call, status: row.status, reason: row.reason ?? null,
            timeoutMs: row.timeoutMs ?? null,
            actual: row.actual ?? null, expected: row.expected ?? null,
            expectedSource: row.expectedSource ?? null,
            oracleStatus: row.oracleStatus ?? null, testMethod: row.testMethod ?? null
        })),
        timeoutQueueItems: timeoutItems.map(item => ({
            type: item.type, rowId: item.rowId, callDisplay: item.callDisplay,
            reason: item.reason, timeoutMs: item.timeoutMs
        })),
        testFile: fs.readFileSync(result.stage!.testFile!, 'utf8').replace(/\r\n/g, '\n'),
        mutation: {
            engine: run.engine, selected: run.counts.selected, executed: run.counts.executed,
            killed: run.counts.killed, survived: run.counts.survived, score: mutation.score
        }
    };
    const golden = path.join(root, 'test/fixtures/golden/v2/row-timeout.json');
    if (process.env.UPDATE_CASE_TABLE_GOLDEN === '1' && !fs.existsSync(golden)) {
        fs.mkdirSync(path.dirname(golden), { recursive: true });
        fs.writeFileSync(golden, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    }
    assert.ok(fs.existsSync(golden), `missing v2 golden ${golden}; record it with UPDATE_CASE_TABLE_GOLDEN=1`);
    assert.deepEqual(snapshot, JSON.parse(fs.readFileSync(golden, 'utf8')));
});
