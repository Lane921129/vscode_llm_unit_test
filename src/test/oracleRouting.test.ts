import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createHash } from 'crypto';
import { test, TestContext } from 'node:test';
import { createSuspiciousDecider, readOracleRouting, planPatternComparisons } from '../pipeline/caseTable/oracleRouting';
import { PatternGroup } from '../pipeline/caseTable/patternSource';
import { countPairwiseVotes, PairwiseVote, PatternCandidate } from '../pipeline/caseTable/bugPatterns';
import { collectPairwiseVotes } from '../pipeline/caseTable/pairwiseVoting';
import { CapturedCase, observedExpectation, survivorPairwiseAlternative } from '../pipeline/caseTable/runRowStage';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { emptyModelRequestSteps, modelRequestStep } from '../pipeline/caseTable/modelRequestSteps';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { createSpecDecider } from '../pipeline/caseTable/oracleDecision';
import { validateCaseTable } from '../pipeline/caseTable/caseTableStore';
import { SpecSources } from '../pipeline/caseTable/specSources';
import { buildTargetConfirmationItems } from '../pipeline/caseTable/confirmationQueue';
import { writeSpecMismatchArtifacts } from '../pipeline/caseTable/specMismatchReport';

const basis = 'Return the documented outcome for the supplied value.';
const spec = { signature: 'sample(value)', docstring: basis, annotations: [], requirements: [], returns: 'int', comments: [] as string[] };
const outcome = (value: string) => ({ kind: 'return' as const, value });
const item = (id: string, value = '1', origin: CaseRow['origin'] = 'analyst', parentRowId?: string): CapturedCase => ({
    row: { id, origin, scenario: 'documented input', category: 'normal', call: { args: '(7,)', kwargs: '{}' }, mocks: [],
        status: 'captured', ...(parentRowId ? { parentRowId, operator: 'numeric-zero' } : {}) },
    capture: { id, status: 'captured', actual: outcome(value) }
});
const source = 'def sample(value):\n    return value\n';
const candidate = (id: number, rank = id): PatternCandidate => ({ id: `P${id}`, rank, patternId: 'change-numeric-literal',
    transform: 'numeric-plus-one', line: 2, before: '    return value', after: `    return ${id}`,
    source: `def sample(value):\n    return ${id}\n` });

function harness(t: TestContext,
    choices: (request: { step?: string; user: string; index: number }) => string,
    groups: Array<{ candidateId: string; rowId: string; value: string; mergedCandidateIds?: string[] }> = [], candidates: PatternCandidate[] = [],
    guards: Array<{ id: string; source: string; patternId: string; template: string; line: number }> = [], comparisonAvailable = true,
    specification: SpecSources = spec, pairwiseBudget?: number) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-route-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const requests: Array<{ role: string; step?: string; user: string }> = [];
    const toolCalls: string[] = [];
    const toolLimits: Array<{ tool: string; limit: number }> = [];
    const decider = createSuspiciousDecider({ source, file: 'sample.py', target: 'sample', directory, spec: specification,
        pairwiseBudget,
        importPaths: [], dependencies: [], patterns: candidates.length > 0,
        decideExpected: createSpecDecider({ spec: specification, functionName: 'sample', python: 'unused', ask: async () => { throw new Error('Doc examples do not ask models.'); },
            compare: async request => {
                const r = request as { actual: { value: string }; predictions: Array<{ value: string }> };
                return { parsed: true, consistent: true, actualLiteral: true, matchesActual: r.actual.value === r.predictions[0].value };
            } }),
        compare: async request => {
            const r = request as { actual: { value: string }; predictions: Array<{ value: string }> };
            return { parsed: comparisonAvailable, consistent: comparisonAvailable, actualLiteral: comparisonAvailable, matchesActual: r.actual.value === r.predictions[0].value };
        },
        runTool: async (script, _args, input) => {
            toolCalls.push(path.basename(script));
            const r = JSON.parse(input!);
            if (typeof r.limit === 'number') { toolLimits.push({ tool: path.basename(script), limit: r.limit }); }
            const result = script.endsWith('sstub_candidates.py') ? { candidates }
                : script.endsWith('guard_candidates.py') ? { candidates: guards }
                : { differences: groups.filter(g => r.rows.some((row: { id: string }) => row.id === g.rowId)).map(g => ({
                    candidateId: g.candidateId, rowId: g.rowId, candidateActual: outcome(g.value),
                    originalActual: r.rows.find((row: { id: string }) => row.id === g.rowId).actual, mergedCandidateIds: g.mergedCandidateIds ?? [g.candidateId]
                })) };
            return { code: 0, stdout: JSON.stringify({ version: script.endsWith('sstub_differential.py') ? 'sstub-differential-v1' : 'sstub-candidates-v1',
                sourceSha256: createHash('sha256').update(source).digest('hex'), ...result }), stderr: '' };
        },
        ask: async (_system, user, options) => {
            requests.push({ ...options, user });
            return choices({ step: options.step, user, index: requests.length - 1 });
        }
    });
    return { decider, requests, toolCalls, toolLimits, directory };
}

test('source planner requests and accepts 200 SStuBs, preserves twelve guards, and rejects overflow', async t => {
    const candidates = Array.from({ length: 200 }, (_, i) => candidate(i + 1, 1));
    const { decider, toolLimits } = harness(t, () => '{"choice":"unspecified","basis":""}', [], candidates);
    await decider([item('C1')]);
    assert.equal(decider.report.candidateCount, 200);
    assert.deepEqual(toolLimits, [{ tool: 'sstub_candidates.py', limit: 200 }, { tool: 'guard_candidates.py', limit: 12 }]);
    const excess = harness(t, () => { throw new Error('Overflow cannot reach a model.'); }, [], [...candidates, candidate(201, 1)]);
    await assert.rejects(excess.decider([item('C1')]), /excessive source alternatives/);
});

test('the default comparison budget admits 32 groups and persists the effective limit', async t => {
    const candidates = Array.from({ length: 40 }, (_, i) => candidate(i + 1, i % 20 + 1));
    const groups = candidates.map((c, index) => ({ candidateId: c.id, rowId: 'C1', value: String(index + 100) }));
    const h = harness(t, () => '{"choice":"unspecified","basis":""}', groups, candidates);
    await h.decider([item('C1')]);
    assert.equal(h.decider.report.budget, 32);
    assert.equal(h.decider.report.usedGroups, 32);
    assert.equal(h.decider.report.unjudgedGroups, 8);
    assert.equal(h.requests.length, 64, '32 groups stop after two unspecified votes');
    const stored = JSON.parse(fs.readFileSync(path.join(h.directory, 'pattern_findings.json'), 'utf8'));
    assert.equal(stored.budget, 32);
});

test('a supported pattern-fix uses the current finding schema in the PR26 confirmation queue', async t => {
    const proposed = candidate(2, 1);
    const { decider, directory } = harness(t, ({ index }) => JSON.stringify({ choice: index % 2 === 0 ? 'B' : 'A', basis }),
        [{ candidateId: proposed.id, rowId: 'C1', value: '2' }], [proposed]);
    const result = (await decider([item('C1')])).get('C1')!;
    assert.equal(result.row.oracleStatus, 'spec-mismatch');
    const queue = buildTargetConfirmationItems({ filePath: path.join(directory, 'sample.py'), projectRoot: directory,
        funcName: 'sample', targetDirectory: directory, rows: [result.row], drafts: [] });
    assert.deepEqual(queue[0].suggestedFix, { line: 2, before: proposed.before, after: proposed.after, patternId: proposed.patternId });
});

test('a previously consumed merged member cannot suppress a new candidate on a different row', () => {
    const a = candidate(1, 7), b = candidate(2, 7), c = candidate(3, 14);
    const c2 = item('C2'), c3 = item('C3');
    const group = (members: typeof a[], captured: CapturedCase): PatternGroup => ({ candidate: members[0], candidates: members, item: captured,
        difference: { candidateId: members[0].id, rowId: captured.row.id, originalActual: captured.capture.actual!, candidateActual: outcome('2'),
            mergedCandidateIds: members.map(member => member.id) } });
    const plan = planPatternComparisons([group([a, b], c2), group([b, c], c3)], [c2, c3], new Set());
    assert.deepEqual(plan.map(entry => [entry.candidate.id, entry.item.row.id, entry.differingRows]), [['P1', 'C2', 1], ['P3', 'C3', 1]]);
});

test('merged source alternatives retain their edits in findings, mismatch markdown and the confirmation queue', async t => {
    const primary = candidate(1, 7), other = candidate(2, 14);
    const h = harness(t, ({ index }) => JSON.stringify({ choice: index % 2 === 0 ? 'B' : 'A', basis }),
        [{ candidateId: primary.id, rowId: 'C1', value: '2', mergedCandidateIds: [primary.id, other.id] }], [primary, other]);
    const result = (await h.decider([item('C1')])).get('C1')!;
    const expected = [{ id: other.id, patternId: other.patternId, line: other.line, before: other.before, after: other.after }];
    assert.equal(h.decider.report.findings[0].candidateId, primary.id, 'existing representative rank is preserved');
    assert.deepEqual(h.decider.report.findings[0].equivalentCandidates, expected);
    const queue = buildTargetConfirmationItems({ filePath: path.join(h.directory, 'sample.py'), projectRoot: h.directory,
        funcName: 'sample', targetDirectory: h.directory, rows: [result.row], drafts: [] });
    assert.deepEqual(queue[0].equivalentCandidates, expected);
    writeSpecMismatchArtifacts(h.directory, 'sample', [result.row], { moduleName: 'sample', target: 'sample', methodKind: 'module', isAsync: false,
        dependencies: [] }, new Map(), { patternFindings: h.decider.report });
    const markdown = fs.readFileSync(path.join(h.directory, 'spec_mismatch.md'), 'utf8');
    assert.match(markdown, /其他等效修正（在已測輸入上結果相同）/);
    assert.ok(markdown.includes(other.after));
});

for (const verdict of ['mutant', 'original', 'no-spec'] as const) {
    test(`mutant-pairwise ${verdict}: uses captured outcomes and the existing vote gate`, async t => {
        const { decider, requests, directory, toolCalls } = harness(t, ({ index }) => JSON.stringify({
            choice: verdict === 'original' ? 'A' : index % 2 === 0 ? 'B' : 'A', basis
        }), [], [], [], true, verdict === 'no-spec' ? { ...spec, docstring: null } : spec);
        const captured = item('C1', '1', 'quality-analyst');
        const result = (await decider([captured], [{ rowId: 'C1', mutantId: 'M1', outcome: outcome('2'), line: 2,
            before: '    return value', after: '    return value + 1' }])).get('C1')!;
        assert.equal(decider.report.usedGroups, 0);
        assert.deepEqual(toolCalls, []);
        assert.equal(requests.length, verdict === 'no-spec' ? 0 : verdict === 'original' ? 1 : 3);
        if (verdict !== 'mutant') {
            assert.equal(result.expectation?.value, '1');
            assert.notEqual(result.row.oracleStatus, 'spec-mismatch');
            return;
        }
        assert.equal(result.expectation, null);
        assert.equal(result.row.oracleSource, 'mutant-pairwise');
        assert.equal(result.row.expected?.value, '2');
        assert.equal(decider.report.mutantGroups, 1);
        const finding = decider.report.findings[0];
        assert.equal(finding.source, 'mutant-pairwise');
        assert.equal(finding.before, '    return value');
        writeSpecMismatchArtifacts(directory, 'sample', [result.row], { moduleName: 'sample', target: 'sample', methodKind: 'module', isAsync: false, dependencies: [] },
            new Map(), { patternFindings: decider.report });
        assert.match(fs.readFileSync(path.join(directory, 'spec_mismatch.md'), 'utf8'), /Before:     return value\nAfter:     return value \+ 1/);
        assert.match(fs.readFileSync(path.join(directory, 'test_spec_mismatch.py'), 'utf8'), /self.assertEqual\(result, 2\)/);
        const queue = buildTargetConfirmationItems({ filePath: path.join(directory, 'sample.py'), projectRoot: directory,
            funcName: 'sample', targetDirectory: directory, rows: [result.row], drafts: [] });
        assert.deepEqual(queue[0].suggestedFix, { line: 2, before: '    return value', after: '    return value + 1', patternId: 'mutant-pairwise' });
    });
}

test('survivor suggested changes prefer actual codeChange and fall back to the correct source-file line with from/to', () => {
    const survivor = { id: 'M1', line: 12, from: 'Gt', to: 'GtE' };
    const facts = { source: 'def f(value):\r\n    café = value\r\n    return café > 0\r\n', startLine: 10 };
    const fallback = survivorPairwiseAlternative('C3', outcome('1'), survivor, facts);
    assert.equal(fallback.before, '    return café > 0');
    assert.equal(fallback.after, 'Gt -> GtE');
    const exact = survivorPairwiseAlternative('C3', outcome('1'), { ...survivor,
        codeChange: { before: 'return café > 0', after: 'return café >= 0' } }, facts);
    assert.equal(exact.before, 'return café > 0');
    assert.equal(exact.after, 'return café >= 0');
});

test('mutant-pairwise still runs after all sixteen source groups are exhausted', async t => {
    const candidates = Array.from({ length: 16 }, (_, i) => candidate(i + 1));
    const groups = candidates.map((c, index) => ({ candidateId: c.id, rowId: 'C1', value: String(index + 100) }));
    const { decider, requests, toolCalls } = harness(t, ({ index }) => JSON.stringify(index < 32
        ? { choice: 'unspecified', basis: '' } : { choice: index % 2 === 0 ? 'B' : 'A', basis }), groups, candidates, [], true, spec, 16);
    await decider([item('C1')]);
    assert.equal(decider.report.usedGroups, 16);
    const calls = toolCalls.length;
    const result = (await decider([item('C2', '1', 'quality-analyst')], [{ rowId: 'C2', mutantId: 'M2', outcome: outcome('2'),
        line: 2, before: '    return value', after: 'Add -> Sub' }])).get('C2')!;
    assert.equal(decider.report.usedGroups, 16);
    assert.equal(decider.report.mutantGroups, 1);
    assert.equal(requests.length, 35, 'sixteen two-vote groups plus three real mutant votes');
    assert.equal(toolCalls.length, calls, 'the already-captured mutant is not regenerated as SStuB source candidates');
    assert.equal(result.row.oracleStatus, 'spec-mismatch');
});

test('early stopping has exactly the fixed-three mismatch verdict for every four-way vote sequence', async () => {
    for (const first of ['observed', 'alternative', 'either', 'unspecified']) {
        for (const second of ['observed', 'alternative', 'either', 'unspecified']) {
            for (const third of ['observed', 'alternative', 'either', 'unspecified']) {
                const sequence = [first, second, third];
                const results: PairwiseVote[][] = [];
                for (const early of [false, true]) {
                    let requests = 0;
                    const votes: PairwiseVote[] = [];
                    await collectPairwiseVotes({ spec, target: 'sample', ask: async (_system, _user, options) => {
                        assert.equal(options.temperature, 0.7);
                        const position = requests % 2 === 0 ? 'A' : 'B', support = sequence[requests++];
                        return JSON.stringify({ choice: support === 'observed' ? position : support === 'alternative'
                            ? position === 'A' ? 'B' : 'A' : support, basis });
                    } }, item('C1').row, outcome('1'), outcome('2'), votes, early);
                    const firstObserved = sequence.indexOf('observed');
                    const unknownStop = first === 'unspecified' && second === 'unspecified' ? 2 : 3;
                    assert.equal(requests, early ? Math.min(firstObserved >= 0 ? firstObserved + 1 : 3, unknownStop) : 3);
                    results.push(votes);
                }
                const mismatch = (votes: PairwiseVote[]) => {
                    const counts = countPairwiseVotes(votes);
                    return counts.alternative >= 2 && counts.observed === 0;
                };
                assert.equal(mismatch(results[0]), mismatch(results[1]), sequence.join(','));
            }
        }
    }
});

test('candidate rank, duplicate pairs, shared sixteen-group budget and supplements', async t => {
    const candidates = Array.from({ length: 20 }, (_, i) => candidate(i + 1));
    const groups = [...candidates].reverse().map(c => ({ candidateId: c.id, rowId: 'C1', value: String(c.rank + 10) }));
    groups.push({ ...groups[0] });
    groups.push({ candidateId: 'P1', rowId: 'C3', value: '30' });
    const h = harness(t, () => JSON.stringify({ choice: 'unspecified', basis: '' }), groups, candidates, [], true, spec, 16);
    await h.decider([item('C1'), item('C2', '2', 'variant', 'C1'), item('C4', '1', 'reviewer')]);
    assert.equal(h.requests.length, 32);
    assert.deepEqual(h.decider.report.findings.map(f => f.rank), Array.from({ length: 16 }, (_, i) => i + 1));
    assert.equal(h.decider.report.unjudgedGroups, 4);
    assert.deepEqual(h.decider.report.skippedSourceRows, { relation: 1, prediction: 1 });
    await h.decider([item('C3')]);
    assert.equal(h.requests.length, 32);
    assert.equal(h.decider.report.usedGroups, 16);
    assert.equal(h.decider.report.unjudgedGroups, 4);
    assert.equal(h.decider.report.budgetExhausted, true);
    assert.equal(h.toolCalls.filter(c => c === 'sstub_candidates.py').length, 1);
    assert.equal(h.toolCalls.filter(c => c === 'guard_candidates.py').length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(h.directory, 'pattern_findings.json'), 'utf8')).unjudgedGroups, 4);
});

function group(candidate: PatternCandidate, captured: CapturedCase, merged = [candidate]): PatternGroup {
    return { candidate, candidates: merged, item: captured, difference: { candidateId: candidate.id, rowId: captured.row.id,
        originalActual: captured.capture.actual!, candidateActual: outcome('99'), mergedCandidateIds: merged.map(c => c.id) } };
}

test('specific candidates precede broad candidates, even when a row merges both outcomes', () => {
    const broad = candidate(1), narrow = candidate(20);
    const cases = [item('C1'), item('C2'), item('C3')];
    const planned = planPatternComparisons([group(broad, cases[0], [broad, narrow]), group(broad, cases[1]), group(broad, cases[2])], cases, new Set());
    assert.deepEqual(planned.map(g => [g.candidate.id, g.differingRows]), [['P20', 1]]);
});

test('one row per candidate, Analyst then docstring then variant, preserving order within each origin', () => {
    const c = candidate(1);
    const cases = [item('C1', '1', 'variant'), item('C2', '1', 'docstring-example'), item('C3'), item('C4')];
    const groups = [...cases].reverse().map(row => group(c, row));
    const consumed = new Set<string>();
    const selected = planPatternComparisons(groups, cases, consumed);
    assert.equal(selected.length, 1);
    assert.equal(selected[0].item.row.id, 'C3');
    assert.equal(selected[0].differingRows, 4);
    assert.deepEqual(planPatternComparisons(groups, cases, consumed), []);
    assert.equal(planPatternComparisons(groups.slice(2), cases.slice(0, 2), new Set())[0].item.row.id, 'C2');
    assert.equal(planPatternComparisons([groups[3]], [cases[0]], new Set())[0].item.row.id, 'C1');
});

test('equal row counts use catalog rank and place guard candidates after SStuBs', () => {
    const cases = [item('C1'), item('C2')];
    const guard = candidate(21, 21), high = candidate(20), low = candidate(2);
    const selected = planPatternComparisons([group(guard, cases[0]), group(high, cases[0]), group(low, cases[1])], cases, new Set());
    assert.deepEqual(selected.map(g => g.candidate.rank), [2, 20, 21]);
});

test('candidate-queued rows skip relation/value, early observed vote keeps a formal regression', async t => {
    const h = harness(t, () => JSON.stringify({ choice: 'A', basis }), [{ candidateId: 'P1', rowId: 'C2', value: '3' }], [candidate(1)]);
    const decisions = await h.decider([item('C1'), item('C2', '2', 'variant', 'C1')]);
    assert.equal(h.requests.length, 1);
    assert.equal(decisions.get('C2')!.row.oracleStatus, 'spec-matched');
    assert.deepEqual(decisions.get('C2')!.row.expected, { ...outcome('2'), source: 'spec', confirmedBySpec: false, preferredBySpec: true, votes: 1 });
    assert.deepEqual(decisions.get('C2')!.expectation?.value, '2');
});

test('guard candidates run after rank twenty and use the same pairwise budget', async t => {
    const h = harness(t, () => '{"choice":"unspecified","basis":""}',
        [{ candidateId: 'G1', rowId: 'C1', value: '3' }, { candidateId: 'P20', rowId: 'C1', value: '2' }], [candidate(20)],
        [{ id: 'G1', source: 'def sample(value):\n    if value is None: return None\n    return value\n',
            patternId: 'missing-if-guard', template: 'none', line: 2 }]);
    await h.decider([item('C1')]);
    assert.deepEqual(h.decider.report.findings.map(f => f.rank), [20, 21]);
    assert.equal(h.decider.report.usedGroups, 2);
    assert.equal(h.decider.report.candidateCount, 2);
    assert.equal(h.decider.report.findings[1].after, '    if value is None: return None');
});

test('docstring examples keep model-free comparison and mismatch exclusion', async t => {
    const h = harness(t, () => { throw new Error('No model requests for literal examples.'); });
    const matching = item('D1', '1', 'docstring-example');
    const different = item('D2', '2', 'docstring-example');
    matching.row.docstringExpected = outcome('1');
    different.row.docstringExpected = outcome('1');
    const result = await h.decider([matching, different]);
    assert.equal(result.get('D1')!.row.oracleStatus, 'spec-matched');
    assert.equal(result.get('D2')!.row.oracleStatus, 'spec-mismatch');
    assert.equal(result.get('D2')!.row.oracleSource, 'docstring-example');
    assert.equal(result.get('D2')!.expectation, null);
    assert.equal(h.requests.length, 0);
});

for (const scenario of [
    { relation: 'different', actual: '2', status: 'observed-unconfirmed', requests: 1 },
    { relation: 'same', actual: '2', status: 'spec-mismatch', requests: 4 },
    { relation: 'different', actual: '1', status: 'needs-review', requests: 1 },
    { relation: 'unspecified', actual: '2', status: 'observed-unconfirmed', requests: 1 }
]) {
    test(`relation route: ${scenario.relation}, actual ${scenario.actual}`, async t => {
        let pair = 0;
        const h = harness(t, request => request.step === 'relation' ? JSON.stringify({ relation: scenario.relation, basis })
            : JSON.stringify({ choice: pair++ % 2 === 0 ? 'B' : 'A', basis }));
        const decisions = await h.decider([item('C1'), item('C2', scenario.actual, 'variant', 'C1')]);
        const decision = decisions.get('C2')!;
        assert.equal(h.requests.length, scenario.requests);
        assert.equal(decision.row.oracleStatus, scenario.status);
        assert.equal(decision.row.oracleSource, scenario.status === 'spec-mismatch' ? 'relation-pairwise'
            : scenario.status === 'needs-review' ? 'relation' : undefined);
        assert.equal(decision.expectation === null, scenario.status === 'spec-mismatch');
        if (scenario.status === 'spec-mismatch') { assert.equal(decision.row.expected?.value, '1'); }
    });
}

test('relation asks at most twelve rows per target, including later supplements', async t => {
    const h = harness(t, () => JSON.stringify({ relation: 'unspecified', basis: '' }));
    await h.decider([item('C1'), ...Array.from({ length: 14 }, (_, i) => item(`V${i}`, '1', 'variant', 'C1'))]);
    await h.decider([item('later', '1', 'variant', 'C1')]);
    assert.equal(h.requests.length, 12);
    assert.equal(h.decider.report.relationCheckedRows, 12);
});

test('an unknown Python relation comparison never becomes a conflicting outcome', async t => {
    const h = harness(t, () => JSON.stringify({ relation: 'same', basis }), [], [], [], false);
    const result = await h.decider([item('C1'), item('C2', '2', 'variant', 'C1')]);
    assert.equal(h.requests.length, 1);
    assert.equal(result.get('C2')!.row.oracleStatus, 'observed-unconfirmed');
    assert.equal(h.decider.report.usedGroups, 0);
});

test('annotations alone cannot enable speculation or legacy unstable grading in the new route', async t => {
    const h = harness(t, () => { throw new Error('No independent specification exists.'); }, [], [], [], true, { ...spec, docstring: null });
    const result = await h.decider([item('C1'), item('C2', '2', 'variant', 'C1'), item('C3', '3', 'reviewer')]);
    assert.equal(h.requests.length, 0);
    assert.ok([...result.values()].every(decision => decision.row.oracleStatus === 'observed-unconfirmed' && decision.expectation));
});

for (const predicted of ['1', '2']) {
    test(`one value prediction ${predicted} ${predicted === '1' ? 'matches' : 'queues pairwise'}`, async t => {
        let pair = 0;
        const h = harness(t, request => request.step === 'spec-prediction' ? JSON.stringify({ expect: `return ${predicted}`, basis })
            : JSON.stringify({ choice: pair++ % 2 === 0 ? 'B' : 'A', basis }));
        const decisions = await h.decider([item('C1'), item('R1', '1', 'reviewer'), item('D1', '1', 'docstring-example')]);
        assert.equal(h.requests.length, predicted === '1' ? 1 : 4);
        const result = decisions.get('R1')!;
        assert.equal(result.row.oracleStatus, predicted === '1' ? 'spec-matched' : 'spec-mismatch');
        assert.equal(result.row.expected?.votes, predicted === '1' ? 1 : 3);
        assert.equal(result.row.oracleSource, predicted === '1' ? 'spec-oracle' : 'prediction-pairwise');
        assert.ok(![...decisions.values()].some(d => d.row.oracleStatus === 'prediction-unstable'));
    });
}

test('model failure retains partial votes/observed tests; invalid basis cannot create mismatch', async t => {
    const groups = [{ candidateId: 'P1', rowId: 'C1', value: '2' }];
    const h = harness(t, request => {
        if (request.index > 0) { throw new AnalysisStageError('model-api', 'model-request', 'unavailable'); }
        return JSON.stringify({ choice: 'B', basis });
    }, groups, [candidate(1)]);
    const result = await h.decider([item('C1')]);
    assert.equal(result.get('C1')!.row.oracleStatus, 'observed-unconfirmed');
    assert.equal(h.decider.report.findings[0].votes.length, 1);
    assert.equal(h.decider.requestFailures.length, 1);
    const invalid = harness(t, () => JSON.stringify({ choice: 'B', basis: 'not a specification quote' }), groups, [candidate(1)]);
    assert.equal((await invalid.decider([item('C1')])).get('C1')!.row.oracleStatus, 'observed-unconfirmed');
});

test('routing defaults and per-step classification include failed/corrective requests without wire changes', () => {
    assert.equal(readOracleRouting(undefined), 'suspicious-first');
    assert.equal(readOracleRouting('all-rows'), 'all-rows');
    const counts = emptyModelRequestSteps();
    for (const role of ['analyst-scenario', 'analyst-scenario-correction', 'case-table-review', 'case-table-review-correction',
        'writer-row-setup', 'analyst-spec', 'analyst-spec-correction', 'analyst-spec-pairwise',
        'quality-analyst', 'quality-analyst-correction', 'bug-fixer-row', 'unknown']) { counts[modelRequestStep(role)]++; }
    counts[modelRequestStep('analyst-spec', 'relation')]++;
    assert.deepEqual(counts, { analyst: 2, review: 2, setup: 1, 'spec-prediction': 2, relation: 1,
        pairwise: 1, scan: 0, 'quality-analyst': 2, 'bug-fixer': 1, other: 1 });
});

test('preferred outcomes persist distinctly from confirmed outcomes and reject invalid vote counts', () => {
    const row = { ...item('C1').row, expected: { ...outcome('1'), source: 'spec', confirmedBySpec: false, preferredBySpec: true, votes: 1 },
        oracleStatus: 'spec-matched', oracleSource: 'relation-pairwise' };
    const table = { version: 'case-table-v1', target: 'sample', rows: [row] };
    assert.deepEqual(validateCaseTable(JSON.parse(JSON.stringify(table))).rows[0].expected, row.expected);
    for (const votes of [0, 4, 1.5, true, '1']) {
        assert.throws(() => validateCaseTable({ ...table, rows: [{ ...row, expected: { ...row.expected, votes } }] }), /votes/);
    }
});
