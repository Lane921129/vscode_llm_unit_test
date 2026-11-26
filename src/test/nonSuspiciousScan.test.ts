import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test, TestContext } from 'node:test';
import { createSuspiciousDecider } from '../pipeline/caseTable/oracleRouting';
import { CapturedCase, finalizeRowStageScan, observedExpectation, RowStageResult } from '../pipeline/caseTable/runRowStage';
import { CaseTableFacts } from '../pipeline/caseTable/caseTableFacts';
import { CaseRow } from '../pipeline/caseTable/caseTable';
import { readNonSuspiciousScan } from '../pipeline/caseTable/caseTableSettings';
import { AnalysisStageError } from '../utils/executionFailureCategory';

const basis = 'Return the supplied value unchanged.';
const item = (id: string, origin: CaseRow['origin'] = 'analyst'): CapturedCase => ({
    row: { id, origin, scenario: `value ${id}`, category: 'normal', call: { args: `(${id.slice(1)},)`, kwargs: '{}' }, mocks: [], status: 'captured' },
    capture: { id, status: 'captured', actual: { kind: 'return', value: '9' } }
});

function harness(t: TestContext, predict: string, settings: { nonSuspiciousScan?: 'auto' | 'off'; remaining?: () => number;
    fail?: Error; pairwiseBudget?: number; vote?: (index: number) => string } = {}) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const requests: { role: string; step?: string; user: string }[] = [];
    let votes = 0;
    const decider = createSuspiciousDecider({ file: 'sample.py', source: 'def sample(value):\n    return value + 2\n', target: 'sample', directory,
        spec: { signature: 'sample(value)', docstring: basis, requirements: [], comments: [], annotations: [], returns: null },
        patterns: false, dependencies: [], importPaths: [], nonSuspiciousScan: settings.nonSuspiciousScan, pairwiseBudget: settings.pairwiseBudget,
        remainingLogicalRequests: settings.remaining,
        runTool: async () => { throw new Error('No source candidates requested.'); },
        decideExpected: async (row, capture) => observedExpectation(row, capture),
        compare: async request => {
            const r = request as { actual: { value: string }; predictions: { value: string }[] };
            return { parsed: true, consistent: true, actualLiteral: true, matchesActual: r.actual.value === r.predictions[0].value };
        },
        ask: async (_system, user, options) => {
            requests.push({ ...options, user });
            assert.ok(!user.includes('return value + 2'), 'blind predictor never sees implementation');
            if (settings.fail) { throw settings.fail; }
            if (options.step === 'scan') {
                assert.ok(!user.includes('"value":"9"'), 'blind predictor never sees captured outcome');
                return predict;
            }
            const choice = settings.vote?.(votes) ?? (votes % 2 === 0 ? 'B' : 'A');
            votes++;
            return JSON.stringify({ choice, basis });
        }
    });
    return { decider, requests, directory };
}

test('scan setting accepts auto/off, defaults auto and rejects invalid values', () => {
    assert.equal(readNonSuspiciousScan(undefined), 'auto');
    assert.equal(readNonSuspiciousScan('off'), 'off');
    assert.throws(() => readNonSuspiciousScan('all'), /auto or off/);
});

for (const [name, reply, disagreements, unverified] of [
    ['matched', JSON.stringify({ expect: 'return 9', basis }), 0, 0],
    ['unknown', '{"expect":"unspecified","basis":""}', 0, 0],
    ['unverified', '{"expect":"return 7","basis":"fabricated requirement"}', 1, 1]
] as const) {
    test(`scan ${name} does not change expectation, status or comparison groups`, async t => {
        const h = harness(t, reply);
        const captured = item('C1');
        const prior = (await h.decider([captured])).get('C1')!;
        const result = (await h.decider.scan([{ ...captured, row: prior.row }])).get('C1')!;
        assert.deepEqual(result.row, prior.row);
        assert.equal(h.requests.length, 1);
        assert.deepEqual(h.decider.report.scan, { checkedRows: 1, disagreements, unverifiedDisagreements: unverified, escalated: 0, skippedForBudget: 0 });
        assert.equal(h.decider.report.usedGroups, 0);
        assert.ok(fs.readFileSync(path.join(h.directory, 'scan_events.jsonl'), 'utf8').includes(name === 'unverified' ? 'unverified-disagreement' : name));
    });
}

test('verified scan disagreement escalates into the existing three swapped votes and consumes one group', async t => {
    const h = harness(t, JSON.stringify({ expect: 'return 7', basis }));
    const captured = item('C1');
    const prior = (await h.decider([captured])).get('C1')!;
    const result = (await h.decider.scan([{ ...captured, row: prior.row }])).get('C1')!;
    assert.equal(result.row.oracleStatus, 'spec-mismatch');
    assert.equal(result.row.oracleSource, 'scan');
    assert.equal(result.expectation, null);
    assert.equal(h.decider.report.usedGroups, 1);
    assert.equal(h.requests.length, 4, 'the scan vote is not reused as a confirmation');
    assert.deepEqual(h.decider.report.findings[0].votes.map(vote => [vote.observedPosition, vote.supports]),
        [['A', 'alternative'], ['B', 'alternative'], ['A', 'alternative']]);
    assert.equal(h.decider.report.scan?.escalated, 1);
    await h.decider.scan([captured]);
    assert.equal(h.requests.length, 4, 'one scan per row across batches');
});

test('scan upgrade preserves observed-preferred early stopping', async t => {
    const h = harness(t, JSON.stringify({ expect: 'return 7', basis }), { vote: () => 'A' });
    const captured = item('C1');
    const prior = (await h.decider([captured])).get('C1')!;
    const result = (await h.decider.scan([{ ...captured, row: prior.row }])).get('C1')!;
    assert.equal(result.row.oracleStatus, 'spec-matched');
    assert.equal(h.requests.length, 2);
    assert.equal(h.decider.report.findings[0].votes.length, 1);
});

test('scan uses origin priority, a global forty-row cap and excludes already judged/user rows', async t => {
    const h = harness(t, '{"expect":"unspecified","basis":""}');
    const rows = [item('C1', 'variant'), item('C2', 'quality-analyst'), item('C3', 'reviewer'),
        ...Array.from({ length: 42 }, (_, i) => item(`C${i + 4}`))];
    await h.decider.scan(rows);
    assert.equal(h.requests.length, 40);
    assert.ok(h.requests[0].user.includes('Call: sample(4)'));
    await h.decider.scan([item('C99')]);
    assert.equal(h.requests.length, 40);
    const judged = harness(t, '{"expect":"unspecified","basis":""}');
    const reviewer = item('C1', 'reviewer');
    await judged.decider([reviewer]);
    await judged.decider.scan([reviewer, { ...item('C2'), row: { ...item('C2').row, oracleSource: 'user' } }]);
    assert.equal(judged.requests.filter(r => r.step === 'scan').length, 0);
});

test('off and fewer than eight remaining requests prevent scan calls; eight permits one', async t => {
    const off = harness(t, '', { nonSuspiciousScan: 'off' });
    await off.decider.scan([item('C1')]); assert.equal(off.requests.length, 0);
    let remaining = 8;
    const h = harness(t, '{"expect":"unspecified","basis":""}', { remaining: () => remaining-- });
    await h.decider.scan([item('C1'), item('C2')]);
    assert.equal(h.requests.length, 1); assert.equal(h.decider.report.scan?.skippedForBudget, 1);
});

test('scan count-budget failure keeps measured rows; deadlines and tool failures propagate', async t => {
    const budget = harness(t, '', { fail: new AnalysisStageError('budget', 'target-budget', 'limit') });
    assert.equal((await budget.decider.scan([item('C1')])).size, 1);
    assert.equal(budget.decider.report.scan?.skippedForBudget, 1);
    for (const fail of [new AnalysisStageError('timeout', 'target-budget', 'deadline'), new Error('tool failure')]) {
        const h = harness(t, '', { fail });
        await assert.rejects(h.decider.scan([item('C1')]), error => error === fail);
    }
});

test('verified disagreements cannot exceed the shared pairwise group allowance', async t => {
    const h = harness(t, JSON.stringify({ expect: 'return 7', basis }), { pairwiseBudget: 1 });
    const captures = [item('C1'), item('C2')];
    const prior = await h.decider(captures);
    await h.decider.scan(captures.map(captured => ({ ...captured, row: prior.get(captured.row.id)!.row })));
    assert.equal(h.decider.report.usedGroups, 1);
    assert.equal(h.decider.report.scan?.checkedRows, 2);
    assert.equal(h.decider.report.scan?.disagreements, 2);
    assert.equal(h.decider.report.scan?.escalated, 1);
    assert.equal(h.decider.report.scan?.skippedForBudget, 1);
    assert.equal(h.requests.filter(request => request.role === 'analyst-spec-pairwise').length, 3);
});

test('final scan preserves a previously runnable needs-review row when its verdict is unchanged', async t => {
    const h = harness(t, '{"expect":"unspecified","basis":""}');
    const captured = item('C1');
    const row: CaseRow = { ...captured.row, status: 'test-passed', oracleStatus: 'needs-review', oracleSource: 'relation',
        actual: captured.capture.actual, testMethod: 'test_c1' };
    const stage: RowStageResult = { rows: [row], terminal: 'usable', reasonCode: 'usable', passing: new Map([['C1', 'existing method']]),
        passingMethods: 1, setups: new Map(), testFile: 'already-measured.py' };
    // No runtime/facts access is allowed when the scan does not change a verdict.
    const result = await finalizeRowStageScan({ runtime: { python: 'must-not-run', sourceFile: 'sample.py', target: 'sample', importPaths: [], artifacts: h.directory },
        facts: undefined as unknown as CaseTableFacts, mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 } }, stage,
        [{ ...captured, row }], h.decider.scan);
    assert.equal(h.requests.length, 0);
    assert.equal(result.terminal, 'usable');
    assert.equal(result.testFile, stage.testFile);
    assert.equal(result.passingMethods, 1);
    assert.deepEqual(result.passing, stage.passing);
    assert.deepEqual(result.rows, stage.rows);
});
