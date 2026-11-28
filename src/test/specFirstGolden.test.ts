import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { CLASS_RULE, bmiRows, referenceReply } from './specFirstFixtures';

const COVERAGE_MISSING_NOTICE = '[spec-first] coverage 套件不存在，覆蓋率成功路徑未驗證 (coverage package missing; coverage success path NOT verified)';

test('v2 golden: bmi-spec-first delivers matched rows, confirms C3 and retains ambiguity', async t => {
    const root = path.resolve(__dirname, '../..');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-first-golden-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'sample.py');
    fs.copyFileSync(path.join(root, 'src/test/fixtures/spec_first_bmi.py'), filePath);
    let references = 0;
    const result = await runCaseTablePipeline({ filePath, funcName: 'calculate_bmi', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'golden', pythonExecutable: resolvePythonExecutable(undefined, root),
        specFirst: 'auto', specFirstSamples: 3, specOracle: 'auto', oracleRouting: 'suspicious-first', bugPatterns: 'auto',
        edgeVariants: 'off', extendedVariants: 'off', callChecks: 'auto', staticChecks: 'off', nonSuspiciousScan: 'auto',
        qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off', mutation: { engine: 'builtin', workers: 1, stageSeconds: 120 },
        log: () => undefined, requestModel: async (system, user, request) => {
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
        } });
    assert.equal(references, 3);
    assert.equal(result.stage?.terminal, 'usable');
    // Same convention as caseTableGolden: the coverage success path is asserted only when the package is installed.
    if (spawnSync(resolvePythonExecutable(undefined, root), ['-c', 'import coverage'], { stdio: 'ignore' }).status === 0) {
        assert.equal(result.stage?.coverage?.available, true);
        assert.equal(result.stage?.coverage?.linePercent, 100);
    } else { console.log(COVERAGE_MISSING_NOTICE); t.diagnostic(COVERAGE_MISSING_NOTICE); }
    const rows = readCaseTable(result.directory).rows;
    assert.equal(rows.find(row => row.id === 'C3')?.oracleStatus, 'spec-mismatch');
    assert.equal(rows.find(row => row.id === 'C5')?.specFirst?.status, 'spec-ambiguous');
    const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
    const queue = JSON.parse(fs.readFileSync(path.join(result.directory, 'confirmation_queue.json'), 'utf8'));
    const mutation = result.stage!.mutation!, run = mutation.run!;
    const snapshot = {
        scenario: 'bmi-spec-first', terminal: result.stage!.terminal, reasonCode: result.stage!.reasonCode,
        modelRequests: result.modelRequests, modelRequestsByStep: result.modelRequestsByStep, specFirst: report.specFirst,
        rows: rows.map(row => ({ id: row.id, call: row.call, status: row.status, actual: row.actual ?? null,
            expected: row.expected ?? null, oracleStatus: row.oracleStatus ?? null, oracleSource: row.oracleSource ?? null,
            specFirst: row.specFirst ?? null, testMethod: row.testMethod ?? null })),
        findings: report.findings.map((finding: { rowId: string; source: string; decision: string; before?: string;
            after?: string; equivalentCandidates?: unknown[]; referenceReuse?: boolean }) => ({ rowId: finding.rowId,
            source: finding.source, decision: finding.decision, before: finding.before ?? null, after: finding.after ?? null,
            equivalentCandidates: finding.equivalentCandidates ?? [], referenceReuse: finding.referenceReuse ?? false })),
        pending: queue.items.filter((item: { reason?: string }) => item.reason?.startsWith('spec-ambiguous'))
            .map((item: { rowId: string; reason: string; referenceResults: unknown[] }) => ({ rowId: item.rowId,
                reason: item.reason, referenceResults: item.referenceResults })),
        testFile: fs.readFileSync(result.stage!.testFile!, 'utf8').replace(/\r\n/g, '\n'),
        mutation: { engine: run.engine, selected: run.counts.selected, executed: run.counts.executed,
            killed: run.counts.killed, survived: run.counts.survived, score: mutation.score }
    };
    const golden = path.join(root, 'test/fixtures/golden/v2/bmi-spec-first.json');
    // This writer is intentionally bound to the single newly authorized snapshot.
    if (process.env.UPDATE_CASE_TABLE_GOLDEN === '1') { fs.writeFileSync(golden, JSON.stringify(snapshot, null, 2) + '\n'); }
    assert.deepEqual(snapshot, JSON.parse(fs.readFileSync(golden, 'utf8')));
});
