import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { MUTATION_SCORE_VERSION, mutationScoreMeets, scoreMutationCounts } from '../mutation/mutationScore';
import { MutationContext, mutationCandidateSetId, mutationMeetsThreshold, mutationScore, mutationScoreDetail, parseBuiltinMutationRun,
    FUNCTION_BODY_MUTATION_SCOPE_VERSION } from '../mutation/mutationResult';

const cases = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../contracts/mutation-score-v2-cases.json'), 'utf8')).cases as
    { name: string; counts: Record<string, number>; expect: { score: number | null; incomplete: boolean; reasonCode?: string } }[];

test('mutation-score-v2 matches the shared vectors (same file as the Python twin)', () => {
    for (const item of cases) {
        const result = scoreMutationCounts(item.counts);
        assert.equal(result.scoreVersion, MUTATION_SCORE_VERSION, item.name);
        assert.equal(result.score, item.expect.score, item.name);
        assert.equal(result.incomplete, item.expect.incomplete, item.name);
        assert.equal(result.reasonCode, item.expect.reasonCode, item.name);
        assert.deepEqual(result.counts, item.counts, item.name);
    }
});

test('missing or invalid counts are never guessed; the threshold check is exact', () => {
    assert.throws(() => scoreMutationCounts({ killed: 3, survived: 1 }));
    assert.throws(() => scoreMutationCounts({ killed: 1, survived: 0, timeout: 0.5, error: 0, notRun: 0 }));
    const result = scoreMutationCounts({ killed: 3, survived: 1, timeout: 1, error: 0, notRun: 0 });
    assert.equal(mutationScoreMeets(result, 80), true);
    assert.equal(mutationScoreMeets(result, 81), false);
    assert.equal(mutationScoreMeets(scoreMutationCounts({ killed: 0, survived: 0, timeout: 0, error: 0, notRun: 0 }), 0), false);
});

const context: MutationContext = { sourcePath: path.resolve('sample.py'), sourceHash: 'a'.repeat(64), testHash: 'b'.repeat(64),
    targetScope: { kind: 'function', qualifiedName: 'target' }, stageTimeoutSeconds: 20 };
const ids = ['c', 'd', 'e', 'f'].map(letter => letter.repeat(64));
function raw(statuses: string[]) {
    const tally = (status: string) => statuses.filter(item => item === status).length;
    const counts = { available: statuses.length, selected: statuses.length, executed: statuses.length - tally('NOT_RUN'), notRun: tally('NOT_RUN'),
        killed: tally('KILLED'), survived: tally('SURVIVED'), timeout: tally('TIMEOUT'), error: tally('ERROR') };
    const scoreAvailable = counts.notRun === 0 && counts.error === 0 && counts.timeout === 0;
    return { ...context, schemaVersion: 1, engine: 'builtin', scope_found: true, operatorSetVersion: 'builtin-ast-v1',
        scopeVersion: FUNCTION_BODY_MUTATION_SCOPE_VERSION, candidateIds: ids.slice(0, statuses.length),
        candidateSetId: mutationCandidateSetId(ids.slice(0, statuses.length)), baseline_passed: true, baselineStatus: 'passed',
        status: counts.error ? 'failed' : scoreAvailable ? 'complete' : 'partial', scoreAvailable, excluded: { noop: 0, duplicate: 0, invalid: 0 },
        counts, mutants: statuses.map((status, index) => ({ id: ids[index], kind: 'compare', line: 2, column: 5, position: index,
            from: 'Lt', to: 'LtE', status })) } as Record<string, unknown>;
}

test('a run with a timeout and an error is scored, kept incomplete, and never quality-passes', () => {
    const run = parseBuiltinMutationRun(raw(['KILLED', 'TIMEOUT', 'SURVIVED', 'ERROR']), context);
    assert.equal(run.status, 'failed', 'completeness claim (error) is unchanged');
    assert.equal(run.baselinePassed, true);
    const detail = mutationScoreDetail(run)!;
    assert.deepEqual([detail.score, detail.incomplete, detail.counts], [100 * 2 / 3, true,
        { killed: 1, survived: 1, timeout: 1, error: 1, notRun: 0 }]);
    assert.equal(mutationMeetsThreshold(run, 50), false, 'incomplete runs never meet a quality threshold');
});

test('fresh runner output must carry the same mutation-score-v2 result as this side', () => {
    const value = raw(['KILLED', 'TIMEOUT', 'SURVIVED']);
    const agreed = parseBuiltinMutationRun({ ...value, scoreVersion: MUTATION_SCORE_VERSION, score: 100 * 2 / 3, incomplete: false }, context);
    assert.equal(agreed.baselinePassed, true);
    assert.equal(mutationScore(agreed), 100 * 2 / 3);
    for (const claim of [{ score: 50, incomplete: false }, { score: 100 * 2 / 3, incomplete: true },
        { score: 100 * 2 / 3, incomplete: false, scoreReasonCode: 'no-scorable-mutants' }]) {
        const rejected = parseBuiltinMutationRun({ ...value, scoreVersion: MUTATION_SCORE_VERSION, ...claim }, context);
        assert.equal(rejected.status, 'failed');
        assert.equal(mutationScore(rejected), null);
        assert.match(rejected.diagnostic ?? '', /mutation-score-v2/);
    }
});

test('an unmeasured (failed baseline) run has no score detail; a measured empty run is no-scorable-mutants', () => {
    assert.equal(mutationScoreDetail(parseBuiltinMutationRun('not json', context)), null);
    const empty = raw([]);
    Object.assign(empty, { status: 'no-candidates', scoreAvailable: false });
    (empty.counts as Record<string, number>).available = 0;
    const run = parseBuiltinMutationRun(empty, context);
    assert.equal(run.status, 'no-candidates');
    const detail = mutationScoreDetail(run)!;
    assert.equal(detail.score, null);
    assert.equal(detail.reasonCode, 'no-scorable-mutants');
});
