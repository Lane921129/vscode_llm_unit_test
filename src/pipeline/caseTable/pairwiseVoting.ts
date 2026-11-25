import { getPairwiseSpecPrompt, parsePairwisePrediction, SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { CaseOutcome, CaseRow } from './caseTable';
import type { PairwiseVote, PatternOptions } from './bugPatterns';
import { basisVerified } from './specSources';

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
        const verified = basisVerified(basis, options.spec)
            && [options.spec.docstring ?? '', ...options.spec.requirements.map(r => r.text)].some(text => text.includes(basis));
        const choice = prediction && (prediction.choice === 'either' || prediction.choice === 'unspecified' || verified)
            ? prediction.choice : 'unspecified';
        const supports = choice === 'either' || choice === 'unspecified' ? 'neither' : choice === observedPosition ? 'observed' : 'alternative';
        votes.push({ choice, basis, basisVerified: verified, observedPosition, supports });
        if (earlyStop && supports === 'observed') { return; }
    }
}
