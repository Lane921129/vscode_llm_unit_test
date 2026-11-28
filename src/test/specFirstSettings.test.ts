import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSpecFirst, readSpecFirstSamples, specFirstSkipReason } from '../pipeline/caseTable/specFirstSettings';
import { SpecSources } from '../pipeline/caseTable/specSources';

const spec: SpecSources = { signature: 'f(x)', docstring: 'Return the numeric input.', comments: [], annotations: [], returns: null, requirements: [] };
const facts = { dependencies: [], methodKind: 'module' as const, isAsync: false };
test('spec-first is opt-in and sample count is strictly 1..5, default three', () => {
    assert.equal(readSpecFirst(undefined), 'off'); assert.equal(readSpecFirst('auto'), 'auto');
    assert.equal(readSpecFirstSamples(undefined), 3);
    for (const n of [1, 2, 3, 4, 5]) { assert.equal(readSpecFirstSamples(n), n); }
    for (const n of [0, 6, 2.5, null, '3', NaN]) { assert.throws(() => readSpecFirstSamples(n)); }
    for (const v of [true, null, 'on']) { assert.throws(() => readSpecFirst(v)); }
});
test('reference eligibility uses authored specification and execution boundaries, never a draft', () => {
    assert.equal(specFirstSkipReason(facts, spec), undefined);
    assert.equal(specFirstSkipReason(facts, { ...spec, docstring: null }), 'no-spec');
    assert.equal(specFirstSkipReason({ ...facts, dependencies: [{ name: 'load', patch: 'load', chain: [] }] }, spec), 'has-dependencies');
    assert.equal(specFirstSkipReason({ ...facts, methodKind: 'instance' }, spec), 'instance-method');
    assert.equal(specFirstSkipReason({ ...facts, isAsync: true }, spec), 'async');
    for (const methodKind of ['static', 'class'] as const) { assert.equal(specFirstSkipReason({ ...facts, methodKind }, spec), undefined); }
    assert.equal(specFirstSkipReason(facts, { ...spec, docstring: null, comments: ['Return numeric input.'] }), undefined);
});
