import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { mutationCandidateSetId } from '../mutation/mutationResult';
import { createDefaultQualityPolicy, createFixtureQualityPolicy, createStrictQualityPolicy, evaluateQuality, qualityPolicyHash,
    QualityEvidenceInput, QUALITY_POLICY_V1_REUSE_MESSAGE, qualityPolicyReuseBlocker, validateQualityPolicy } from '../pipeline/qualityPolicy';

const fixtures = JSON.parse(readFileSync(resolve('contracts/quality-policy-cases-v1.json'), 'utf8'));
const standard = JSON.parse(readFileSync(resolve('contracts/quality-policy-standard80-tests-v1.json'), 'utf8'));
fixtures.policies.standard = standard.policy;
for (const spec of standard.thresholdCases) {
    const evidence = structuredClone(fixtures.cases.find((item: any) => item.name === 'strict-199-of-200-does-not-round').evidence);
    evidence.identity.policyHash = standard.policy.policyHash;
    const run = evidence.mutation;
    run.mutants = run.mutants.slice(0, spec.total).map((item: any, index: number) => ({ ...item, status: index < spec.killed ? 'KILLED' : 'SURVIVED' }));
    run.candidateIds = run.mutants.map((item: any) => item.id);
    run.candidateSetId = mutationCandidateSetId(run.candidateIds);
    run.counts = { available: spec.total, selected: spec.total, executed: spec.total, notRun: 0,
        killed: spec.killed, survived: spec.total - spec.killed, timeout: 0, error: 0 };
    fixtures.cases.push({ name: 'standard-' + spec.name, policyKey: 'standard', evidence,
        expected: { measurementStatus: 'complete', policyStatus: spec.passed ? 'met' : 'below-threshold',
            toolsSatisfied: spec.passed, fullyPassed: spec.passed, reasons: spec.passed ? [] : ['mutation-threshold-not-met'] } });
}
// The new threshold must preserve execution, review, coverage and completeness gates.
for (const name of ['review-incomplete-tools-remain-met', 'branch-gap-failed', 'line-threshold-failed',
    'sample-30-of-86-not-complete', 'timeout-is-not-killed', 'error-is-unavailable', 'no-candidates-is-unpassed',
    'baseline-failed-is-unavailable', 'execution-did-not-pass']) {
    const item = structuredClone(fixtures.cases.find((entry: any) => entry.name === name));
    item.name = 'standard-' + name; item.policyKey = 'standard'; item.evidence.identity.policyHash = standard.policy.policyHash;
    fixtures.cases.push(item);
}
// PR #30 quality-policy-v2: the same evidence under v2 counts a timeout as killed; error/notRun/sampling stay
// incomplete. The v1 snapshots above keep their v1 results (each snapshot is assessed by its own definition).
const asPolicyV2 = (snapshot: Record<string, unknown>) => {
    const value: Record<string, unknown> = { ...snapshot, mutationPolicy: 'complete-universe-mutation-score-v2', timeoutPolicy: 'counted-as-killed' };
    value.policyHash = qualityPolicyHash(value);
    return value;
};
fixtures.policies.standardV2 = asPolicyV2(standard.policy);
fixtures.policies.strict100V2 = asPolicyV2(fixtures.policies.strict100);
const notAssessable = (measurementStatus: string, reason: string) => ({ measurementStatus, policyStatus: 'unassessable',
    toolsSatisfied: false, fullyPassed: false, reasons: [reason] });
for (const [name, expected] of [
    ['timeout-is-not-killed', { measurementStatus: 'complete', policyStatus: 'met', toolsSatisfied: true, fullyPassed: true, reasons: [] }],
    ['error-is-unavailable', notAssessable('not-applicable', 'no-scorable-mutants')],
    ['sample-30-of-86-not-complete', notAssessable('partial', 'mutation-incomplete')],
    ['no-candidates-is-unpassed', notAssessable('not-applicable', 'no-mutation-candidates')],
    ['baseline-failed-is-unavailable', notAssessable('unavailable', 'mutation-unavailable')]
] as const) {
    const item = structuredClone(fixtures.cases.find((entry: any) => entry.name === name));
    item.name = 'v2-' + name; item.policyKey = 'strict100V2'; item.evidence.identity.policyHash = fixtures.policies.strict100V2.policyHash;
    item.expected = expected;
    fixtures.cases.push(item);
}
for (const [statuses, v2Met, label] of [[['KILLED', 'KILLED', 'KILLED', 'TIMEOUT', 'SURVIVED'], true, '3-killed-1-timeout-1-survived'],
    [['KILLED', 'KILLED', 'TIMEOUT', 'SURVIVED', 'SURVIVED'], false, '2-killed-1-timeout-2-survived'],
    [['KILLED', 'KILLED', 'KILLED', 'KILLED', 'ERROR'], false, '4-killed-1-error']] as const) {
    for (const key of ['standard', 'standardV2']) {
        const evidence = structuredClone(fixtures.cases.find((item: any) => item.name === 'strict-199-of-200-does-not-round').evidence);
        evidence.identity.policyHash = fixtures.policies[key].policyHash;
        const run = evidence.mutation;
        run.mutants = run.mutants.slice(0, statuses.length).map((item: any, index: number) => ({ ...item, status: statuses[index] }));
        run.candidateIds = run.mutants.map((item: any) => item.id);
        run.candidateSetId = mutationCandidateSetId(run.candidateIds);
        const tally = (status: string) => statuses.filter(item => item === status).length;
        run.counts = { available: statuses.length, selected: statuses.length, executed: statuses.length, notRun: 0,
            killed: tally('KILLED'), survived: tally('SURVIVED'), timeout: tally('TIMEOUT'), error: tally('ERROR') };
        run.scoreAvailable = false; run.status = tally('ERROR') ? 'failed' : 'partial';
        const error = tally('ERROR') > 0;
        fixtures.cases.push({ name: `${key}-${label}`, policyKey: key, evidence,
            expected: key === 'standard' ? notAssessable(error ? 'unavailable' : 'partial', error ? 'mutation-unavailable' : 'mutation-incomplete')
                : error ? notAssessable('partial', 'mutation-incomplete')
                    : { measurementStatus: 'complete', policyStatus: v2Met ? 'met' : 'below-threshold', toolsSatisfied: v2Met, fullyPassed: v2Met,
                        reasons: v2Met ? [] : ['mutation-threshold-not-met'] } });
    }
}


test('quality policies use the shared fixed definition and portable snapshot hashes', () => {
    // PR #30: new policies come from quality-policy-v2; the v1 snapshots stay valid so old results remain readable.
    assert.deepEqual(createDefaultQualityPolicy(), asPolicyV2(standard.policy));
    assert.equal(validateQualityPolicy(standard.policy).ok, true);
    assert.equal(validateQualityPolicy(fixtures.policies.strict100).ok, true);
    assert.equal(qualityPolicyReuseBlocker(standard.policy), QUALITY_POLICY_V1_REUSE_MESSAGE);
    assert.equal(qualityPolicyReuseBlocker(createDefaultQualityPolicy()), undefined);
    assert.equal(qualityPolicyReuseBlocker({ ...standard.policy, policyHash: 'f'.repeat(64) }), undefined, 'invalid snapshots are not labelled');
    assert.notEqual(createDefaultQualityPolicy().policyHash, createStrictQualityPolicy().policyHash);
    assert.deepEqual(createStrictQualityPolicy(), asPolicyV2(fixtures.policies.strict100));
    assert.deepEqual(createFixtureQualityPolicy({ fixtureId: 'neutral-fixture', manifestHash: 'f'.repeat(64),
        minLineCoverage: 100, minMutationScore: 85 }), asPolicyV2(fixtures.policies.fixture85));
    assert.throws(() => createFixtureQualityPolicy({ fixtureId: 'neutral-fixture', manifestHash: 'f'.repeat(64),
        minLineCoverage: 100, minMutationScore: 85.5 }));
    const strict = createStrictQualityPolicy();
    assert.ok(Object.isFrozen(strict)); assert.ok(Object.isFrozen(strict.mutationThreshold));
    assert.equal(qualityPolicyHash(strict), strict.policyHash);
    const invalid = { ...strict, mode: ['strict100'] };
    invalid.policyHash = qualityPolicyHash(invalid);
    assert.equal(validateQualityPolicy(invalid).ok, false);
});

test('all shared policy vectors retain exact measurement, threshold and review distinctions', () => {
    for (const item of fixtures.cases) {
        const input = structuredClone(item.evidence);
        const result = evaluateQuality(item.policy || fixtures.policies[item.policyKey], input);
        for (const [field, value] of Object.entries(item.expected)) {
            assert.deepEqual(result[field as keyof typeof result], value, `${item.name}: ${field}`);
        }
        assert.deepEqual(input, item.evidence, `${item.name}: evaluation mutated evidence`);
    }
});

test('Python and TypeScript return identical complete assessments for the shared corpus', () => {
    const python = resolve(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
    const script = 'import json,sys;sys.path.insert(0,"python_scripts");from quality_policy import evaluate_quality;'
        + 'data=json.load(sys.stdin);print(json.dumps([evaluate_quality(v.get("policy",data["policies"][v["policyKey"]]),v["evidence"]) for v in data["cases"]]))';
    const run = spawnSync(python, ['-B', '-c', script], { input: JSON.stringify(fixtures), encoding: 'utf8', timeout: 20000 });
    assert.equal(run.status, 0, run.stderr || run.error?.message);
    const pythonResults = JSON.parse(run.stdout);
    fixtures.cases.forEach((item: { name: string; policy?: unknown; policyKey: string; evidence: QualityEvidenceInput }, index: number) => {
        assert.deepEqual(evaluateQuality(item.policy || fixtures.policies[item.policyKey], item.evidence),
            pythonResults[index], item.name);
    });
});

test('a termination reason does not rewrite the retained candidate assessment', () => {
    const input = structuredClone(fixtures.cases[0].evidence);
    const baseline = evaluateQuality(fixtures.policies.strict100, input);
    for (const terminationReason of ['cancelled', 'round-limit', 'budget-exhausted', 'retained-after-failure']) {
        assert.deepEqual(evaluateQuality(fixtures.policies.strict100, { ...input, terminationReason }), baseline);
    }
    // Run/batch consumers must still reject those terminal states; this pure
    // result only certifies the identified saved candidate, never the whole run.
});
