import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { optionalModelRequestFailure, summarizeOptionalModelFailures } from '../pipeline/caseTable/optionalModelFailure';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const line = (fields: Record<string, string>) => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...fields });
const SCENARIOS = [
    line({ scenario: '一般體重', category: 'normal', args: '(65, 170)' }),
    line({ scenario: '健康下界', category: 'boundary', args: '(53.465, 170)' }),
    line({ scenario: '身高為 0', category: 'error', args: '(60, 0)' }),
    line({ scenario: '肥胖', category: 'normal', args: '(90, 170)' })
].join('\n');

/** The bmi quality-analyst scenario: the first survivor round's request fails; later rounds get a fixed reply. */
async function runWithFailingAnalyst(failure: Error) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-optional-'));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    const file = path.join(project, 'bmi.py');
    fs.copyFileSync(path.join(root, 'test', 'test_mut', 'bmi.py'), file);
    let requests = 0;
    try {
        const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', caseTableReview: 'off', edgeVariants: 'off',
            filePath: file, funcName: 'calculate_bmi', projectRoot: project, outputPath: path.join(directory, 'out'),
            sessionDate: 'optional', pythonExecutable: python, specOracle: 'off', qualityAnalyst: 'auto', log: () => undefined,
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 120 },
            // Request 1 is the scenario table; request 2 is the first survivor round's Quality Analyst request.
            requestModel: async () => {
                requests += 1;
                if (requests === 1) { return SCENARIOS; }
                if (requests === 2) { throw failure; }
                return line({ scenario: '體重過輕區分存活突變', category: 'boundary', args: '(45, 170)' });
            }
        });
        const summary = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
        const report = fs.readFileSync(path.join(result.directory, 'final_report.md'), 'utf8');
        return { result, requests, summary, report };
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('a survivor round whose Quality Analyst request fails with HTTP 503 counts as no improvement; the target stays usable', async () => {
    const { result, requests, summary, report } = await runWithFailingAnalyst(
        new AnalysisStageError('model-api', 'model-request', 'API server error (HTTP 503)', { httpStatus: 503 }));
    assert.equal(result.stage!.terminal, 'usable');
    assert.ok(requests >= 3, 'the next survivor round still asks');
    assert.ok(result.rows.some(row => row.origin !== 'analyst' && row.status === 'test-passed'), 'a later round still adds a row');
    assert.equal(summary.optionalModelFailures.count, 1);
    assert.equal(summary.optionalModelFailures.rows[0].step, 'quality-analyst');
    assert.equal(summary.optionalModelFailures.rows[0].reasonCode, 'http-503');
    assert.match(report, /Optional model requests failed[^\n]*quality-analyst; http-503 ×1/);
});

test('a Quality Analyst failure that is not a model failure aborts the target instead of being swallowed', async () => {
    await assert.rejects(runWithFailingAnalyst(new Error('analyst tool crashed')), /analyst tool crashed/);
    const budget = new AnalysisStageError('timeout', 'target-budget', 'target deadline reached', { reasonCode: 'target-deadline' });
    await assert.rejects(runWithFailingAnalyst(budget), (error: unknown) => error === budget);
});

test('only model-api, model-format and request timeouts are optional failures; reason codes prefer the diagnostic', () => {
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('model-api', 'model-request', 'x', { httpStatus: 503 })), 'http-503');
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('model-format', 'spec', 'x', { reasonCode: 'spec-unparseable' })), 'spec-unparseable');
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('timeout', 'model-request', 'x')), 'timeout');
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('timeout', 'target-budget', 'x')), undefined);
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('budget', 'target-budget', 'x')), undefined);
    assert.equal(optionalModelRequestFailure(new AnalysisStageError('tool', 'case-table-facts', 'x')), undefined);
    assert.equal(optionalModelRequestFailure(new Error('plain')), undefined);
    assert.deepEqual(summarizeOptionalModelFailures([
        { rowId: 'C1', step: 'spec-prediction', reasonCode: 'http-503' }, { rowId: 'C2', step: 'spec-prediction', reasonCode: 'http-503' },
        { rowId: 'C3', step: 'spec-prediction', reasonCode: 'timeout' }]).reasonCodes, { 'http-503': 2, timeout: 1 });
});
