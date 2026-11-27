import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { runSpawn, ProcessTimeoutError } from '../utils/processRunner';
import { TargetBudget, runWithTargetBudget } from '../pipeline/targetBudget';

for (const timedOut of [false, true]) {
    test(`generator full case-table includes differential/call checks/variants/scan and mutation (hypothesis timeout=${timedOut})`, async t => {
        const root = path.resolve(__dirname, '../..');
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'generator-pipeline-'));
        t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
        const file = path.join(directory, 'sample.py');
        fs.copyFileSync(path.join(root, 'src/test/fixtures/generator_segments.py'), file);
        const python = resolvePythonExecutable(undefined, root), operations: string[] = [];
        let analyst = true;
        const budget = new TargetBudget({ timeoutMs: 900000 });
        const deadline = budget.deadlineAt;
        const result = await runWithTargetBudget(budget, () => runCaseTablePipeline({ filePath: file, funcName: 'segments',
            projectRoot: directory, outputPath: path.join(directory, 'out'), pythonExecutable: python, sessionDate: 'generator',
            specOracle: 'auto', oracleRouting: 'suspicious-first', bugPatterns: 'auto', callChecks: 'auto', staticChecks: 'auto',
            edgeVariants: 'auto', nonSuspiciousScan: 'auto', extendedVariants: 'off', qualityAnalyst: 'off', caseTableReview: 'off', specDrafts: 'off',
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 }, log: () => undefined,
            requestModel: async system => {
                if (analyst) {
                    analyst = false;
                    return ['(1,3)', '(3,3)'].map(args => JSON.stringify({ scenario: 'iterator bounds', category: 'boundary', args, kwargs: '{}', mocks: '', requirement: '' })).join('\n');
                }
                if (system.startsWith('You judge')) { return '{"choice":"unspecified","basis":""}'; }
                if (system.startsWith('You compare')) { return '{"relation":"unspecified","basis":""}'; }
                return '{"expect":"unspecified","basis":""}';
            },
            runPythonTool: async (script, args, input) => {
                operations.push(path.basename(script));
                if (timedOut && script.endsWith('sstub_differential.py')) { throw new ProcessTimeoutError(120000); }
                return runSpawn(python, [script, ...args], { ...(input === undefined ? {} : { input }), timeout: 120000 });
            } }));
        assert.equal(budget.deadlineAt, deadline);
        assert.equal(result.stage?.terminal, 'usable');
        assert.deepEqual(result.rows.filter(row => row.origin === 'analyst').map(row => row.status), ['test-passed', 'test-passed']);
        assert.deepEqual(result.rows.filter(row => row.origin === 'analyst').map(row => row.actual?.value), ['[(1, 2), (2, 3)]', '[]']);
        assert.ok(result.rows.some(row => row.origin === 'variant'));
        assert.ok(result.stage?.callChecks?.some(check => check.rowId === 'C1'));
        assert.ok(result.stage?.callChecks?.every(check => !check.repeatCall), 'fresh generator iterations must not produce a repeat-call concern');
        assert.ok(fs.existsSync(path.join(result.directory, 'call_checks.json')));
        assert.equal(result.stage?.coverage?.linePercent, 100);
        assert.equal(typeof result.stage?.mutation?.score, 'number');
        assert.ok(operations.includes('sstub_differential.py'));
        const findings = JSON.parse(fs.readFileSync(path.join(result.directory, 'pattern_findings.json'), 'utf8'));
        assert.ok(findings.scan.checkedRows > 0);
        if (timedOut) {
            assert.ok(findings.differentialExecutions.every((entry: { status: string }) => entry.status === 'partial'));
            assert.match(fs.readFileSync(path.join(result.directory, 'final_report.md'), 'utf8'), /Incomplete hypothesis comparisons/);
        } else {
            assert.ok(findings.differentialExecutions.every((entry: { status: string }) => entry.status === 'complete'));
            const timings = fs.readFileSync(path.join(result.directory, 'tool_timings.jsonl'), 'utf8');
            assert.match(timings, /sstub_differential.py/);
            assert.match(timings, /"status":"completed"/);
        }
    });
}
