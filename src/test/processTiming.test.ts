import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSpawn, ProcessTimeoutError } from '../utils/processRunner';
import { ProcessTiming, runWithProcessTiming, processFailureTiming } from '../utils/processTiming';
import { TargetBudget, runWithTargetBudget } from '../pipeline/targetBudget';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { ExecutionContext, runInExecution } from '../pipeline/executionContext';

test('tool timing records exit/elapsed without arguments, inputs or output; observers cannot alter results', async () => {
    const events: ProcessTiming[] = [];
    await runWithProcessTiming(event => { events.push(event); throw new Error('observer failure'); }, async () => {
        const run = await runSpawn(process.execPath, ['-e', 'console.log("private-output"); process.exit(7)'], { input: 'private-input', timeout: 3000 });
        assert.equal(run.code, 7);
        assert.match(run.stdout, /private-output/);
    });
    assert.equal(events.length, 2);
    assert.equal(events[1].status, 'nonzero-exit');
    assert.equal(events[1].exitCode, 7);
    assert.ok(events[1].elapsedMs > 0);
    assert.ok(!JSON.stringify(events).includes('private'));
});

test('native timeout keeps the same failure identity and identifies its tool', async () => {
    const events: ProcessTiming[] = [];
    await assert.rejects(runWithProcessTiming(event => events.push(event), () =>
        runSpawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeout: 100 })), error => {
        assert.ok(error instanceof ProcessTimeoutError);
        assert.equal(processFailureTiming(error), events[1]);
        assert.equal(events[1].status, 'timeout');
        assert.equal(events[1].timeoutMs, 100);
        return true;
    });
});

test('timing preserves target deadlines and cancellation', async () => {
    const events: ProcessTiming[] = [];
    const budget = new TargetBudget({ timeoutMs: 200 });
    const deadline = budget.deadlineAt;
    await assert.rejects(runWithProcessTiming(event => events.push(event), () => runWithTargetBudget(budget, () =>
        runSpawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeout: 5000 }))), error => {
        assert.ok(error instanceof AnalysisStageError && error.stage === 'target-budget');
        assert.equal(processFailureTiming(error)?.status, 'timeout');
        return true;
    });
    assert.equal(budget.deadlineAt, deadline);
    assert.equal(events[1].limitedByTarget, true);
    const context = new ExecutionContext(null);
    const owned = runWithProcessTiming(event => events.push(event), () => runInExecution(context, () =>
        runSpawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeout: 5000 })));
    const rejection = assert.rejects(owned, /中止/);
    context.cancel();
    await rejection;
    assert.equal(events.at(-1)?.status, 'cancelled');
});
