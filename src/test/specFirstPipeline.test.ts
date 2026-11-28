import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { readCaseTable } from '../pipeline/caseTable/caseTableStore';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { runSpawn } from '../utils/processRunner';
import { CLASS_RULE, bmiRows, referenceReply } from './specFirstFixtures';

const COVERAGE_MISSING_NOTICE = '[spec-first] coverage 套件不存在，覆蓋率成功路徑未驗證 (coverage package missing; coverage success path NOT verified)';

for (const oracleRouting of ['suspicious-first', 'all-rows'] as const) {
    test(`spec-first full delivery, blind references, ambiguity and source fix reuse: ${oracleRouting}`, async t => {
        const root = path.resolve(__dirname, '../..'), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-first-pipeline-'));
        t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
        const filePath = path.join(directory, 'sample.py');
        fs.copyFileSync(path.join(root, 'src/test/fixtures/spec_first_bmi.py'), filePath);
        const python = resolvePythonExecutable(undefined, root);
        let references = 0, analyst = 0, pairs = 0, other = 0;
        const temperatures: number[] = [];
        const result = await runCaseTablePipeline({ filePath, funcName: 'calculate_bmi', projectRoot: directory,
            outputPath: path.join(directory, 'out'), sessionDate: 'spec-first', pythonExecutable: python, specOracle: 'auto',
            specFirst: 'auto', specFirstSamples: 3, oracleRouting, bugPatterns: 'auto', edgeVariants: 'off', extendedVariants: 'off',
            callChecks: 'auto', staticChecks: 'off', nonSuspiciousScan: 'auto', qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off',
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 }, log: () => undefined,
            requestModel: async (system, user, request) => {
                if (request?.role === 'spec-reference') {
                    assert.equal(analyst, 0, 'references are sampled before implementation-bearing Analyst requests');
                    for (const marker of ['BODY_ONLY_REFERENCE_MUST_NOT_SEE', "elif bmi <= 24", 'Outcome A:', 'actual']) {
                        assert.ok(!user.includes(marker), marker);
                    }
                    temperatures.push(request.temperature!);
                    return referenceReply(references++);
                }
                if (system.startsWith('You judge')) {
                    pairs++;
                    if (user.includes('Call: calculate_bmi(24, 100)')) {
                        return JSON.stringify({ choice: /Outcome B:.*體重過重/.test(user) ? 'B' : 'A', basis: CLASS_RULE });
                    }
                    assert.ok(user.includes('calculate_bmi(60, 0)'), 'matched reference inputs never ask another model');
                    return '{"choice":"unspecified","basis":""}';
                }
                if (system.startsWith('You predict') || system.startsWith('You compare')) {
                    other++; assert.ok(user.includes('60'), 'only the ambiguous input takes the legacy route');
                    return system.startsWith('You compare') ? '{"relation":"unspecified","basis":""}' : '{"expect":"unspecified","basis":""}';
                }
                analyst++; return bmiRows();
            }, runPythonTool: async (script, args, input) => {
                if (script.endsWith('spec_reference_runner.py') && input) {
                    const request = JSON.parse(input);
                    for (const key of ['file', 'source', 'actual', 'importPaths']) { assert.equal(key in request, false); }
                    assert.ok(!input.includes('BODY_ONLY_REFERENCE_MUST_NOT_SEE'));
                }
                return runSpawn(python, [script, ...args], { ...(input === undefined ? {} : { input }), timeout: 120000 });
            } });
        assert.deepEqual(temperatures, [0.7, 0.6, 0.6]);
        assert.equal(references, 3); assert.equal(analyst, 1);
        assert.equal(result.stage?.terminal, 'usable');
        const rows = readCaseTable(result.directory).rows;
        const mismatch = rows.find(row => row.id === 'C3')!;
        assert.equal(mismatch.oracleStatus, 'spec-mismatch'); assert.equal(mismatch.oracleSource, 'spec-first');
        assert.equal(mismatch.expected?.value, "(24.0, '體重過重')");
        for (const id of ['C1', 'C2', 'C4', 'C6']) {
            const row = rows.find(row => row.id === id)!;
            assert.equal(row.oracleStatus, 'spec-matched'); assert.equal(row.oracleSource, 'spec-first'); assert.equal(row.status, 'test-passed');
        }
        assert.equal(rows.find(row => row.id === 'C5')?.specFirst?.status, 'spec-ambiguous');
        const queue = JSON.parse(fs.readFileSync(path.join(result.directory, 'confirmation_queue.json'), 'utf8'));
        assert.ok(queue.items.some((item: { rowId: string; reason?: string; referenceResults?: unknown[] }) =>
            item.rowId === 'C5' && item.reason?.startsWith('spec-ambiguous') && item.referenceResults?.length === 3));
        const findings = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
        assert.equal(findings.specFirst.matched, 4); assert.equal(findings.specFirst.confirmedMismatch, 1);
        assert.equal(findings.specFirst.ambiguous, 1); assert.equal(findings.specFirst.rowsChecked, 6);
        assert.ok(findings.findings.some((finding: { referenceReuse?: boolean }) => finding.referenceReuse));
        assert.equal(findings.scan?.checkedRows ?? 0, 0, 'already judged reference rows are never scanned');
        const summary = JSON.parse(fs.readFileSync(path.join(result.directory, 'v2_result.json'), 'utf8'));
        assert.equal(summary.modelRequestsByStep['spec-first'], 3);
        assert.equal(result.modelRequests, references + analyst + pairs + other);
        // Same convention as caseTableGolden: the coverage success path is asserted only when the package is installed.
        if (spawnSync(python, ['-c', 'import coverage'], { stdio: 'ignore' }).status === 0) {
            assert.equal(result.stage?.coverage?.linePercent, 100);
        } else { console.log(COVERAGE_MISSING_NOTICE); t.diagnostic(COVERAGE_MISSING_NOTICE); }
        assert.equal(typeof result.stage?.mutation?.score, 'number');
        const code = fs.readFileSync(result.stage!.testFile!, 'utf8');
        assert.ok(!code.includes('test_C3_'), 'the known mismatch is never written as a formal expected value');
        assert.match(fs.readFileSync(path.join(result.directory, 'spec_mismatch.md'), 'utf8'), /Sample 1 \/ R2/);
        for (let index = 1; index <= 3; index++) { assert.ok(fs.existsSync(path.join(result.directory, `spec_reference_${index}.py`))); }
    });
}
