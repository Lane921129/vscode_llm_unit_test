import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPairwiseBudget } from '../pipeline/caseTable/caseTableSettings';
import { planAnalysisTargetBudget } from '../pipeline/targetBudget';

test('pairwiseBudget defaults to 32 and rejects non-integers or values outside 1..64', () => {
    assert.equal(readPairwiseBudget(undefined), 32);
    for (const value of [1, 16, 32, 64]) { assert.equal(readPairwiseBudget(value), value); }
    for (const value of [0, 65, -1, 1.5, NaN, Infinity, '32', null, true]) {
        assert.throws(() => readPairwiseBudget(value), /pairwiseBudget/);
    }
});

test('v2 alone receives 128 logical and 256 transport attempts with the existing token formula', () => {
    for (const loops of [1, 5, 10]) {
        const before = planAnalysisTargetBudget(loops);
        assert.deepEqual(planAnalysisTargetBudget(loops, {}, 'v1'), before);
        const v2 = planAnalysisTargetBudget(loops, {}, 'v2-case-table');
        assert.equal(v2.logicalRequests, 128);
        assert.equal(v2.transportAttempts, 256);
        assert.equal(v2.estimatedInputTokens, 1280000);
        assert.equal(v2.timeoutMs, before.timeoutMs);
        assert.equal(v2.candidateAttempts, before.candidateAttempts);
    }
    assert.equal(planAnalysisTargetBudget(5).logicalRequests, 44);
});

test('explicit v2 budget overrides, including zero counters, retain priority', () => {
    const actual = planAnalysisTargetBudget(5, { logicalRequests: 7, transportAttempts: 9, estimatedInputTokens: 123,
        candidateAttempts: 0, timeoutMs: 900000 }, 'v2-case-table');
    assert.deepEqual(actual, { logicalRequests: 7, transportAttempts: 9, estimatedInputTokens: 123,
        candidateAttempts: 0, timeoutMs: 900000 });
});
