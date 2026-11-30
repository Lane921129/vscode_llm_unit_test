import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createHash } from 'crypto';
import { spawnSync } from 'child_process';
import { test } from 'node:test';
import { MutationContext, MutationRun, mutationMeetsThreshold, mutationScore, parseBuiltinMutationRun,
    parseExternalMutationRun, mutationCandidateSetId,
    FUNCTION_BODY_MUTATION_SCOPE_VERSION, readStoredMutationRun } from '../mutation/mutationResult';

const context: MutationContext = { sourcePath: path.resolve('sample.py'), sourceHash: 'a'.repeat(64), testHash: 'b'.repeat(64),
    targetScope: { kind: 'function', qualifiedName: 'target' }, stageTimeoutSeconds: 20 };

function builtin() {
    return { ...context, schemaVersion: 1, engine: 'builtin', status: 'complete', scope_found: true,
        // Historical fixture: attribution/backend were introduced with v2.
        operatorSetVersion: 'builtin-ast-v1', scopeVersion: FUNCTION_BODY_MUTATION_SCOPE_VERSION,
        candidateIds: ['c'.repeat(64)], candidateSetId: mutationCandidateSetId(['c'.repeat(64)]),
        baseline_passed: true, baselineStatus: 'passed', scoreAvailable: true,
        excluded: { noop: 0, duplicate: 0, invalid: 0 },
        counts: { available: 1, selected: 1, executed: 1, notRun: 0, killed: 1, survived: 0, timeout: 0, error: 0 },
        mutants: [{ id: 'c'.repeat(64), kind: 'compare', line: 2, column: 5, position: 0, from: 'Lt', to: 'LtE', status: 'KILLED' }] };
}

test('builtin contract validates candidate identity and exact outcome counts', () => {
    const good = parseBuiltinMutationRun(JSON.stringify(builtin()), context);
    assert.equal(good.status, 'complete');
    assert.equal(mutationScore(good), 100);
    assert.equal(mutationMeetsThreshold(good), true);
    for (const mutate of [
        (value: ReturnType<typeof builtin>) => { value.testHash = 'd'.repeat(64); },
        (value: ReturnType<typeof builtin>) => { value.sourceHash = 'd'.repeat(64); },
        (value: ReturnType<typeof builtin>) => { value.targetScope = { kind: 'function', qualifiedName: 'other' }; },
        (value: ReturnType<typeof builtin>) => { value.counts.killed = 2; },
        (value: ReturnType<typeof builtin>) => { value.mutants[0].status = 'SURVIVED'; },
        (value: ReturnType<typeof builtin>) => { value.stageTimeoutSeconds = 30; },
        (value: ReturnType<typeof builtin>) => { value.counts.selected = -1; },
        (value: ReturnType<typeof builtin>) => { value.operatorSetVersion = 'unknown' as typeof value.operatorSetVersion; },
        (value: ReturnType<typeof builtin>) => { value.scopeVersion = 'old-function-scope' as typeof value.scopeVersion; },
        (value: ReturnType<typeof builtin>) => { value.candidateSetId = 'e'.repeat(64); },
        (value: ReturnType<typeof builtin>) => { value.candidateIds = ['d'.repeat(64)]; }
    ]) {
        const value = builtin(); mutate(value);
        const invalid = parseBuiltinMutationRun(value, context);
        assert.equal(invalid.status, 'failed');
        assert.equal(mutationScore(invalid), null);
    }
    assert.equal(mutationScore(parseBuiltinMutationRun('not json', context)), null);
});

test('baseline timing survives persistence without extending the shared stage budget or accepting malformed values', () => {
    const raw = { ...builtin(), baselineTimeoutSeconds: 20, baselineAllocatedSeconds: 12.5, baselineElapsedMs: 6001 };
    const parsed = parseBuiltinMutationRun(raw, context);
    assert.equal(parsed.status, 'complete');
    assert.equal(parsed.baselineTimeoutSeconds, 20);
    assert.equal(parsed.baselineAllocatedSeconds, 12.5);
    assert.equal(parsed.baselineElapsedMs, 6001);
    const stored = readStoredMutationRun(JSON.stringify(parsed), context);
    assert.equal(stored.ok, true);
    if (stored.ok) { assert.equal(stored.run.baselineElapsedMs, 6001); }
    for (const changes of [
        { baselineTimeoutSeconds: NaN }, { baselineTimeoutSeconds: Infinity }, { baselineTimeoutSeconds: 0 },
        { baselineAllocatedSeconds: -1 }, { baselineAllocatedSeconds: 21 }, { baselineAllocatedSeconds: 0 },
        { baselineElapsedMs: -1 }, { baselineElapsedMs: 1.5 }, { baselineElapsedMs: undefined },
        { baselineTimeoutSeconds: 30, baselineAllocatedSeconds: 25 },
    ]) {
        const invalid = parseBuiltinMutationRun({ ...raw, ...changes }, context);
        assert.equal(invalid.status, 'failed');
        assert.equal(mutationScore(invalid), null);
        assert.equal(invalid.diagnostic, 'Invalid mutation baseline timing');
    }
    const legacy = parseBuiltinMutationRun(builtin(), context);
    assert.equal(legacy.status, 'complete');
    assert.equal(legacy.baselineTimeoutSeconds, undefined, 'historical reports have no invented timing');
});

test('baseline-calibrated mutant timeout and real allocation are verified and survive persistence', () => {
    const raw = { ...builtin(), baselineTimeoutSeconds: 20, baselineAllocatedSeconds: 20, baselineElapsedMs: 5158,
        mutantTimeoutPolicy: 'baseline-calibrated-v1', configuredMutantTimeoutSeconds: 5, effectiveMutantTimeoutSeconds: 11.316,
        mutants: builtin().mutants.map(mutant => ({ ...mutant, allocatedSeconds: 11.316 })) };
    const parsed = parseBuiltinMutationRun(raw, context);
    assert.equal(parsed.status, 'complete', parsed.diagnostic);
    assert.equal(parsed.configuredMutantTimeoutSeconds, 5);
    assert.equal(parsed.effectiveMutantTimeoutSeconds, 11.316);
    assert.equal(parsed.mutants[0].allocatedSeconds, 11.316);
    const stored = readStoredMutationRun(JSON.stringify(parsed), context);
    assert.equal(stored.ok, true);
    if (stored.ok) { assert.equal(stored.run.effectiveMutantTimeoutSeconds, 11.316); }
    for (const changes of [
        { mutantTimeoutPolicy: 'unknown' }, { mutantTimeoutPolicy: undefined }, { configuredMutantTimeoutSeconds: undefined },
        { configuredMutantTimeoutSeconds: 0 }, { configuredMutantTimeoutSeconds: -1 }, { configuredMutantTimeoutSeconds: Infinity },
        { effectiveMutantTimeoutSeconds: undefined }, { effectiveMutantTimeoutSeconds: 5 }, { effectiveMutantTimeoutSeconds: 1000 },
        { effectiveMutantTimeoutSeconds: Infinity }, { baselineElapsedMs: undefined },
    ]) {
        const invalid = parseBuiltinMutationRun({ ...raw, ...changes }, context);
        assert.equal(invalid.status, 'failed', JSON.stringify(changes));
        assert.equal(mutationScore(invalid), null);
    }
    for (const allocation of [0, -1, NaN, Infinity, 12, undefined]) {
        const invalid = parseBuiltinMutationRun({ ...raw, mutants: raw.mutants.map(mutant => ({ ...mutant, allocatedSeconds: allocation })) }, context);
        assert.equal(invalid.status, 'failed');
        assert.equal(invalid.diagnostic, 'Invalid mutation trial allocation');
    }
    const clipped = { ...raw, stageTimeoutSeconds: 8, baselineAllocatedSeconds: 8,
        mutants: raw.mutants.map(mutant => ({ ...mutant, allocatedSeconds: 2 })) };
    assert.equal(parseBuiltinMutationRun(clipped, { ...context, stageTimeoutSeconds: 8 }).status, 'complete',
        'effective cap may exceed the stage but actual allocation may not');
    assert.equal(parseBuiltinMutationRun({ ...clipped, mutants: raw.mutants }, { ...context, stageTimeoutSeconds: 8 }).status, 'failed');
    const legacy = parseBuiltinMutationRun(builtin(), context);
    assert.equal(legacy.status, 'complete');
    assert.equal(legacy.effectiveMutantTimeoutSeconds, undefined);

    const invalidValues = [
        { ...parsed, effectiveMutantTimeoutSeconds: 1000 },
        { ...parsed, baselineElapsedMs: undefined },
        { ...parsed, configuredMutantTimeoutSeconds: 0 },
        { ...parsed, mutants: parsed.mutants.map(mutant => ({ ...mutant, allocatedSeconds: 12 })) },
        { ...parsed, mutants: parsed.mutants.map(mutant => ({ ...mutant, allocatedSeconds: undefined })) },
    ];
    const fixtures = [parsed, legacy, ...invalidValues];
    const python = path.resolve(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
    const script = 'import json,sys;sys.path.insert(0,"python_scripts");from quality_policy import read_stored_mutation_run;'
        + 'data=json.load(sys.stdin);print(json.dumps([read_stored_mutation_run(v,data["context"])["ok"] for v in data["runs"]]))';
    const run = spawnSync(python, ['-B', '-c', script], { input: JSON.stringify({ context, runs: fixtures }), encoding: 'utf8', timeout: 20000 });
    assert.equal(run.status, 0, run.stderr || run.error?.message);
    assert.deepEqual(JSON.parse(run.stdout), fixtures.map(fixture => readStoredMutationRun(fixture, context).ok));
});

test('persisted camelCase mutation results are revalidated and malformed evidence stays distinct from failed measurement', () => {
    const original = parseBuiltinMutationRun(builtin(), context);
    const saved = readStoredMutationRun(JSON.stringify(original), context);
    assert.equal(saved.ok, true);
    if (saved.ok) { assert.equal(mutationMeetsThreshold(saved.run), true); }
    const failed = builtin();
    failed.mutants[0].status = 'ERROR'; failed.counts.killed = 0; failed.counts.error = 1;
    failed.status = 'failed'; failed.scoreAvailable = false;
    const validFailure = readStoredMutationRun(parseBuiltinMutationRun(failed, context), context);
    assert.equal(validFailure.ok, true);
    if (validFailure.ok) { assert.equal(validFailure.run.status, 'failed'); }
    for (const altered of [
        { ...original, testHash: 'e'.repeat(64) }, { ...original, sourceHash: 'e'.repeat(64) },
        { ...original, scopeVersion: 'old-scope' }, { ...original, operatorSetVersion: 'unknown' },
        { ...original, candidateSetId: '0'.repeat(64) }, { ...original, candidateIds: [] },
        { ...original, targetScope: { kind: 'function', qualifiedName: 'other' } },
        { ...original, counts: { ...original.counts, killed: 0 } }, { ...original, baselineStatus: ['passed'] },
        { ...original, targetScope: { ...original.targetScope, startLine: 3, endLine: 1 } }
    ]) { assert.equal(readStoredMutationRun(altered, context).ok, false); }
});

test('the Python runner and TypeScript adapter agree on the actual wire contract', () => {
    const tempPrefix = path.join(os.tmpdir(), 'mutation-contract-');
    const directory = fs.mkdtempSync(tempPrefix);
    try {
        const sourcePath = path.join(directory, 'sample.py'), testPath = path.join(directory, 'test_sample.py');
        fs.writeFileSync(sourcePath, 'def target():\r\n    return True\r\n');
        fs.writeFileSync(testPath, 'import unittest\r\nfrom sample import target\r\nclass Cases(unittest.TestCase):\r\n    def test_target(self): self.assertTrue(target())\r\n');
        const python = path.resolve(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
        const completed = spawnSync(python, [path.resolve('python_scripts/basic_mutation_runner.py'), sourcePath, testPath,
            '0', '5', 'target', '', '20'], { encoding: 'utf8', timeout: 25000 });
        assert.equal(completed.status, 0, completed.stderr || completed.error?.message);
        const actualContext: MutationContext = { sourcePath, sourceHash: createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex'),
            testHash: createHash('sha256').update(fs.readFileSync(testPath)).digest('hex'),
            targetScope: { kind: 'function', qualifiedName: 'target' }, stageTimeoutSeconds: 20 };
        const run = parseBuiltinMutationRun(completed.stdout, actualContext);
        assert.equal(run.status, 'complete', run.diagnostic);
        assert.equal(run.counts.available, 2);
        assert.equal(mutationMeetsThreshold(run), true);
        assert.ok(run.mutants.every(mutant => mutant.codeChange?.schemaVersion === 'mutation-code-v1'));
        assert.deepEqual(run.mutants.map(mutant => mutant.codeChange?.after.trim()).sort(), ['return False', 'return None']);
        assert.ok(run.mutants.every(mutant => mutant.codeChange?.before.trim() === 'return True'));
    } finally {
        assert.ok(directory.startsWith(tempPrefix));
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('mutation code snapshots survive persisted reads without changing counts or candidate identity', () => {
    const change = { schemaVersion: 'mutation-code-v1', before: 'if value < 3:', after: 'if value <= 3:' };
    const original = builtin();
    const withCode = { ...original, mutants: original.mutants.map(m => ({ ...m, codeChange: change })) };
    const run = parseBuiltinMutationRun(withCode, context);
    assert.deepEqual(run.mutants[0].codeChange, change);
    assert.deepEqual(run.counts, original.counts);
    assert.equal(run.candidateSetId, original.candidateSetId);
    const stored = readStoredMutationRun(JSON.stringify(run), context);
    assert.ok(stored.ok);
    assert.deepEqual(stored.run.mutants[0].codeChange, change);
    for (const invalid of [null, 'text', { ...change, schemaVersion: 'unknown' },
        { ...change, after: 3 }, { ...change, before: '' }, { ...change, after: change.before },
        { ...change, before: 'x'.repeat(6001) }, { ...change, after: 'x'.repeat(6001) }]) {
        const parsed = parseBuiltinMutationRun({ ...withCode,
            mutants: withCode.mutants.map(m => ({ ...m, codeChange: invalid })) }, context);
        assert.equal(parsed.status, 'complete', 'display metadata must not invalidate measurements');
        assert.equal(parsed.mutants[0].codeChange, undefined, 'invalid code must never be displayed');
        assert.equal(parsed.candidateSetId, original.candidateSetId);
    }
    assert.equal(parseBuiltinMutationRun(original, context).mutants[0].codeChange, undefined);
});

test('sampling never constitutes complete mutation validation; a timeout counts as killed (mutation-score-v2)', () => {
    const sample = builtin(); sample.counts.available = 40; sample.status = 'partial';
    sample.candidateIds = ['c'.repeat(64), ...Array.from({ length: 39 }, (_, index) => index.toString(16).padStart(64, '0'))];
    sample.candidateSetId = mutationCandidateSetId(sample.candidateIds);
    const result = parseBuiltinMutationRun(sample, context);
    assert.equal(mutationScore(result), 100);
    assert.equal(mutationMeetsThreshold(result), false);
    const timed = builtin(); timed.counts.killed = 0; timed.counts.timeout = 1;
    timed.mutants[0].status = 'TIMEOUT'; timed.scoreAvailable = false; timed.status = 'partial';
    const timeout = parseBuiltinMutationRun(timed, context);
    assert.equal(timeout.status, 'partial', 'the runner completeness claim is unchanged');
    assert.equal(timeout.counts.timeout, 1);
    // PR #30: a mutant that hangs under the calibrated limit is detected (PIT convention), so it scores as killed.
    assert.equal(mutationScore(timeout), 100);
    assert.equal(mutationMeetsThreshold(timeout), true);
});

test('candidate universe identity is order independent and rejects undeclared selected mutants', () => {
    assert.equal(mutationCandidateSetId(['a'.repeat(64), 'b'.repeat(64)]), mutationCandidateSetId(['b'.repeat(64), 'a'.repeat(64)]));
    const invalid = builtin();
    invalid.mutants[0].id = 'd'.repeat(64);
    assert.equal(parseBuiltinMutationRun(invalid, context).status, 'failed');
    const first = parseBuiltinMutationRun(builtin(), context);
    const secondContext = { ...context, testHash: 'e'.repeat(64) };
    const second = parseBuiltinMutationRun({ ...builtin(), testHash: secondContext.testHash }, secondContext);
    assert.equal(first.candidateSetId, second.candidateSetId);
    assert.notEqual(first.testHash, second.testHash);
});

test('success uses exact counts instead of rounding a near-perfect score', () => {
    const run: MutationRun = { ...parseBuiltinMutationRun(builtin(), context),
        counts: { available: 200, selected: 200, executed: 200, notRun: 0, killed: 199, survived: 1, timeout: 0, error: 0 } };
    assert.equal(mutationScore(run), 99.5);
    assert.equal(mutationMeetsThreshold(run, 100), false);
    assert.equal(mutationMeetsThreshold(run, 99), true);
});

test('the checked-in complete Mutatest RST proves zero omitted statuses through its detail records', () => {
    const report = fs.readFileSync(path.resolve('test/test_mut/report.rst'), 'utf8');
    const sourcePath = report.match(/ - Source location: (.+)/)![1].trim();
    const external = { ...context, sourcePath, targetScope: { kind: 'module' as const, qualifiedName: 'module' },
        baselinePassed: true, isolationVerified: true };
    const run = parseExternalMutationRun('mutatest', report, 0, external);
    assert.equal(run.counts.killed, 6);
    assert.equal(mutationScore(run), 100);
    assert.equal(run.counts.available, null);
    assert.equal(run.status, 'partial');
    assert.equal(mutationMeetsThreshold(run), false);
    for (const invalid of [
        parseExternalMutationRun('mutatest', report, 1, external),
        parseExternalMutationRun('mutatest', report.replace('TOTAL RUNS: 6', 'TOTAL RUNS: 7'), 0, external),
        parseExternalMutationRun('mutatest', 'TOTAL RUNS: 6\nSURVIVED: 0', 0, external),
        parseExternalMutationRun('mutatest', report, 0, { ...external, isolationVerified: false }),
        parseExternalMutationRun('mutatest', report, 0, { ...external, targetScope: context.targetScope }),
        parseExternalMutationRun('mutmut', '6 mutants\n0 survived', 0, external)
    ]) {
        assert.equal(invalid.status, 'failed');
        assert.equal(mutationScore(invalid), null);
    }
});
