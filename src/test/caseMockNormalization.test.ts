import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaseMock, CaseRow } from '../pipeline/caseTable/caseTable';
import { applyCaseRowValidation, CASE_ROW_VALIDATION_VERSION } from '../pipeline/caseTable/caseRowValidation';

const glue: CaseMock = { dependency: '_connect', behavior: 'return', value: 'conn' };
const terminal: CaseMock = { dependency: 'cur.fetchone', behavior: 'return', value: '(1,)' };
const row = (): CaseRow => ({ id: 'C1', origin: 'analyst', scenario: 'mock chain', category: 'normal',
    call: { args: '(1,)', kwargs: '{}' }, mocks: [glue, terminal], status: 'proposed' });
const report = (entry: Record<string, unknown>) => ({ version: CASE_ROW_VALIDATION_VERSION, decorated: false,
    results: [{ id: 'C1', valid: true, ...entry }] });

test('normalized mocks apply to every proposed row origin without mutating input or verdict', () => {
    for (const origin of ['analyst', 'reviewer', 'variant', 'quality-analyst'] as const) {
        const original = { ...row(), origin, normalizations: ['earlier'] };
        const result = applyCaseRowValidation([original], report({ normalizedMocks: [terminal],
            normalizations: ['chain-glue-mock-dropped'] })).rows[0];
        assert.deepEqual(result.mocks, [terminal]);
        assert.deepEqual(result.normalizations, ['earlier', 'chain-glue-mock-dropped']);
        assert.equal(result.status, 'proposed');
        assert.equal(result.origin, origin);
        assert.deepEqual(original.mocks, [glue, terminal]);
        assert.notEqual(result.mocks[0], terminal);
    }
});

test('empty normalized mocks, setup calls and simultaneous args normalization are preserved', () => {
    const original = row();
    const result = applyCaseRowValidation([original], report({ normalizedArgs: '(2,)', normalizedMocks: [],
        normalizations: ['args-wrapped-single', 'chain-glue-mock-dropped'] })).rows[0];
    assert.deepEqual(result.call, { args: '(2,)', kwargs: '{}' });
    assert.deepEqual(result.mocks, []);
    assert.deepEqual(result.normalizations, ['args-wrapped-single', 'chain-glue-mock-dropped']);
    const setup = { ...row(), call: { needsSetup: 'fixture' } };
    const next = applyCaseRowValidation([setup], report({ normalizedMocks: [], normalizations: ['chain-glue-mock-dropped'] })).rows[0];
    assert.deepEqual(next.call, setup.call);
    assert.deepEqual(next.mocks, []);
    const completed = { ...row(), status: 'test-passed' as const };
    assert.equal(applyCaseRowValidation([completed], report({})).rows[0], completed);
});

test('malformed normalized mocks fail closed, including on invalid verdicts', () => {
    for (const normalizedMocks of [null, {}, '[]', [null], [1], [[]], [{}],
        [{ ...terminal, behavior: 'patch' }], [{ ...terminal, value: 1 }], [{ ...terminal, value: '' }],
        [{ ...terminal, dependency: ' ' }], [{ ...terminal, extra: 'unexpected' }]]) {
        for (const valid of [true, false]) {
            assert.throws(() => applyCaseRowValidation([row()], report({ valid, reason: 'invalid-row', normalizedMocks,
                normalizations: ['chain-glue-mock-dropped'] })), /case-row-validation-malformed/);
        }
    }
    for (const entry of [{ normalizedMocks: [] }, { normalizedMocks: [], normalizations: [] },
        { normalizedMocks: [], normalizations: [1] }, { normalizations: ['chain-glue-mock-dropped'] }]) {
        assert.throws(() => applyCaseRowValidation([row()], report(entry)), /case-row-validation-malformed/);
    }
});
