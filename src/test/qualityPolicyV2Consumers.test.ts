import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { MutationContext, MutationRun, mutationCandidateSetId, mutationMeasurementComplete, parseBuiltinMutationRun,
    FUNCTION_BODY_MUTATION_SCOPE_VERSION } from '../mutation/mutationResult';
import { isUsableOutcomeEvidence } from '../pipeline/resultPresentation';

const context: MutationContext = { sourcePath: path.resolve('sample.py'), sourceHash: 'a'.repeat(64), testHash: 'b'.repeat(64),
    targetScope: { kind: 'function', qualifiedName: 'target' }, stageTimeoutSeconds: 20 };
const ids = Array.from({ length: 6 }, (_, index) => index.toString(16).repeat(64).slice(0, 64));
function run(statuses: string[], available = statuses.length): MutationRun {
    const tally = (status: string) => statuses.filter(item => item === status).length;
    const counts = { available, selected: statuses.length, executed: statuses.length - tally('NOT_RUN'), notRun: tally('NOT_RUN'),
        killed: tally('KILLED'), survived: tally('SURVIVED'), timeout: tally('TIMEOUT'), error: tally('ERROR') };
    const scoreAvailable = statuses.length > 0 && !counts.notRun && !counts.error && !counts.timeout;
    const candidateIds = ids.slice(0, available);
    return parseBuiltinMutationRun({ ...context, schemaVersion: 1, engine: 'builtin', scope_found: true, operatorSetVersion: 'builtin-ast-v1',
        scopeVersion: FUNCTION_BODY_MUTATION_SCOPE_VERSION, candidateIds, candidateSetId: mutationCandidateSetId(candidateIds),
        baseline_passed: true, baselineStatus: 'passed', excluded: { noop: 0, duplicate: 0, invalid: 0 }, counts,
        status: counts.error ? 'failed' : available === 0 ? 'no-candidates' : scoreAvailable && available === statuses.length ? 'complete' : 'partial',
        scoreAvailable, mutants: statuses.map((status, index) => ({ id: ids[index], kind: 'compare', line: 2, column: 5, position: index,
            from: 'Lt', to: 'LtE', status })) }, context);
}

test('quality-policy-v2 complete measurement: timeouts allowed; error, notRun, sampling or a failed baseline are not', () => {
    assert.equal(mutationMeasurementComplete(run(['KILLED', 'SURVIVED'])), true);
    assert.equal(mutationMeasurementComplete(run(['KILLED', 'TIMEOUT', 'SURVIVED'])), true, 'partial only by a timeout');
    assert.equal(mutationMeasurementComplete(run(['KILLED', 'ERROR'])), false);
    assert.equal(mutationMeasurementComplete(run(['KILLED', 'NOT_RUN'])), false);
    assert.equal(mutationMeasurementComplete(run(['KILLED', 'KILLED'], 4)), false, 'a sampled universe is incomplete');
    assert.equal(mutationMeasurementComplete(run([], 0)), true, 'no candidates is a complete (not applicable) measurement');
    assert.equal(mutationMeasurementComplete(parseBuiltinMutationRun('not json', context)), false);
});

test('a v1 outcome that is partial only because of timeouts is usable when it has a score; error/notRun are not', () => {
    const base = { terminalStatus: 'stagnated', execution: 'ok', coverage: { targetExecuted: true } };
    const timeoutOnly = run(['KILLED', 'TIMEOUT', 'SURVIVED']);
    assert.equal(isUsableOutcomeEvidence({ ...base, mutationStatus: 'partial', mutationScore: 100 * 2 / 3, mutation: timeoutOnly }), true);
    assert.equal(isUsableOutcomeEvidence({ ...base, mutationStatus: 'partial', mutationScore: null, mutation: timeoutOnly }), false,
        'an old result without a score keeps its old tier');
    const withError = run(['KILLED', 'ERROR', 'SURVIVED']);
    assert.equal(isUsableOutcomeEvidence({ ...base, mutationStatus: withError.status, mutationScore: 50, mutation: withError }), false);
    const sampled = run(['KILLED', 'TIMEOUT'], 4);
    assert.equal(isUsableOutcomeEvidence({ ...base, mutationStatus: 'partial', mutationScore: 100, mutation: sampled }), false);
});
