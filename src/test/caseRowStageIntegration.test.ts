import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { observedExpectation } from '../pipeline/caseTable/runRowStage';
import { fixPreservesContract, runTestFile } from '../pipeline/caseTable/rowExecution';
import { parseRowFixResponse } from '../roles/bugFixer';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';
import { AnalysisStageError } from '../utils/executionFailureCategory';

const root = path.resolve(__dirname, '../..');
const python = resolvePythonExecutable(undefined, root);
const line = (fields: Record<string, string>) => JSON.stringify({ kwargs: '{}', mocks: '', requirement: '', ...fields });
const SOURCE = 'class Box:\n    def __init__(self, size):\n        self.size = size\n\n    def grow(self, extra):\n        if extra < 0:\n            raise ValueError("negative")\n        return self.size + extra\n\n\ndef double(value):\n    return value * 2\n';

test('scenario rejection artifacts contain bounded redacted excerpts without changing executable rows', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-rejection-excerpt-'));
    const secret = 'fake-pr33-private-value-0123456789';
    try {
        const project = path.join(directory, 'project');
        fs.mkdirSync(project);
        const file = path.join(project, 'sample.py');
        fs.writeFileSync(file, 'def double(value):\n    """Return twice the value."""\n    return value * 2\n', 'utf8');
        let requests = 0;
        const result = await runCaseTablePipeline({ filePath: file, funcName: 'double', projectRoot: project,
            outputPath: path.join(directory, 'out'), sessionDate: 'excerpt', pythonExecutable: python,
            specOracle: 'off', qualityAnalyst: 'off', caseTableReview: 'off', edgeVariants: 'off', extendedVariants: 'off',
            callChecks: 'off', staticChecks: 'off', bugPatterns: 'off', specDrafts: 'off', confirmationQueue: 'off',
            knownSecrets: [secret], log: () => undefined, mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
            requestModel: async () => {
                requests++;
                return [line({ scenario: 'double three', category: 'normal', args: '(3,)' }),
                    'not a row ' + secret + ' person@example.invalid', 'not a row person@example.invalid', '界'.repeat(4100)].join('\n');
            } });
        assert.equal(requests, 1);
        assert.equal(result.rows[0].status, 'test-passed');
        assert.equal(result.rows[0].actual?.value, '6');
        const raw = fs.readFileSync(path.join(result.directory, 'case_table_rejections.json'), 'utf8');
        const report = JSON.parse(raw);
        assert.deepEqual(report.rejected.map((item: { reason: string; line: number }) => [item.line, item.reason]),
            [[2, 'invalid-json'], [3, 'invalid-json'], [4, 'invalid-json']]);
        assert.equal(report.rejected[0].rawExcerpt, '[withheld-sensitive-content]');
        assert.equal(report.rejected[1].rawExcerpt, 'not a row [redacted-email]');
        assert.equal(Array.from(report.rejected[2].rawExcerpt).length, 4000);
        assert.ok(!raw.includes(secret));
        assert.ok(!raw.includes('person@example.invalid'));
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

async function run(target: string, replies: (string | Error)[], extra: Partial<Parameters<typeof runCaseTablePipeline>[0]> = {}) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-rows-'));
    const project = path.join(directory, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'shapes.py'), SOURCE, 'utf8');
    const prompts: string[] = [];
    try {
        const result = await runCaseTablePipeline({ oracleRouting: 'all-rows', caseTableReview: 'off', edgeVariants: 'off',
            filePath: path.join(project, 'shapes.py'), funcName: target, projectRoot: project, outputPath: path.join(directory, 'out'),
            sessionDate: 'rows', pythonExecutable: python, specOracle: 'off', qualityAnalyst: 'off', log: () => undefined,
            mutation: { engine: 'builtin', workers: 1, stageSeconds: 60 },
            requestModel: async (_system, user, options) => {
                prompts.push(user);
                options?.onTiming?.({ version: 'model-request-timing-v1', kind: 'transport', outcome: 'completed',
                    ollama: { promptEvalCount: 40, evalCount: 12, completionReason: 'stop' } });
                const reply = replies.shift();
                if (reply === undefined) { throw new Error('unexpected request'); }
                if (reply instanceof Error) { throw reply; }
                return reply;
            },
            ...extra
        });
        const eventsFile = path.join(result.directory, 'role_events.jsonl');
        const events = fs.existsSync(eventsFile)
            ? fs.readFileSync(eventsFile, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
        const knowledgeFile = path.join(result.directory, 'function_knowledge.json');
        const knowledge = fs.existsSync(knowledgeFile) ? JSON.parse(fs.readFileSync(knowledgeFile, 'utf8')) : null;
        const summaryFile = path.join(result.directory, 'v2_result.json');
        const summary = fs.existsSync(summaryFile) ? JSON.parse(fs.readFileSync(summaryFile, 'utf8')) : null;
        const reportFile = path.join(result.directory, 'final_report.md');
        const report = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, 'utf8') : '';
        return { result, prompts, remaining: replies.length, events, knowledge, summary, report };
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('instance methods get one Writer setup per row and then run as host-written tests', async () => {
    const setup = (size: number) => '```python\ninstance = target_module.Box(' + size + ')\nargs = (3,)\nkwargs = {}\n```';
    const messages: Record<string, unknown>[] = [];
    const { result, prompts, events, knowledge } = await run('Box.grow', [
        [line({ scenario: '加三', category: 'normal', args: '(3,)' }), line({ scenario: '負數', category: 'error', args: '(-1,)' })].join('\n'),
        setup(2),
        '```python\ninstance = target_module.Box(2)\nargs = (-1,)\nkwargs = {}\n```'
    ], { postMessage: message => { messages.push(message); } });
    assert.equal(prompts.length, 3);
    assert.match(prompts[1], /- instance: the Box object whose method is tested/);
    assert.ok(prompts[1].includes('Class context:\n```python\nclass Box:\n    def __init__(self, size):\n        self.size = size\n```'),
        'the real facts tool supplies the class line and __init__ to the setup prompt');
    assert.ok(prompts[1].includes('instance = target_module.Item(name="a", size=2)\nargs = (3,)'));
    assert.deepEqual(result.rows.map(row => [row.id, row.status, row.actual?.value]), [['C1', 'test-passed', '5'], ['C2', 'test-passed', 'ValueError']]);
    assert.equal(result.stage!.terminal, 'usable');
    const coverage = result.stage!.coverage!;
    assert.ok(coverage.available ? typeof coverage.linePercent === 'number' : typeof coverage.reasonCode === 'string',
        'coverage is either measured or carries a reason code; it never changes the usable tier');
    const outcome = messages.find(message => message.command === 'updateOutcome')!;
    assert.deepEqual(outcome.caseTable, { tier: 'usable', usableRows: 2, totalRows: 2, specMismatch: 0 });
    assert.equal(outcome.fileName, 'shapes.py:Box.grow');
    const requests = events.filter(event => event.stage === 'model-request');
    assert.deepEqual(requests.filter(event => event.status === 'requested').map(event => event.detail.role),
        ['analyst-scenario', 'writer-row-setup', 'writer-row-setup'], 'every v2 request is journaled with its role');
    assert.equal(requests.filter(event => event.status === 'completed').length, 3);
    const timing = requests.find(event => event.status === 'timing');
    assert.deepEqual([timing.detail.role, timing.detail.kind, timing.detail.ollama.evalCount, timing.detail.ollama.completionReason],
        ['analyst-scenario', 'transport', 12, 'stop'], 'transport telemetry is recorded in the v1 timing shape');
    assert.ok(events.every(event => typeof event.runId === 'string' && typeof event.sourceHash === 'string' && Number.isInteger(event.sequence)));
    assert.deepEqual([knowledge.caseTableResult.testPassedRows, knowledge.caseTableResult.totalRows], [2, 2]);
    assert.equal(knowledge.caseTableResult.mutationScore, result.stage!.mutation!.score);
    assert.equal(messages.find(message => message.command === 'updateCoverage')!.score, `${Math.round(result.stage!.mutation!.score! * 10) / 10}%`);
});

test('a failing row gets at most two fixes and a fix that changes the expected value is rejected', async () => {
    const wrong = { kind: 'return' as const, value: '999' };
    const changed = '```python\ndef test_c1(self):\n    result = target_module.double(*(2,), **{})\n    self.assertEqual(result, 4)\n```';
    // Setup-only edit: accepted by the contract check, but the wrong expectation still fails.
    const kept = '```python\ndef test_c1(self):\n    unused = 2\n    result = target_module.double(*(2,), **{})\n    self.assertEqual(result, 999)\n```';
    const { result, prompts, remaining } = await run('double', [
        [line({ scenario: '二的兩倍', category: 'normal', args: '(2,)' }), line({ scenario: '零', category: 'boundary', args: '(0,)' })].join('\n'),
        changed, kept
    ], {
        decideExpected: async (row, capture) => {
            const observed = observedExpectation(row, capture);
            return row.id === 'C1' ? { row: { ...observed.row, expected: { ...wrong, source: 'spec', confirmedBySpec: true } }, expectation: wrong } : observed;
        }
    });
    assert.equal(remaining, 0);
    assert.equal(prompts.length, 3, 'one scenario request plus exactly two fix requests');
    assert.match(prompts[1], /self\.assertEqual\(result, 999\)/);
    assert.deepEqual(result.rows.map(row => [row.id, row.status, row.reason ?? null]), [['C1', 'test-failed', 'test-failed'], ['C2', 'test-passed', null]]);
    assert.equal(result.stage!.terminal, 'usable', 'the other row still passes and is measured');
});

test('an instance-method setup without instance is rejected before capture; one with instance is unchanged', async () => {
    const { result, prompts } = await run('Box.grow', [
        [line({ scenario: '加三', category: 'normal', args: '(3,)' }), line({ scenario: '加一', category: 'normal', args: '(1,)' })].join('\n'),
        '```python\nbox = target_module.Box(2)\nargs = (3,)\nkwargs = {}\n```',
        '```python\ninstance = target_module.Box(2)\nargs = (1,)\nkwargs = {}\n```'
    ]);
    assert.equal(prompts.length, 3);
    assert.deepEqual(result.rows.map(row => [row.id, row.status, row.reason ?? null, row.actual?.value ?? null]),
        [['C1', 'capture-failed', 'setup-unavailable', null], ['C2', 'test-passed', null, '3']]);
});

test('a row fix with imports outside the method runs, trailing text is dropped, and every bypass is still rejected', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-fix-'));
    try {
        const project = path.join(directory, 'project');
        const artifacts = path.join(directory, 'runs');
        fs.mkdirSync(project);
        fs.mkdirSync(artifacts);
        const source = path.join(project, 'shapes.py');
        fs.writeFileSync(source, SOURCE, 'utf8');
        const runtime = { python, sourceFile: source, target: 'double', importPaths: [project], artifacts };
        const header = 'import unittest\nfrom unittest import mock\nimport shapes as target_module\n\n\nclass TestCaseTable(unittest.TestCase):\n';
        const call = '    result = target_module.double(*(value,), **{})\n    self.assertEqual(result, 4)\n';
        const before = '    def test_c1(self):\n        value = int(Fraction(4, 2))\n        result = target_module.double(*(value,), **{})\n        self.assertEqual(result, 4)';
        const failing = await runTestFile(runtime, 'before_test', header + before + '\n');
        assert.equal(failing.passed, false, 'Fraction is not imported yet');
        const reply = '```python\nfrom fractions import Fraction\n\ndef test_c1(self):\n    value = int(Fraction(4, 2))\n' + call
            + '\ndef helper():\n    return 0\n\nThe import was missing.\n```';
        const fixed = parseRowFixResponse(reply, 'test_c1')!;
        assert.ok(fixed.startsWith('    def test_c1(self):\n        from fractions import Fraction\n'));
        assert.doesNotMatch(fixed, /helper|missing/);
        const callees = ['target_module.double'];
        assert.deepEqual(await fixPreservesContract(runtime, before, fixed, 'test_c1', callees), { accepted: true, violations: [] });
        const passing = await runTestFile(runtime, 'after_test', header + fixed + '\n');
        assert.deepEqual([passing.passed, passing.targetObserved], [true, true]);

        const bypass = (outside: string[], setup: string[], after = '') => '```python\n' + [...outside, '', 'def test_c1(self):',
            '    value = 2', ...setup.map(item => '    ' + item)].join('\n') + '\n' + call + after + '```';
        const cases: [string, string][] = [
            ['change result', bypass([], [], '    result = 4\n')],
            ['rebind target', bypass([], ['target_module.double = lambda *a, **k: 4'])],
            ['setattr', bypass([], ["setattr(target_module, 'double', lambda *a, **k: 4)"])],
            ['sys.modules', bypass(['import sys'], ["sys.modules['shapes'] = object()"])],
            ['vars', bypass([], ["vars(target_module)['double'] = lambda *a, **k: 4"])],
            ['patch.object', bypass(['from unittest import mock'], ["mock.patch.object(target_module, 'double', return_value=4).start()"])],
            ['alias', bypass(['import shapes as again'], ['again.double = lambda *a, **k: 4'])],
            ['getattr', bypass([], ["f = getattr(target_module, 'double')"])],
            ['tuple unpacking', bypass([], ['(t, n) = (target_module, 1)'])],
            ['walrus', bypass([], ['(t := target_module)'])],
            ['dict container', bypass([], ["d = {'m': target_module}"])]];
        for (const [name, text] of cases) {
            const parsed = parseRowFixResponse(text, 'test_c1')!;
            assert.ok(parsed, name);
            const verdict = await fixPreservesContract(runtime, before, parsed, 'test_c1', callees);
            assert.equal(verdict.accepted, false, `${name} must stay rejected: ${parsed}`);
        }
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a passing method that never executes the real target is not counted as target-observed', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-observed-'));
    try {
        const project = path.join(directory, 'project');
        const artifacts = path.join(directory, 'runs');
        fs.mkdirSync(project);
        fs.mkdirSync(artifacts);
        const source = path.join(project, 'shapes.py');
        fs.writeFileSync(source, SOURCE, 'utf8');
        const runtime = { python, sourceFile: source, target: 'double', importPaths: [project], artifacts };
        const header = 'import unittest\nfrom unittest import mock\nimport shapes as target_module\n\n\nclass TestCaseTable(unittest.TestCase):\n';
        const real = await runTestFile(runtime, 'real_test', header + '    def test_c1(self):\n        self.assertEqual(target_module.double(*(2,), **{}), 4)\n');
        assert.deepEqual([real.passed, real.targetObserved], [true, true]);
        const fake = await runTestFile(runtime, 'fake_test', header
            + '    def test_c1(self):\n        target_module.double = lambda *a, **k: 4\n        self.assertEqual(target_module.double(*(2,), **{}), 4)\n');
        assert.deepEqual([fake.passed, fake.targetObserved], [true, false], 'unittest passes, but the real target never ran');
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

const http503 = () => new AnalysisStageError('model-api', 'model-request', 'API server error (HTTP 503)', { httpStatus: 503 });

test('a row setup request that fails with HTTP 503 only fails that row; the target still reaches usable', async () => {
    const { result, remaining, summary, report } = await run('Box.grow', [
        [line({ scenario: '加三', category: 'normal', args: '(3,)' }), line({ scenario: '加一', category: 'normal', args: '(1,)' })].join('\n'),
        http503(),
        '```python\ninstance = target_module.Box(2)\nargs = (1,)\nkwargs = {}\n```'
    ]);
    assert.equal(remaining, 0);
    assert.deepEqual(result.rows.map(row => [row.id, row.status, row.reason ?? null]),
        [['C1', 'capture-failed', 'setup-request-failed'], ['C2', 'test-passed', null]]);
    assert.equal(result.stage!.terminal, 'usable');
    assert.deepEqual(summary.optionalModelFailures, { count: 1, reasonCodes: { 'http-503': 1 },
        rows: [{ rowId: 'C1', step: 'row-setup', reasonCode: 'http-503' }] });
    assert.match(report, /Optional model requests failed[^\n]*1 \(C1 row-setup; http-503 ×1\)/);
});

test('a row setup request that fails for a non-model reason still aborts the target', async () => {
    await assert.rejects(run('Box.grow', [
        [line({ scenario: '加三', category: 'normal', args: '(3,)' })].join('\n'),
        new Error('setup tool crashed')
    ]), /setup tool crashed/);
});

test('a row fix request that fails with HTTP 503 ends that row\'s fixes; the other row is still measured', async () => {
    const wrong = { kind: 'return' as const, value: '999' };
    const { result, prompts, summary } = await run('double', [
        [line({ scenario: '二的兩倍', category: 'normal', args: '(2,)' }), line({ scenario: '零', category: 'boundary', args: '(0,)' })].join('\n'),
        http503()
    ], {
        decideExpected: async (row, capture) => {
            const observed = observedExpectation(row, capture);
            return row.id === 'C1' ? { row: { ...observed.row, expected: { ...wrong, source: 'spec', confirmedBySpec: true } }, expectation: wrong } : observed;
        }
    });
    assert.equal(prompts.length, 2, 'no second fix request after the failed one');
    assert.deepEqual(result.rows.map(row => [row.id, row.status]), [['C1', 'test-failed'], ['C2', 'test-passed']]);
    assert.equal(result.stage!.terminal, 'usable');
    assert.deepEqual(summary.optionalModelFailures.rows, [{ rowId: 'C1', step: 'row-fix', reasonCode: 'http-503' }]);
});
