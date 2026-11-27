import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createPatternSource } from '../pipeline/caseTable/patternSource';
import { ProcessTimeoutError } from '../utils/processRunner';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { TargetBudget, runWithTargetBudget } from '../pipeline/targetBudget';
import { ExecutionContext, runInExecution } from '../pipeline/executionContext';
import type { CapturedCase } from '../pipeline/caseTable/runRowStage';

for (const mode of ['host-timeout', 'changed-source', 'malformed', 'cancel', 'deadline', 'reserved', 'partial'] as const) {
    test(`hypothesis deadline: ${mode}`, async t => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pattern-deadline-'));
        t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
        const file = path.join(directory, 'sample.py'), source = 'def f(x):\n    return x\n';
        fs.writeFileSync(file, source);
        let now = 0;
        const budget = new TargetBudget({ timeoutMs: 900000, now: () => now });
        const deadline = budget.deadlineAt, context = new ExecutionContext(null);
        let differentialCalls = 0;
        const digest = createHash('sha256').update(source).digest('hex');
        const pattern = createPatternSource({ source, file, target: 'f', importPaths: [directory], dependencies: [],
            runTool: async (script, _args, input) => {
                if (script.endsWith('sstub_candidates.py')) {
                    return { code: 0, stderr: '', stdout: JSON.stringify({ version: 'sstub-candidates-v1', sourceSha256: digest,
                        candidates: [{ id: 'P1', rank: 1, line: 2, patternId: 'change', transform: '+1', before: 'x', after: 'x+1', source: source.replace('return x', 'return x+1') }] }) };
                }
                differentialCalls++;
                assert.ok(JSON.parse(input!).phaseTimeoutSeconds <= 110);
                if (mode === 'malformed') { return { code: 0, stderr: '', stdout: '{}' }; }
                if (mode === 'partial') {
                    return { code: 0, stderr: '', stdout: JSON.stringify({ version: 'sstub-differential-v1', sourceSha256: digest, differences: [],
                        execution: { status: 'partial', reasonCode: 'phase-timeout', totalCandidates: 1, totalPairs: 1,
                            completedCandidates: 0, evaluatedPairs: 1, notRunPairs: 0, timedOutPairs: 1, elapsedSeconds: 1 } }) };
                }
                if (mode === 'changed-source') { fs.appendFileSync(file, '# edited\n'); }
                if (mode === 'cancel') { context.cancel(); }
                if (mode === 'deadline') { now = 900000; }
                throw new ProcessTimeoutError(120000);
            } });
        const cases: CapturedCase[] = [{ row: { id: 'C1', origin: 'analyst', scenario: 'one value', category: 'normal', status: 'captured',
            call: { args: '(1,)', kwargs: '{}' }, mocks: [] },
            capture: { id: 'C1', status: 'captured', actual: { kind: 'return', value: '1' } } }];
        if (mode === 'reserved') { now = 800000; }
        const operation = runInExecution(context, () => runWithTargetBudget(budget, () => pattern.differences(cases)));
        if (['changed-source', 'malformed', 'cancel', 'deadline'].includes(mode)) {
            await assert.rejects(operation, error => mode === 'cancel' ? /中止/.test(String(error)) : error instanceof AnalysisStageError);
            assert.equal(pattern.executions.length, 0);
        } else {
            assert.deepEqual(await operation, []);
            assert.equal(pattern.executions[0].status, 'partial');
            assert.equal(pattern.executions[0].reasonCode, mode === 'reserved' ? 'target-time-reserved' : mode === 'partial' ? 'phase-timeout' : mode);
            assert.equal(differentialCalls, mode === 'reserved' ? 0 : 1);
        }
        assert.equal(budget.deadlineAt, deadline);
    });
}
