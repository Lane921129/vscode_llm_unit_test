import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { createSpecFirst } from '../pipeline/caseTable/specFirst';
import { collectSpecSources } from '../pipeline/caseTable/specSources';
import { createPatternDecider } from '../pipeline/caseTable/bugPatterns';
import { observedExpectation, CapturedCase } from '../pipeline/caseTable/runRowStage';
import { readCaseTable, writeCaseTable } from '../pipeline/caseTable/caseTableStore';
import { CaseTableFacts } from '../pipeline/caseTable/caseTableFacts';
import { runCaseTablePipeline } from '../pipeline/caseTable/runCaseTablePipeline';
import { sampleSpecReferences } from '../pipeline/caseTable/specReferenceSamples';
import { ExecutionContext, runInExecution } from '../pipeline/executionContext';
import { TargetBudget, runWithTargetBudget } from '../pipeline/targetBudget';
import { AnalysisStageError } from '../utils/executionFailureCategory';
import { getSpecReferencePrompt } from '../roles/specReference';
import { runSpawn } from '../utils/processRunner';
import { resolvePythonExecutable } from '../utils/pythonTestEnvironment';

const facts: CaseTableFacts = { version: 'case-table-facts-v1', target: 'f', className: null, methodKind: 'module', isAsync: false,
    signature: 'f(x)', parameters: [{ name: 'x', kind: 'positional_or_keyword', default: null, annotation: null }],
    returns: null, docstring: 'Return the numeric input unchanged.', comments: [], commentsTruncated: false,
    dependencies: [], branches: [], raises: [], source: 'BODY_MUST_NOT_REACH_REFERENCE' };
const spec = collectSpecSources(facts, []);
const reply = JSON.stringify({ code: 'def reference(x):\n    return x', rules: [{ id: 'R1', text: 'same numeric input', quote: facts.docstring }] });
const captured = (): CapturedCase => ({ row: { id: 'C1', origin: 'analyst', category: 'normal', scenario: 'numeric input',
    call: { args: '(4,)', kwargs: '{}' }, mocks: [], status: 'captured' },
capture: { id: 'C1', status: 'captured', actual: { kind: 'return', value: "'4'" } } });

test('fewer than two valid samples returns the entire function to the legacy decider without execution', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-fallback-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const root = path.resolve(__dirname, '../..'), python = resolvePythonExecutable(undefined, root);
    let calls = 0, executions = 0, fallback = 0;
    const runTool = async (script: string, args: string[], input?: string) => {
        if (script.endsWith('spec_reference_runner.py') && input && !['contract', 'validate'].includes(JSON.parse(input).operation)) { executions++; }
        return runSpawn(python, [script, ...args], { input, timeout: 10000 });
    };
    const reference = createSpecFirst({ facts, spec, directory, samples: 3, runTool, ask: async () => ++calls === 1 ? reply : '{}' });
    await reference.prepare();
    assert.equal(calls, 3); assert.equal(reference.report.validSamples, 1); assert.equal(reference.report.applied, false);
    assert.equal(reference.report.skippedReason, 'insufficient-valid-samples');
    const decide = createPatternDecider({ file: 'unused', target: 'f', source: '', directory, spec, importPaths: [], dependencies: [],
        patterns: false, specFirst: reference, runTool, ask: async () => { assert.fail('No pairwise without a valid reference or patterns.'); },
        decideExpected: async (row, capture) => { fallback++; return observedExpectation(row, capture); } });
    const result = await decide([captured()]);
    assert.equal(result.get('C1')?.row.oracleStatus, 'observed-unconfirmed');
    assert.equal(fallback, 1); assert.equal(executions, 0);
    const unsupported = path.join(directory, 'unsupported'); fs.mkdirSync(unsupported);
    const reserved = createSpecFirst({ facts: { ...facts, parameters: [{ name: 'os', kind: 'positional_or_keyword', annotation: null, default: null }] },
        spec, directory: unsupported, samples: 3, runTool, ask: async () => { assert.fail('An unprojectable contract cannot be sent to a model.'); } });
    await reserved.prepare();
    assert.equal(reserved.report.skippedReason, 'unsupported-parameter-contract');
    assert.equal(reserved.report.applied, false);
});

test('representation agreement is recorded, metadata round-trips strictly, and malformed reports fail closed', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-controller-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const root = path.resolve(__dirname, '../..'), python = resolvePythonExecutable(undefined, root);
    const runTool = (script: string, args: string[], input?: string) => runSpawn(python, [script, ...args], { input, timeout: 10000 });
    const reference = createSpecFirst({ facts, spec, directory, samples: 2, runTool, ask: async () => reply });
    await reference.prepare();
    const item = captured(), assessment = (await reference.assess([item])).get('C1')!;
    assert.equal(assessment.status, 'spec-matched'); assert.equal(assessment.representationOnly, true);
    const decision = reference.matched(item, assessment);
    assert.equal(decision.expectation?.value, "'4'"); assert.equal(decision.row.oracleSource, 'spec-first');
    writeCaseTable(directory, { version: 'case-table-v1', target: 'f', rows: [decision.row] });
    assert.deepEqual(readCaseTable(directory).rows[0].specFirst, decision.row.specFirst);
    const file = path.join(directory, 'case_table.json'), json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.rows[0].specFirst.results[0].sample = 6; fs.writeFileSync(file, JSON.stringify(json));
    assert.throws(() => readCaseTable(directory), /invalid sample/);
    const brokenDirectory = path.join(directory, 'broken'); fs.mkdirSync(brokenDirectory);
    const broken = createSpecFirst({ facts, spec, directory: brokenDirectory, samples: 2, ask: async () => reply,
        runTool: async (script, args, input) => input && JSON.parse(input).samples
            ? { code: 0, stdout: JSON.stringify({ version: 'spec-reference-v1', rows: [] }), stderr: '' } : runTool(script, args, input) });
    await broken.prepare();
    await assert.rejects(broken.assess([item]), error => error instanceof AnalysisStageError && error.category === 'tool');
});

test('sample cancellation and the original target deadline stop before another request', async () => {
    const input = { functionName: 'f', signature: 'reference(x)', defaults: [{ name: 'x', value: null }], specification: spec };
    const context = new ExecutionContext(null);
    let calls = 0;
    await assert.rejects(runInExecution(context, () => sampleSpecReferences(input, spec, 3,
        async () => { calls++; return reply; }, async () => { context.cancel(); return { valid: true }; })), /中止/);
    assert.equal(calls, 1);
    let now = 0;
    const budget = new TargetBudget({ timeoutMs: 900000, now: () => now }), deadline = budget.deadlineAt;
    await assert.rejects(runWithTargetBudget(budget, async () => {
        now = 900000;
        await sampleSpecReferences(input, spec, 3, async () => { assert.fail('Expired targets cannot ask.'); }, async () => ({ valid: true }));
    }), error => error instanceof AnalysisStageError && error.stage === 'target-budget');
    assert.equal(budget.deadlineAt, deadline);
    const secret = 'fixture-private-credential-value';
    const prompt = getSpecReferencePrompt({ ...input, specification: { ...spec, comments: ['Contact person@example.test; ' + secret] } }, [secret]);
    assert.ok(!prompt.user.includes(secret)); assert.ok(!prompt.user.includes('person@example.test'));
});

for (const [name, source, target, reason] of [
    ['off', 'def f(x):\n    """Return numeric input unchanged."""\n    return x\n', 'f', undefined],
    ['no-spec', 'def f(x):\n    return x\n', 'f', 'no-spec'],
    ['dependency', 'def load(x):\n    return x\ndef f(x):\n    """Return numeric input unchanged."""\n    return load(x)\n', 'f', 'has-dependencies'],
    ['instance', 'class Item:\n    def f(self,x):\n        """Return numeric input unchanged."""\n        return x\n', 'Item.f', 'instance-method'],
    ['async', 'async def f(x):\n    """Return numeric input unchanged."""\n    return x\n', 'f', 'async']
] as const) {
    test(`spec-first ${name}: no reference request or reference execution`, async t => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-skip-'));
        t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
        const filePath = path.join(directory, 'sample.py'); fs.writeFileSync(filePath, source);
        const root = path.resolve(__dirname, '../..'), python = resolvePythonExecutable(undefined, root);
        let requests = 0;
        const result = await runCaseTablePipeline({ filePath, funcName: target, projectRoot: directory,
            outputPath: path.join(directory, 'out'), sessionDate: 'skip', pythonExecutable: python,
            specOracle: 'off', specFirst: name === 'off' ? 'off' : 'auto', runRows: false, bugPatterns: 'off',
            staticChecks: 'off', edgeVariants: 'off', caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off',
            log: () => undefined, requestModel: async (_system, _user, request) => {
                assert.notEqual(request?.role, 'spec-reference'); requests++;
                return '{"scenario":"numeric input","category":"normal","args":"(4,)","kwargs":"{}","mocks":"","requirement":""}';
            }, runPythonTool: async (script, args, input) => {
                assert.ok(!script.endsWith('spec_reference_runner.py'));
                return runSpawn(python, [script, ...args], { input, timeout: 10000 });
            } });
        assert.equal(requests, 1);
        const reportFile = path.join(result.directory, 'spec_first.json');
        if (name === 'off') { assert.equal(fs.existsSync(reportFile), false); assert.equal('spec-first' in result.modelRequestsByStep, false); }
        else { assert.equal(JSON.parse(fs.readFileSync(reportFile, 'utf8')).skippedReason, reason); assert.equal(result.modelRequestsByStep['spec-first'], 0); }
    });
}

test('PR #29b: ConDefects-style stdio wrapper applies spec-first while real dependency still skips', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-condef-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'stdio_wrapper.py');
    fs.writeFileSync(filePath, [
        'import contextlib',
        'import io',
        'import sys',
        '',
        'def solve(input_text: str) -> str:',
        '    """Read one integer N from stdin and print N * 2 followed by a newline."""',
        '    old_stdin = sys.stdin',
        '    sys.stdin = io.StringIO(input_text)',
        '    buf = io.StringIO()',
        '    try:',
        '        with contextlib.redirect_stdout(buf):',
        '            n = int(input().strip())',
        '            print(n * 2)',
        '    finally:',
        '        sys.stdin = old_stdin',
        '    return buf.getvalue()',
        ''
    ].join('\n'), 'utf8');
    const root = path.resolve(__dirname, '../..'), python = resolvePythonExecutable(undefined, root);
    const refReply = JSON.stringify({
        rules: [{ id: 'R1', text: 'Read one integer N from stdin and print N * 2 followed by a newline.' }],
        code: 'def reference(input_text):\n    return str(int(input_text.strip()) * 2) + "\\n"\n'
    });
    const result = await runCaseTablePipeline({
        filePath, funcName: 'solve', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'condef', pythonExecutable: python,
        specOracle: 'auto', specFirst: 'auto', specFirstSamples: 2,
        bugPatterns: 'off', staticChecks: 'off', edgeVariants: 'off', extendedVariants: 'off',
        callChecks: 'off', caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off', confirmationQueue: 'off',
        log: () => undefined,
        requestModel: async (_system, _user, request) => {
            if (request?.role === 'spec-reference') { return refReply; }
            return '{"scenario":"positive integer","category":"normal","args":"(\'5\\\\n\',)","kwargs":"{}","mocks":"","requirement":""}';
        }
    });
    const sfReport = JSON.parse(fs.readFileSync(path.join(result.directory, 'spec_first.json'), 'utf8'));
    assert.equal(sfReport.applied, true);
    assert.equal(sfReport.skippedReason, null);
    assert.equal(sfReport.validSamples, 2);
    assert.equal(sfReport.rules[0].quoteFromText, true);
    assert.equal(sfReport.matched, 1);
});

test('PR #34: recursive self-call applies spec-first while real external dependency still skips', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-recursive-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, 'recursive_gcd.py');
    fs.writeFileSync(filePath, [
        'def gcd(a: int, b: int) -> int:',
        '    """Return the greatest common divisor of non-negative integers a and b."""',
        '    if b == 0:',
        '        return a',
        '    return gcd(b, a % b)',
        ''
    ].join('\n'), 'utf8');
    const root = path.resolve(__dirname, '../..'), python = resolvePythonExecutable(undefined, root);
    const refReply = JSON.stringify({
        rules: [{ id: 'R1', text: 'Return the greatest common divisor of non-negative integers a and b.', quote: 'Return the greatest common divisor of non-negative integers a and b.' }],
        code: 'def reference(a, b):\n    while b != 0:\n        a, b = b, a % b\n    return a\n'
    });
    const result = await runCaseTablePipeline({
        filePath, funcName: 'gcd', projectRoot: directory,
        outputPath: path.join(directory, 'out'), sessionDate: 'rec', pythonExecutable: python,
        oracleMode: 'teacher', specOracle: 'auto', specFirstSamples: 2,
        staticChecks: 'off', edgeVariants: 'off', extendedVariants: 'off',
        callChecks: 'off', caseTableReview: 'off', qualityAnalyst: 'off', specDrafts: 'off', confirmationQueue: 'off',
        log: () => undefined,
        requestModel: async (_system, _user, request) => {
            if (request?.role === 'spec-reference') { return refReply; }
            return '{"scenario":"two positive integers","category":"normal","args":"(12, 8)","kwargs":"{}","mocks":"","requirement":""}';
        }
    });
    const sfReport = JSON.parse(fs.readFileSync(path.join(result.directory, 'spec_first.json'), 'utf8'));
    assert.equal(sfReport.applied, true);
    assert.equal(sfReport.skippedReason, null);
    assert.equal(sfReport.matched, 1);
    assert.equal(result.rows[0].expectedSource, 'spec-reference');
});
