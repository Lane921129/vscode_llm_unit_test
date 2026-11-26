import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { applyPairwiseDecision, createPatternDecider, PairwiseVote, sourceEdit } from '../pipeline/caseTable/bugPatterns';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { observedExpectation } from '../pipeline/caseTable/runRowStage';
import { SpecSources } from '../pipeline/caseTable/specSources';
import { getPairwiseSpecPrompt, parsePairwisePrediction } from '../roles/specOracle';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { createHash } from 'crypto';

const row: CaseRow = { id: 'C1', origin: 'analyst', category: 'boundary', scenario: 'equal endpoint',
    call: { args: '(7,)', kwargs: '{}' }, mocks: [], status: 'captured' };
const actual = { kind: 'return' as const, value: 'False' };
const alternate = { kind: 'return' as const, value: 'True' };
const spec: SpecSources = { signature: 'inside(value)', docstring: 'The endpoint is included in the allowed interval.',
    annotations: [], returns: 'bool', requirements: [], comments: [] };
const capture = { id: 'C1', status: 'captured' as const, actual };
const vote = (supports: PairwiseVote['supports']): PairwiseVote => ({ choice: 'A', basis: spec.docstring!,
    basisVerified: true, observedPosition: 'A', supports });

test('pairwise thresholds, stable matched conflict, prior mismatches and non-value concerns', () => {
    const base = observedExpectation(row, capture);
    const alt = [vote('alternative'), vote('alternative'), vote('neither')];
    const obs = [vote('observed'), vote('observed'), vote('neither')];
    assert.equal(applyPairwiseDecision(base, alternate, alt).row.oracleStatus, 'spec-mismatch');
    assert.equal(applyPairwiseDecision(base, alternate, alt).row.oracleSource, 'pattern-fix');
    assert.deepEqual(applyPairwiseDecision(base, alternate, alt).row.expected?.value, 'True');
    assert.equal(applyPairwiseDecision(base, alternate, obs).row.expected?.confirmedBySpec, true);
    assert.equal(applyPairwiseDecision(base, alternate, [vote('observed'), ...alt]).row.oracleStatus, 'observed-unconfirmed');
    const matched = { ...base, row: { ...base.row, oracleStatus: 'spec-matched' as const } };
    assert.equal(applyPairwiseDecision(matched, alternate, alt).row.oracleStatus, 'needs-review');
    assert.equal(applyPairwiseDecision(matched, alternate, alt).expectation, null);
    const mismatch = { ...base, row: { ...base.row, oracleStatus: 'spec-mismatch' as const } };
    assert.equal(applyPairwiseDecision(mismatch, alternate, obs), mismatch);
    const concern = { ...base, row: { ...base.row, oracleStatus: 'needs-review' as const, oracleSource: 'repeat-call' as const } };
    assert.equal(applyPairwiseDecision(concern, alternate, obs), concern);
    assert.equal(applyPairwiseDecision(base, alternate, [vote('alternative')]), base);
});

test('pairwise prompt is specification-only, uses approved text, supports setup and strict one-line objects', () => {
    const prompt = getPairwiseSpecPrompt({ ...spec, source: 'DO_NOT_SHOW_BODY', actual: 'DO_NOT_SHOW_ACTUAL' } as SpecSources,
        row, 'inside', actual, alternate);
    assert.match(prompt.system, /^You judge which of two possible outcomes/);
    assert.ok(prompt.user.includes('Call: inside(7)\nOutcome A: return False\nOutcome B: return True'));
    for (const prohibited of ['DO_NOT_SHOW', 'equal endpoint', 'mutant', 'bug', 'fix', 'pattern', 'original', 'current']) {
        assert.ok(!(prompt.system + prompt.user).includes(prohibited), prohibited);
    }
    assert.ok(getPairwiseSpecPrompt(spec, { ...row, call: { needsSetup: 'a small sequence' } }, 'inside', actual, alternate).user.includes('Inputs: a small sequence'));
    assert.equal(parsePairwisePrediction('{"choice":"A","basis":""}'), null);
    assert.equal(parsePairwisePrediction('prose\n{"choice":"A","basis":"known"}'), null);
    assert.equal(parsePairwisePrediction('{"choice":"C","basis":"known"}'), null);
    assert.equal(parsePairwisePrediction('{"choice":"either","basis":""}')?.choice, 'either');
    assert.equal(parsePairwisePrediction('{"choice":"unspecified","basis":""}')?.choice, 'unspecified');
});

test('source edit preserves Unicode offsets for evaluator replay', () => {
    const before = '# π🙂\nvalue = 7\n', after = '# π🙂\nvalue = 8\n';
    const edit = sourceEdit(before, after);
    const bytes = Buffer.from(before);
    assert.equal(Buffer.concat([bytes.subarray(0, edit.start), Buffer.from(edit.replacement), bytes.subarray(edit.end)]).toString(), after);
});

test('malformed reports and source drift remain tool failures without asking a model', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pairwise-invalid-'));
    try {
        const source = 'def inside(value):\n    return value\n';
        const sourceSha256 = createHash('sha256').update(source).digest('hex');
        for (const report of [null, [], { version: 'sstub-candidates-v1', sourceSha256: '0'.repeat(64), candidates: [] },
            { version: 'sstub-candidates-v1', sourceSha256, candidates: [null] }]) {
            const decider = createPatternDecider({ file: 'sample.py', source, target: 'inside', directory, spec,
                importPaths: [], dependencies: [], decideExpected: async (r, c) => observedExpectation(r, c),
                runTool: async () => ({ code: 0, stdout: JSON.stringify(report), stderr: '' }),
                ask: async () => { throw new Error('A tool failure must never request model repair.'); } });
            await assert.rejects(decider([{ row, capture }]), error => error instanceof AnalysisStageError
                && error.category === 'tool' && error.stage === 'bug-patterns');
        }
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('A/B alternation, exact basis, twelve-group budget, duplicate outcomes and optional group failure', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pairwise-unit-'));
    try {
        const candidates = Array.from({ length: 14 }, (_, index) => ({ id: `P${index + 1}`, rank: index + 1,
            patternId: 'change-numeric-literal', transform: 'numeric-plus-one', line: 2,
            before: '    return 7', after: `    return ${index + 8}`, source: `def inside(value):\n    return ${index + 8}\n` }));
        const responses = ['B', 'A', 'either'];
        let requests = 0;
        const groupRequests = new Map<string, number>();
        const decider = createPatternDecider({ file: 'sample.py', source: 'def inside(value):\n    return 7\n', target: 'inside',
            directory, spec, importPaths: [], dependencies: [], decideExpected: async (r, c) => observedExpectation(r, c),
            runTool: async script => ({ code: 0, stderr: '', stdout: JSON.stringify({
                sourceSha256: createHash('sha256').update('def inside(value):\n    return 7\n').digest('hex'),
                ...(script.endsWith('sstub_candidates.py') ? { version: 'sstub-candidates-v1', candidates }
                : { version: 'sstub-differential-v1', differences: [...candidates, candidates[0]].map((candidate, index) => ({
                    candidateId: candidate.id, rowId: 'C1', originalActual: actual,
                    candidateActual: { kind: 'return', value: String(index === 14 ? 8 : index + 8) }, mergedCandidateIds: [candidate.id] })) }) }) }),
            ask: async (_system, user, options) => {
                assert.equal(options.temperature, 0.7);
                requests++;
                const alternative = /Outcome [AB]: return (\d+)/.exec(user)![1];
                const index = groupRequests.get(alternative) ?? 0;
                groupRequests.set(alternative, index + 1);
                assert.ok(user.includes(`Outcome ${index === 1 ? 'B' : 'A'}: return False`));
                if (alternative === '11' && index === 1) { throw new AnalysisStageError('model-api', 'request', 'unavailable'); }
                return JSON.stringify({ choice: responses[index], basis: alternative === '9' ? 'An invented explanation.' : spec.docstring });
            } });
        const result = await decider([{ row, capture }]);
        assert.equal(result.get('C1')?.row.oracleStatus, 'spec-mismatch');
        assert.equal(requests, 35);
        assert.equal(decider.report.usedGroups, 12);
        assert.equal(decider.report.unjudgedGroups, 2);
        assert.equal(decider.report.budgetExhausted, true);
        assert.equal(decider.report.findings[0].alternativeVotes, 2);
        assert.equal(decider.report.findings[1].alternativeVotes, 0);
        assert.ok(decider.report.findings[1].votes.every(v => v.supports === 'neither'));
        assert.equal(decider.report.findings[3].decision, 'request-failed');
        assert.equal(decider.report.findings[3].votes.length, 1);
        assert.equal(decider.report.findings[3].alternativeVotes, 1, 'partial votes remain visible without adopting their result');
        assert.equal(decider.requestFailures.length, 1);
        assert.deepEqual(decider.report.findings[0].votes.map(v => v.observedPosition), ['A', 'B', 'A']);
        assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'pattern_findings.json'), 'utf8')).usedGroups, 12);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
