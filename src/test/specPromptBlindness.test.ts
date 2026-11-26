import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { CaseTableFacts } from '../pipeline/caseTable/caseTableFacts';
import { basisVerified, collectSpecSources, hasSpecSource } from '../pipeline/caseTable/specSources';
import {
    SPEC_PREDICTION_COUNT, SPEC_PREDICTION_TEMPERATURE, formatSpecCall,
    getRelationCorrectionPrompt, getRelationPrompt,
    getSpecPredictionCorrectionPrompt, getSpecPredictionPrompt,
    parseRelationPrediction, parseSpecPrediction
} from '../roles/specOracle';

const BODY_MARKER = 'BODY_ONLY_MARKER_4711';
const facts: CaseTableFacts = {
    version: 'case-table-facts-v1', target: 'clamp', className: null, methodKind: 'module', isAsync: false,
    signature: 'clamp(value: int, high: int = 10) -> int',
    parameters: [{ name: 'value', kind: 'positional_or_keyword', annotation: 'int', default: null },
        { name: 'high', kind: 'positional_or_keyword', annotation: 'int', default: '10' }],
    returns: 'int', docstring: 'Return value, but never more than high.\nValues equal to high are returned unchanged.',
    comments: [], commentsTruncated: false,
    branches: [{ line: 3, kind: 'if', condition: 'value >= high' }], raises: [], dependencies: [{ name: 'store.read', patch: 'store.read', chain: [] }],
    source: `def clamp(value: int, high: int = 10) -> int:\n    ${BODY_MARKER} = 1\n    if value >= high:\n        return high - 1\n    return value\n`
};
const row: CaseRow = { id: 'C2', origin: 'analyst', scenario: 'value equal to high', category: 'boundary',
    call: { args: '(10,)', kwargs: '{}' }, mocks: [{ dependency: 'store.read', behavior: 'return', value: '3' }], status: 'captured',
    actual: { kind: 'return', value: '9' } };
const forbidden = [BODY_MARKER, 'high - 1', 'value >= high', 'verified', 'Verified', '已驗證', 'trace', 'observed', 'actual', 'coverage', 'mutation'];

test('the spec prompt contains only signature, docstring, annotations, requirements and the row inputs', () => {
    const spec = collectSpecSources(facts, [{ id: 'R1', text: 'High itself is a valid result.' }]);
    for (const prompt of [getSpecPredictionPrompt(spec, row, 'clamp'), getSpecPredictionCorrectionPrompt(spec, row, 'clamp', '{"expect":"x"}')]) {
        const text = prompt.system + '\n' + prompt.user;
        for (const word of forbidden) { assert.ok(!text.includes(word), `spec prompt must not contain ${word}`); }
        assert.ok(!text.includes(facts.source.split('\n')[1]), 'no function body line');
        assert.ok(!/\b9\b/.test(text), 'the captured outcome never reaches the prompt');
        assert.ok(!text.includes(row.scenario) && !/Scenario:/.test(text), 'no scenario text (user-approved 2026-11-09)');
        for (const expected of ['Function: clamp(value: int, high: int = 10) -> int', 'Values equal to high are returned unchanged.',
            '- value: int', '- returns: int', 'R1: High itself is a valid result.',
            'Call: clamp(10)', '- store.read returns 3']) {
            assert.ok(text.includes(expected), expected);
        }
    }
    assert.equal(SPEC_PREDICTION_COUNT, 3);
    assert.equal(SPEC_PREDICTION_TEMPERATURE, 0.7);
});

test('comment sections contain only extracted comment text, never source lines', () => {
    const withComments = { ...facts, comments: ['Keep the upper endpoint inclusive.'] };
    const spec = collectSpecSources(withComments, []);
    for (const prompt of [getSpecPredictionPrompt(spec, row, 'clamp'), getRelationPrompt(spec, row, row, 'clamp')]) {
        const section = prompt.user.split('Code comments (written by the developer; they may be outdated, and the docstring and requirements take precedence):\n')[1].split('\n\n')[0];
        assert.equal(section, '- Keep the upper endpoint inclusive.');
        for (const sourceLine of facts.source.split('\n').filter(line => line.trim())) { assert.ok(!section.includes(sourceLine)); }
        assert.ok(!prompt.user.includes(BODY_MARKER));
    }
});

test('the class context for row setup never reaches the spec prompt', () => {
    const classFacts: CaseTableFacts = { ...facts, className: 'Limiter', methodKind: 'instance',
        classContext: 'class Limiter:\n    def __init__(self, ceiling):\n        self.class_context_marker = ceiling' };
    const spec = collectSpecSources(classFacts, []);
    for (const prompt of [getSpecPredictionPrompt(spec, row, 'clamp'), getSpecPredictionCorrectionPrompt(spec, row, 'clamp', '{"expect":"x"}')]) {
        const text = prompt.system + '\n' + prompt.user;
        assert.ok(!text.includes('Class context') && !text.includes('class_context_marker') && !text.includes('__init__'));
    }
});

test('spec calls are written as ordinary Python and omit empty kwargs', () => {
    assert.equal(formatSpecCall('bmi', '(70, 1.75)', '{}'), 'bmi(70, 1.75)');
    assert.equal(formatSpecCall('f', '(1,)', "{'key': 'a'}"), "f(1, key='a')");
    assert.equal(formatSpecCall('f', '()', '{"a": (1, 2), \'b\': {\'x\': \'y, z\'}}'), "f(a=(1, 2), b={'x': 'y, z'})");
    assert.equal(formatSpecCall('f', "('a,b', [1, 2])", ''), "f('a,b', [1, 2])");
    assert.equal(formatSpecCall('f', '()', '{}'), 'f()');
    assert.equal(formatSpecCall('f', '(1,)', '{1: 2}'), 'f(1, **{1: 2})', 'non-identifier keys keep the dict form');
});

test('spec presence, basis verification and prediction parsing', () => {
    const spec = collectSpecSources(facts, []);
    assert.ok(hasSpecSource(spec));
    assert.equal(hasSpecSource(collectSpecSources({ ...facts, docstring: null }, [])), false, 'annotations alone are not a spec');
    assert.ok(basisVerified('docstring: "Values equal to high are returned unchanged."', spec));
    assert.ok(basisVerified('never more than high', spec));
    assert.equal(basisVerified('The function name clamp says so.', spec), false);
    assert.equal(basisVerified('clamp', spec), false, 'the function name alone is weak evidence');
    assert.equal(basisVerified('high', spec), false, 'too short to verify');
    assert.deepEqual(parseSpecPrediction('{"expect":"return (1, \'a\')","basis":"x y z"}'), { kind: 'return', value: "(1, 'a')", basis: 'x y z' });
    assert.deepEqual(parseSpecPrediction('Sure:\n{"expect":"raise ValueError","basis":"b"}'), { kind: 'raise', value: 'ValueError', basis: 'b' });
    for (const bad of ['no json', '{"expect":"maybe 3","basis":"b"}', '{"expect":"return 3"}', '{"expect":"raise Value Error","basis":"b"}']) {
        assert.equal(parseSpecPrediction(bad), null, bad);
    }
});

test('the relation prompt is blind to body/observed values and parses relation replies', () => {
    const spec = collectSpecSources(facts, [{ id: 'R1', text: 'High itself is a valid result.' }]);
    const variantRow: CaseRow = {
        id: 'C3', origin: 'variant', parentRowId: 'C2', operator: 'num-branch-plus-one',
        scenario: 'variant value above high', category: 'edge-variant',
        call: { args: '(11,)', kwargs: '{}' }, mocks: [{ dependency: 'store.read', behavior: 'return', value: '3' }],
        status: 'proposed'
    };
    for (const prompt of [getRelationPrompt(spec, row, variantRow, 'clamp'), getRelationCorrectionPrompt(spec, row, variantRow, 'clamp', '{"relation":"maybe"}')]) {
        const text = prompt.system + '\n' + prompt.user;
        for (const word of forbidden) { assert.ok(!text.includes(word), `relation prompt must not contain ${word}`); }
        assert.ok(!text.includes(facts.source.split('\n')[1]), 'no function body line');
        assert.ok(!/\b9\b/.test(text), 'no captured outcome');
        assert.ok(!text.includes(row.scenario) && !text.includes(variantRow.scenario), 'no scenario text');
        assert.ok(text.includes('Original call: clamp(10)'));
        assert.ok(text.includes('Variant call: clamp(11)'));
    }
    assert.deepEqual(parseRelationPrediction('{"relation":"same","basis":"Values equal to high"}'), { relation: 'same', basis: 'Values equal to high' });
    assert.deepEqual(parseRelationPrediction('{"relation":"unspecified","basis":""}'), { relation: 'unspecified', basis: '' });
    assert.equal(parseRelationPrediction('{"relation":"same","basis":""}'), null);
    assert.equal(parseRelationPrediction('{"relation":"unknown","basis":"x"}'), null);
});

test('spec drafts (spec_draft.md) never appear in spec oracle prompts or pass basisVerified', () => {
    const draftMarker = 'DRAFT_ONLY_STATEMENT_FROM_CODE_9876';
    const specWithoutDocs = collectSpecSources({ ...facts, docstring: null }, []);
    const specWithReqs = collectSpecSources(facts, [{ id: 'R1', text: 'High itself is a valid result.' }]);
    for (const s of [specWithoutDocs, specWithReqs]) {
        const predPrompt = getSpecPredictionPrompt(s, row, 'clamp');
        const text = predPrompt.system + '\n' + predPrompt.user;
        assert.ok(!text.includes(draftMarker));
        assert.ok(!text.includes('spec_draft'));
        assert.equal(basisVerified(draftMarker, s), false);
    }
});
