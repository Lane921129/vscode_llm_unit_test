import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVerdictPostprocessor, countVerdictDowngrades } from '../pipeline/caseTable/verdictPostprocess';
import { CapturedCase, RowDecision } from '../pipeline/caseTable/runRowStage';
import { CaseRow, SpecMismatchSource } from '../pipeline/caseTable/caseTable';
import { PatternFinding } from '../pipeline/caseTable/bugPatterns';
import { validateCaseTable } from '../pipeline/caseTable/caseTableStore';

function sample(source: SpecMismatchSource = 'scan'): { decision: RowDecision; captured: CapturedCase } {
    const row: CaseRow = { id: 'C1', origin: 'analyst', scenario: 'dependency error', category: 'dependency-failure',
        call: { args: '(7,)', kwargs: '{}' }, mocks: [{ dependency: 'service', behavior: 'raise', value: 'RuntimeError' }],
        actual: { kind: 'raise', value: 'RuntimeError' }, expected: { kind: 'return', value: '7', source: 'spec', confirmedBySpec: true },
        oracleStatus: 'spec-mismatch', oracleSource: source, status: 'captured' };
    return { decision: { row, expectation: null }, captured: { row, capture: { id: 'C1', status: 'captured', actual: row.actual,
        exception: { name: 'RuntimeError', mro: ['RuntimeError', 'Exception'], reference: { kind: 'builtin', path: 'RuntimeError' } } } } };
}

for (const source of ['pattern-fix', 'scan', 'relation', 'prediction-pairwise', 'mutant-pairwise', 'docstring-example', 'spec-oracle', 'user'] as const) {
    test(`one postprocessor downgrades dependency failures from ${source} and retains the original spec prediction`, async () => {
        const item = sample(source);
        const normalize = createVerdictPostprocessor({ findings: () => [], representationOnly: async () => { throw new Error('No return comparison for dependency failures.'); } });
        const result = await normalize(item.decision, item.captured);
        assert.equal(result.row.oracleStatus, 'needs-review');
        assert.equal(result.row.downgradeReason, 'dependency-failure');
        assert.deepEqual(result.row.expected, item.decision.row.expected);
        assert.equal(result.expectation?.kind, 'raise');
        assert.equal(result.expectation?.value, 'RuntimeError');
        assert.equal(item.decision.row.oracleStatus, 'spec-mismatch', 'input remains immutable');
        assert.deepEqual(countVerdictDowngrades([result.row]), { dependencyFailure: 1, representationOnly: 0 });
    });
}

test('a verified quoted exception preserves the strong mismatch; unrelated and unverified quotations do not', async () => {
    const item = sample();
    const normalize = createVerdictPostprocessor({ findings: () => [], representationOnly: async () => false });
    for (const [basis, verified, keep] of [['Raises RuntimeError on service failure.', true, true],
        ['Returns a number.', true, false], ['Raises RuntimeError on service failure.', false, false]] as const) {
        const decision = { ...item.decision, row: { ...item.decision.row, predictions: [{ kind: 'return' as const, value: '7', basis, basisVerified: verified }] } };
        assert.equal((await normalize(decision, item.captured)).row.oracleStatus, keep ? 'spec-mismatch' : 'needs-review');
    }
});

test('pairwise exception quotations must belong to the selected alternative and supporting verified votes', async () => {
    const item = sample('pattern-fix');
    const finding: PatternFinding = { rowId: 'C1', source: 'pattern-fix', decision: 'alternative-supported', originalActual: item.captured.capture.actual!,
        candidateActual: { kind: 'return', value: '7' }, observedVotes: 0, alternativeVotes: 2,
        votes: [{ choice: 'B', observedPosition: 'A', supports: 'alternative', basis: 'RuntimeError must produce seven.', basisVerified: true }] };
    const normalize = createVerdictPostprocessor({ findings: () => [finding], representationOnly: async () => false });
    assert.equal((await normalize(item.decision, item.captured)).row.oracleStatus, 'spec-mismatch');
    finding.candidateActual = { kind: 'return', value: '8' };
    assert.equal((await normalize(item.decision, item.captured)).row.oracleStatus, 'needs-review');
});

test('representation policy delegates to one tool rule and persists a strict downgrade reason', async () => {
    const item = sample();
    item.decision.row.category = 'normal';
    item.decision.row.actual = { kind: 'return', value: "'7'" };
    item.captured.capture.actual = item.decision.row.actual;
    const normalize = createVerdictPostprocessor({ findings: () => [], representationOnly: async (expected, actual) => {
        assert.equal(expected.value, '7'); assert.equal(actual.value, "'7'"); return true;
    } });
    const result = await normalize(item.decision, item.captured);
    assert.equal(result.row.downgradeReason, 'representation-only');
    assert.equal(result.expectation?.value, "'7'");
    const stored = { version: 'case-table-v1', target: 'sample', rows: [result.row] };
    assert.equal(validateCaseTable(stored).rows[0].downgradeReason, 'representation-only');
    assert.throws(() => validateCaseTable({ ...stored, rows: [{ ...result.row, downgradeReason: 'any-error' }] }), /downgradeReason/);
    assert.equal(await normalize(result, item.captured), result, 'non-mismatches are unchanged and do not requery');
});
