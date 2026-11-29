/**
 * mutation-score-v2: the one mutation-score rule shared by v1, v2, the plain-LLM baseline and both engines.
 * Python twin: python_scripts/mutation_score.py; both are checked against contracts/mutation-score-v2-cases.json.
 *
 * - numerator = killed + timeout (a mutant that hangs under a baseline-calibrated limit counts as detected, as in PIT);
 * - denominator = killed + survived + timeout;
 * - error and notRun are not scored but are kept, and make the measurement incomplete;
 * - a zero denominator gives no score (`no-scorable-mutants`): mutation testing does not apply, it is not a failure.
 */
export const MUTATION_SCORE_VERSION = 'mutation-score-v2';
export const NO_SCORABLE_MUTANTS = 'no-scorable-mutants';

export interface MutationScoreCounts { killed: number; survived: number; timeout: number; error: number; notRun: number }
export interface MutationScoreResult {
    scoreVersion: typeof MUTATION_SCORE_VERSION;
    /** Percentage 0-100, exact fraction (round only for display); null when nothing is scorable. */
    score: number | null;
    counts: MutationScoreCounts;
    incomplete: boolean;
    reasonCode?: typeof NO_SCORABLE_MUTANTS;
}

const COUNT_FIELDS = ['killed', 'survived', 'timeout', 'error', 'notRun'] as const;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

/** Throws when a count is missing or invalid: legacy results without them are bounded by the recompute tool, never guessed. */
export function scoreMutationCounts(raw: Partial<Record<keyof MutationScoreCounts, unknown>>): MutationScoreResult {
    for (const field of COUNT_FIELDS) {
        if (!count(raw[field])) { throw new Error(`mutation-score-v2 needs a non-negative integer ${field} count`); }
    }
    const counts = Object.fromEntries(COUNT_FIELDS.map(field => [field, raw[field]])) as unknown as MutationScoreCounts;
    const detected = counts.killed + counts.timeout;
    const scorable = detected + counts.survived;
    const incomplete = counts.error > 0 || counts.notRun > 0;
    return scorable === 0
        ? { scoreVersion: MUTATION_SCORE_VERSION, score: null, counts, incomplete, reasonCode: NO_SCORABLE_MUTANTS }
        : { scoreVersion: MUTATION_SCORE_VERSION, score: 100 * detected / scorable, counts, incomplete };
}

/** Exact threshold check (percent), without floating-point rounding. */
export function mutationScoreMeets(result: MutationScoreResult, thresholdPercent: number): boolean {
    const { killed, survived, timeout } = result.counts;
    return result.score !== null && (killed + timeout) * 100 >= thresholdPercent * (killed + survived + timeout);
}
