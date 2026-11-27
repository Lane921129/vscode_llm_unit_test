import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSkipThirdPairwiseVote, collectPairwiseVotes } from '../pipeline/caseTable/pairwiseVoting';
import { countPairwiseVotes, PairwiseVote } from '../pipeline/caseTable/bugPatterns';
import { CaseRow } from '../pipeline/caseTable/caseTable';

const basis = 'Return the supplied number unchanged.';
const spec = { signature: 'sample(value)', docstring: basis, annotations: [], requirements: [], comments: [], returns: null };
const row: CaseRow = { id: 'C1', origin: 'analyst', scenario: 'number', category: 'normal', call: { args: '(7,)', kwargs: '{}' }, mocks: [], status: 'captured' };

for (const scenario of [
    { name: 'two unknown votes stop', choices: ['unspecified', 'unspecified', 'A'], calls: 2, observed: 0, alternative: 0, early: true },
    { name: 'unverified quotations become unknown and stop', choices: ['A', 'B', 'A'], calls: 2, observed: 0, alternative: 0, early: true, invalidBasis: true },
    { name: 'either is not unspecified', choices: ['either', 'unspecified', 'A'], calls: 3, observed: 1, alternative: 0, early: true },
    { name: 'the other either position is retained', choices: ['unspecified', 'either', 'B'], calls: 3, observed: 0, alternative: 1, early: true },
    { name: 'two alternative votes retain the mismatch gate', choices: ['B', 'unspecified', 'B'], calls: 3, observed: 0, alternative: 2, early: true },
    { name: 'earlyStop false keeps all three', choices: ['unspecified', 'unspecified', 'A'], calls: 3, observed: 1, alternative: 0, early: false },
    { name: 'observed preference still stops immediately', choices: ['A', 'unspecified', 'B'], calls: 1, observed: 1, alternative: 0, early: true }
]) {
    test(scenario.name, async () => {
        let calls = 0;
        const votes: PairwiseVote[] = [];
        const prompts: string[] = [];
        await collectPairwiseVotes({ spec, target: 'sample', ask: async (_system, user) => {
            prompts.push(user);
            return JSON.stringify({ choice: scenario.choices[calls++], basis: scenario.invalidBasis ? 'not present in the specification' : basis });
        } }, row, { kind: 'return', value: '9' }, { kind: 'return', value: '7' }, votes, scenario.early);
        assert.equal(calls, scenario.calls);
        assert.deepEqual(countPairwiseVotes(votes), { observed: scenario.observed, alternative: scenario.alternative });
        assert.match(prompts[0], /Outcome A: return 9[\s\S]*Outcome B: return 7/);
        if (calls >= 2) { assert.match(prompts[1], /Outcome A: return 7[\s\S]*Outcome B: return 9/); }
        assert.equal(canSkipThirdPairwiseVote(votes.slice(0, 2)), calls >= 2 && votes[0].choice === 'unspecified' && votes[1].choice === 'unspecified');
    });
}
