import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSpecReferencePrompt, parseSpecReference, SpecReferenceInput } from '../roles/specReference';
import { sampleSpecReferences } from '../pipeline/caseTable/specReferenceSamples';
import { SpecSources } from '../pipeline/caseTable/specSources';
import { modelRequestStep, emptyModelRequestSteps } from '../pipeline/caseTable/modelRequestSteps';

const spec: SpecSources = { signature: 'f(x)', docstring: 'Return the numeric input unchanged.', comments: ['Reject negative arguments.'],
    requirements: [{ id: 'R7', text: 'Zero is an allowed result.' }], annotations: [], returns: null };
const input: SpecReferenceInput = { functionName: 'f', signature: 'reference(x)', defaults: [{ name: 'x', value: null }], specification: spec };
const reply = JSON.stringify({ rules: [{ id: 'R1', text: 'same value', quote: spec.docstring }], code: 'def reference(x):\n    return x\n' });
test('reference prompt projects only allowed sources/signature/defaults, excludes all dynamic extras and personal email', () => {
    const contaminated = { ...input, source: 'BODY_SECRET_MARKER', actual: 'CAPTURE_MARKER', previousReply: 'PRIOR_SAMPLE_MARKER',
        specification: { ...spec, source: 'OTHER_CODE_MARKER' }, defaults: [{ name: 'x', value: "'person@example.test'", source: 'DEFAULT_EXTRA_MARKER' }] };
    const prompt = getSpecReferencePrompt(contaminated), text = prompt.system + prompt.user;
    for (const marker of ['BODY_SECRET_MARKER', 'CAPTURE_MARKER', 'PRIOR_SAMPLE_MARKER', 'OTHER_CODE_MARKER', 'DEFAULT_EXTRA_MARKER', 'person@example.test']) {
        assert.ok(!text.includes(marker), marker);
    }
    for (const required of ['SpecSilent()', 'math, re, decimal', 'requirement:R7', 'comment:1', spec.docstring!, 'reference(x)']) { assert.ok(text.includes(required)); }
});
test('only verbatim rules count; dropped/duplicate/malformed rules are recorded and empty samples invalid', () => {
    const parsed = parseSpecReference(JSON.stringify({ code: 'def reference(x):\n    return x', rules: [
        { id: 'R1', text: 'same', quote: spec.docstring }, { id: 'R2', text: 'invented', quote: 'Multiply by two.' },
        { id: 'R1', text: 'duplicate', quote: spec.docstring }, { id: 'bad' }] }), spec);
    assert.equal(parsed.rules.length, 1);
    assert.deepEqual(parsed.droppedRules.map(row => row.reason), ['quote-not-in-spec', 'duplicate-id', 'invalid-rule']);
    assert.equal(parsed.droppedRules[0].quote, 'Multiply by two.');
    assert.equal(parseSpecReference('{"code":"def reference(): pass","rules":[]}', spec).reason, 'no-valid-rules');
    assert.equal(parseSpecReference('```json\n' + reply + '\n```', spec).reason, 'response-malformed');
});

test('known credentials are redacted before JSON escaping and sensitive quoted rules cannot be adopted', () => {
    const secret = 'private-credential-"quoted"-value';
    const marked = { ...spec, comments: ['聯絡人@example.test ' + secret] };
    const prompt = getSpecReferencePrompt({ ...input, specification: marked }, [secret]);
    const decoded = JSON.parse(prompt.user);
    assert.ok(!JSON.stringify(decoded).includes(secret));
    assert.ok(!prompt.user.includes('@example.test'));
    const rejected = parseSpecReference(JSON.stringify({ code: 'def reference(x): return x',
        rules: [{ id: 'R1', text: 'same', quote: marked.comments[0] }] }), marked, [secret]);
    assert.equal(rejected.reason, 'no-valid-rules');
    assert.equal(rejected.droppedRules[0].reason, 'sensitive-rule');
    assert.ok(!JSON.stringify(rejected.droppedRules).includes(secret));
});
test('independent reference samples use 0.7 then 0.6, same blind request, and do not retry malformed samples', async () => {
    const calls: { system: string; user: string; role: string; temperature: number }[] = [];
    const samples = await sampleSpecReferences(input, spec, 3, async (system, user, options) => {
        calls.push({ system, user, ...options }); return calls.length === 2 ? '{}' : reply;
    }, async () => ({ valid: true }));
    assert.deepEqual(calls.map(call => call.temperature), [0.7, 0.6, 0.6]);
    assert.equal(new Set(calls.map(call => call.user)).size, 1);
    assert.equal(samples.filter(sample => sample.valid).length, 2);
    assert.equal(samples[1].reason, 'response-malformed');
    assert.equal(modelRequestStep('spec-reference'), 'spec-first');
    assert.equal('spec-first' in emptyModelRequestSteps(), false, 'off-mode counters preserve old golden shape');
});

test('PR #29b: missing quote falls back to verbatim text check with quoteFromText=true; non-verbatim text stays invalid-rule', () => {
    // 1. Only text, verbatim in spec -> valid, quoteFromText: true
    const textOnlyValid = parseSpecReference(JSON.stringify({
        code: 'def reference(x):\n    return x\n',
        rules: [{ id: 'R1', text: spec.docstring }]
    }), spec);
    assert.equal(textOnlyValid.reason, undefined);
    assert.equal(textOnlyValid.rules.length, 1);
    assert.equal(textOnlyValid.rules[0].quote, spec.docstring);
    assert.equal(textOnlyValid.rules[0].quoteFromText, true);
    assert.equal(textOnlyValid.rules[0].basisSource, 'docstring');

    // 2. Only text, NOT in spec -> dropped as invalid-rule
    const textOnlyInvalid = parseSpecReference(JSON.stringify({
        code: 'def reference(x):\n    return x\n',
        rules: [{ id: 'R1', text: 'Multiply input by two.' }]
    }), spec);
    assert.equal(textOnlyInvalid.reason, 'no-valid-rules');
    assert.equal(textOnlyInvalid.rules.length, 0);
    assert.equal(textOnlyInvalid.droppedRules.length, 1);
    assert.equal(textOnlyInvalid.droppedRules[0].reason, 'invalid-rule');

    // 3. Both text and quote -> identical to legacy behavior (no quoteFromText)
    const both = parseSpecReference(JSON.stringify({
        code: 'def reference(x):\n    return x\n',
        rules: [{ id: 'R1', text: 'same value', quote: spec.docstring }]
    }), spec);
    assert.equal(both.rules.length, 1);
    assert.equal(both.rules[0].quoteFromText, undefined);
    assert.equal(both.rules[0].quote, spec.docstring);
});
