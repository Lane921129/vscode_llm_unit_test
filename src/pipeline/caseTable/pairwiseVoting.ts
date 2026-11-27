import { getPairwiseSpecPrompt, parsePairwisePrediction, SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { CaseOutcome, CaseRow } from './caseTable';
import type { PairwiseVote, PatternOptions } from './bugPatterns';
import { basisSource } from './specSources';

/** Two unknown choices cannot reach the alternative >=2 threshold in one
 * remaining vote. `either` deliberately does not satisfy this condition.
 */
export function canSkipThirdPairwiseVote(votes: readonly Pick<PairwiseVote, 'choice'>[]): boolean {
    return votes.length >= 2 && votes[0].choice === 'unspecified' && votes[1].choice === 'unspecified';
}

/** Keep partial votes with the caller if a later optional request fails. */
export async function collectPairwiseVotes(options: Pick<PatternOptions, 'spec' | 'target' | 'ask'>,
    row: CaseRow, observed: CaseOutcome, alternative: CaseOutcome, votes: PairwiseVote[], earlyStop = false): Promise<void> {
    for (let index = 0; index < 3; index++) {
        const observedPosition = index % 2 === 0 ? 'A' : 'B';
        const prompt = getPairwiseSpecPrompt(options.spec, row, options.target,
            observedPosition === 'A' ? observed : alternative, observedPosition === 'A' ? alternative : observed);
        const prediction = parsePairwisePrediction(await options.ask(prompt.system, prompt.user,
            { role: 'analyst-spec-pairwise', temperature: SPEC_PREDICTION_TEMPERATURE }));
        const basis = prediction?.basis ?? '';
        const source = basisSource(basis, options.spec, true);
        const verified = source !== undefined;
        const choice = prediction && (prediction.choice === 'either' || prediction.choice === 'unspecified' || verified)
            ? prediction.choice : 'unspecified';
        const supports = choice === 'either' || choice === 'unspecified' ? 'neither' : choice === observedPosition ? 'observed' : 'alternative';
        votes.push({ choice, basis, basisVerified: verified, observedPosition, supports, ...(source ? { basisSource: source } : {}) });
        if (earlyStop && supports === 'observed') { return; }
        if (earlyStop && canSkipThirdPairwiseVote(votes)) { return; }
    }
}
