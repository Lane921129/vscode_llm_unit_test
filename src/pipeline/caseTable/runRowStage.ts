/**
 * v2 row stage (PR #7): setup -> capture -> host-written method -> per-method run
 * -> single-row fix -> merged file -> mutation -> terminal tier.
 *
 * Expected values are observed in PR #7 (oracleStatus observed-unconfirmed);
 * PR #8 inserts spec prediction before the method is written. Terminal tiers
 * return usable / failed here; the pipeline promotes usable only after the
 * approved v2 coverage, mutation and completed case-table review gates pass.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseRow, needsSetup, nextCaseRowIndex, transitionCaseRow } from './caseTable';
import { CaseTableFacts } from './caseTableFacts';
import { TestFocus } from '../testFocus';
import { buildCaseTableTestFile, buildRowTestMethod, RowExpectation, RowTestContext, rowTestMethodName } from './rowToTest';
import { captureRow, captureSurvivorRow, CaptureReport, CoverageMeasurement, fixPreservesContract, isRowRunnerTimeout, measureCoverage, measureMutation, MutationMeasurement, RowRuntime, runTestFile, validateRowSetup, ArgumentMutationRecord, MockCallRecord, RepeatCallRecord } from './rowExecution';
import { CallChecksSetting } from './caseVariants';
import { findUserDecision, UserDecisionEntry } from './userDecisions';
import { getRowSetupPrompt, parseRowSetupResponse, RowSetupPromptInput } from '../../roles/unittestWriter';
import { getRowFixPrompt, parseRowFixResponse, ROW_FIX_MAX_ATTEMPTS } from '../../roles/bugFixer';
import { getSurvivorRowCorrectionPrompt, getSurvivorRowPrompt, parseSurvivorReply } from '../../roles/qualityAnalyst';
import { currentStopPolicy } from '../stopPolicy';
import { SurvivorRowEvidence } from './designFindings';
import { OptionalModelFailureRecord, optionalModelRequestFailure } from './optionalModelFailure';
import type { CaseTableQualityAssessment } from './caseTableQuality';

export type RowStageTerminal = 'usable' | 'quality-passed' | 'failed';
import { rowTestModule, candidateTestModule, mergedTestModule } from './artifactNames';
export { CASE_TABLE_TEST_FILE } from './artifactNames';

/** Same args/kwargs (or setup description) and mocks: such a survivor candidate tests nothing new. */
function sameCaseInput(a: CaseRow, b: CaseRow): boolean {
    const key = (row: CaseRow) => JSON.stringify([needsSetup(row.call) ? ['setup', row.call.needsSetup] : [row.call.args, row.call.kwargs], row.mocks]);
    return key(a) === key(b);
}

/** Setup prompt input for a needs-setup or instance-method row (both the scenario rows and survivor rows). */
function rowSetupPromptInput(row: CaseRow, facts: CaseTableFacts, targetName: string): RowSetupPromptInput {
    const instance = facts.methodKind === 'instance';
    const owner = `the ${facts.className ?? 'class'} object whose method is tested`;
    const description = needsSetup(row.call)
        ? (instance ? `${row.call.needsSetup}; also build instance (${owner})` : row.call.needsSetup)
        : `an instance of ${facts.className ?? 'the class'} for this scenario; use args = ${row.call.args} and kwargs = ${row.call.kwargs}`;
    return { signature: facts.signature, className: facts.className, methodKind: facts.methodKind, targetName, source: facts.source,
        scenario: row.scenario, setupDescription: description, classContext: facts.classContext ?? null, needsSetup: needsSetup(row.call),
        mockedDependencies: [...new Set(row.mocks.map(mock => mock.dependency))] };
}

/** One optional per-row request: a model failure is recorded and yields undefined so only this row or round is affected;
 * cancellation, the target budget and non-model failures still propagate. */
async function askOptional(options: RowStageOptions, step: OptionalModelFailureRecord['step'], rowId: string,
    system: string, user: string, role: 'writer-row-setup' | 'bug-fixer-row'): Promise<string | undefined> {
    try { return await options.ask(system, user, { role }); } catch (error) {
        const reasonCode = optionalModelRequestFailure(error);
        if (!reasonCode) { throw error; }
        options.onOptionalModelFailure?.({ rowId, step, reasonCode });
        options.log(`[v2] ${rowId}: ${step} request failed (${reasonCode}); only this row is affected.`);
        return undefined;
    }
}

export interface RowCallCheckRecord {
    rowId: string;
    repeatCall?: RepeatCallRecord;
    argumentMutation?: ArgumentMutationRecord[];
    mockCalls?: MockCallRecord[];
}

const IN_PLACE_KEYWORDS = ['modif', 'in place', 'in-place', 'mutat', 'sort', 'append', 'update'];

export interface CapturedCase { row: CaseRow; capture: CaptureReport; setup?: string }
export interface RowDecision { row: CaseRow; expectation: RowExpectation | null }
export interface MutantAlternative {
    rowId: string;
    mutantId: string;
    outcome: NonNullable<CaptureReport['actual']>;
    line: number;
    before: string;
    after: string;
}

export function survivorPairwiseAlternative(rowId: string, outcome: MutantAlternative['outcome'], survivor: {
    id: string; line: number; from: string; to: string; codeChange?: { before: string; after: string };
}, facts: Pick<CaseTableFacts, 'source' | 'startLine'>): MutantAlternative {
    return { rowId, mutantId: survivor.id, outcome, line: survivor.line,
        before: survivor.codeChange?.before ?? facts.source.split(/\r?\n/)[survivor.line - (facts.startLine ?? 1)] ?? survivor.from,
        after: survivor.codeChange?.after ?? `${survivor.from} -> ${survivor.to}` };
}

export interface RowStageOptions {
    runtime: RowRuntime;
    facts: CaseTableFacts;
    rows: CaseRow[];
    ask: (system: string, user: string, options: { role: 'writer-row-setup' | 'bug-fixer-row' | 'analyst-spec' | 'analyst-spec-correction' | 'quality-analyst'
        | 'quality-analyst-correction';
        temperature?: number }) => Promise<string>;
    mutation: { engine: unknown; workers: unknown; stageSeconds: number };
    log: (text: string) => void;
    /** PR #10: whether to run Quality Analyst survivor loop (default true). */
    qualityAnalyst?: boolean;
    /** PR #13b: test focus (e.g. mutation increases survivor attempts from 3 to 6). */
    testFocus?: TestFocus;
    /** PR #24: call-behavior checks (repeatCall, argumentMutation, mockCalls). */
    callChecks?: CallChecksSetting;
    /** Combined requirement text for in-place mutation keyword allowance check. */
    requirementsText?: string;
    /** Preserved passing row methods when running supplementary rows. */
    initialPassing?: ReadonlyMap<string, string>;
    initialSurvivorRows?: SurvivorRowEvidence[];
    initialSetups?: ReadonlyMap<string, string>;
    initialCallChecks?: RowCallCheckRecord[];
    /** PR #13b: file suffix for followup/supplementary rounds (e.g. '_followup'). */
    fileSuffix?: string;
    /** Optional per-row/round model requests that failed for a model reason (the row or round continues without them). */
    onOptionalModelFailure?: (record: OptionalModelFailureRecord) => void;
    /** Same case_row_validator check as the scenario rows; survivor candidates that fail it are never captured. */
    validateRows?: (rows: CaseRow[]) => Promise<CaseRow[]>;
    /** PR #8 hook: decide the expected value after capture; default keeps the observed outcome. */
    decideExpected?: (row: CaseRow, capture: CaptureReport) => Promise<{ row: CaseRow; expectation: RowExpectation | null }>;
    /** Optional source-alternative stage: capture the whole batch before choosing expectations. */
    decideCapturedRows?: (cases: CapturedCase[], mutants?: readonly MutantAlternative[]) => Promise<Map<string, RowDecision>>;
    /** Retain captures for the final scan after every row stage, including coverage followups. */
    onCapturedRows?: (cases: CapturedCase[]) => void;
    postprocessDecision?: (decision: RowDecision, captured: CapturedCase) => Promise<RowDecision>;
    /** PR #26: persistent user decisions loaded from .llm-unit-test/decisions.json. */
    userDecisions?: readonly UserDecisionEntry[];
    projectRootForDecisions?: string;
}

export interface RowStageResult {
    qualityAssessment?: CaseTableQualityAssessment;
    survivorRows?: SurvivorRowEvidence[];
    rows: CaseRow[];
    terminal: RowStageTerminal;
    reasonCode: string;
    testFile?: string;
    mutation?: MutationMeasurement;
    /** Line/branch coverage of the merged formal test file; never decides the tier. */
    coverage?: CoverageMeasurement;
    passingMethods: number;
    /** Model-written setup per row id (needed again for test_spec_mismatch.py). */
    setups: Map<string, string>;
    passing?: Map<string, string>;
    callChecks?: RowCallCheckRecord[];
}

export function rowTestContext(runtime: RowRuntime, facts: CaseTableFacts): RowTestContext {
    return { moduleName: path.basename(runtime.sourceFile, '.py'), target: runtime.target,
        methodKind: facts.methodKind, isAsync: facts.isAsync, dependencies: facts.dependencies };
}

export function observedExpectation(row: CaseRow, capture: CaptureReport): { row: CaseRow; expectation: RowExpectation } {
    const actual = capture.actual!;
    return {
        row: { ...row, actual, expected: { ...actual, source: 'observed', confirmedBySpec: false }, oracleStatus: 'observed-unconfirmed' },
        expectation: { ...actual, exceptionReference: capture.exception?.reference ?? null }
    };
}

export async function runRowStage(options: RowStageOptions): Promise<RowStageResult> {
    const { runtime, facts } = options;
    fs.mkdirSync(runtime.artifacts, { recursive: true });
    const context = rowTestContext(runtime, facts);
    const suffix = options.fileSuffix ?? '';
    const callees = [facts.methodKind === 'instance' ? `instance.${runtime.target.split('.').pop()}` : `target_module.${runtime.target}`];
    const rows = [...options.rows];
    const passing = new Map<string, string>(options.initialPassing);
    const setups = new Map<string, string>(options.initialSetups);
    const survivorRows: SurvivorRowEvidence[] = [...(options.initialSurvivorRows ?? [])];
    const callChecksEnabled = options.callChecks === 'auto';
    const callCheckRecords: RowCallCheckRecord[] = [...(options.initialCallChecks ?? [])];
    const specTextLower = `${facts.docstring ?? ''}\n${options.requirementsText ?? ''}`.toLowerCase();
    const allowsInPlaceMutation = IN_PLACE_KEYWORDS.some(keyword => specTextLower.includes(keyword));
    async function captureOne(index: number): Promise<CapturedCase | undefined> {
        const row = rows[index];
        let setup: string | undefined;
        if (needsSetup(row.call) || facts.methodKind === 'instance') {
            const prompt = getRowSetupPrompt(rowSetupPromptInput(row, facts, runtime.target));
            const setupReply = await askOptional(options, 'row-setup', row.id, prompt.system, prompt.user, 'writer-row-setup');
            if (setupReply === undefined) { rows[index] = transitionCaseRow(row, 'capture-failed', 'setup-request-failed'); return; }
            setup = parseRowSetupResponse(setupReply, { requireInstance: facts.methodKind === 'instance' }) ?? undefined;
            if (!setup) { rows[index] = transitionCaseRow(row, 'capture-failed', 'setup-unavailable'); return; }
            if (!await validateRowSetup(runtime, setup, row.id)) {
                rows[index] = transitionCaseRow(row, 'capture-failed', 'setup-forbidden-mutation');
                return;
            }
            setups.set(row.id, setup);
        }
        const capture = await captureRow(runtime, needsSetup(row.call)
            ? { id: row.id, setup, mocks: row.mocks }
            : { id: row.id, args: row.call.args, kwargs: row.call.kwargs, ...(setup ? { setup } : {}), mocks: row.mocks },
            facts.dependencies, { callChecks: callChecksEnabled });
        if (capture.status !== 'captured' || !capture.actual) {
            rows[index] = {
                ...transitionCaseRow(row, 'capture-failed', capture.reason || 'capture-failed'),
                ...(capture.timeoutMs !== undefined ? { timeoutMs: capture.timeoutMs } : {}),
                ...(capture.elapsedMs !== undefined ? { elapsedMs: capture.elapsedMs } : {})
            };
            if (capture.reason === 'capture-timeout') {
                options.log(`[v2] ${row.id}: capture timed out after ${capture.elapsedMs ?? capture.timeoutMs ?? 0}ms; isolating row and continuing.`);
            }
            return;
        }
        return { row: { ...transitionCaseRow(row, 'captured'), ...(capture.materialized ? { materialized: capture.materialized } : {}) },
            capture, ...(setup ? { setup } : {}) };
    }
    const userDecisions = options.userDecisions ?? [];
    const decisionsRoot = options.projectRootForDecisions ?? path.dirname(runtime.sourceFile);
    function applyUserDecision(row: CaseRow, capture: CaptureReport): RowDecision | undefined {
        if (!userDecisions.length) { return undefined; }
        const found = findUserDecision(userDecisions, runtime.sourceFile, decisionsRoot, runtime.target, row.call);
        if (!found) { return undefined; }
        const actual = capture.actual!;
        if (found.verdict === 'program-right' || found.verdict === 'expected-behavior') {
            return {
                row: { ...row, actual, expected: { ...actual, source: 'observed', confirmedBySpec: true }, oracleStatus: 'spec-matched', oracleSource: 'user' },
                expectation: { ...actual, exceptionReference: capture.exception?.reference ?? null }
            };
        }
        return {
            row: { ...row, actual, expected: { ...actual, source: 'spec', confirmedBySpec: true }, oracleStatus: 'spec-mismatch', oracleSource: 'user' },
            expectation: null
        };
    }

    const capturedRows = new Map<string, CapturedCase>();
    const preDecidedByUser = new Map<string, RowDecision>();
    if (options.decideCapturedRows) {
        for (let index = 0; index < rows.length; index++) {
            if (rows[index].status !== 'proposed') { continue; }
            const captured = await captureOne(index);
            if (captured) {
                capturedRows.set(captured.row.id, captured);
                const userDec = applyUserDecision(captured.row, captured.capture);
                if (userDec) { preDecidedByUser.set(captured.row.id, userDec); }
            }
        }
    }
    const casesForBatchOracle = [...capturedRows.values()].filter(c => !preDecidedByUser.has(c.row.id));
    const batchDecisions = options.decideCapturedRows && casesForBatchOracle.length > 0
        ? await options.decideCapturedRows(casesForBatchOracle) : undefined;
    for (let index = 0; index < rows.length; index++) {
        if (rows[index].status !== 'proposed') { continue; }
        const captured = capturedRows.get(rows[index].id) ?? await captureOne(index);
        if (!captured) { continue; }
        capturedRows.set(captured.row.id, captured);
        const { capture, setup } = captured;
        let row = captured.row;
        const userDecided = preDecidedByUser.get(row.id) ?? applyUserDecision(row, capture);
        let decided = userDecided
            ?? batchDecisions?.get(row.id)
            ?? (options.decideExpected ? await options.decideExpected(row, capture) : observedExpectation(row, capture));
        if (options.postprocessDecision) { decided = await options.postprocessDecision(decided, { ...captured, row: decided.row }); }
        row = decided.row;
        let expectation = decided.expectation;
        if (callChecksEnabled) {
            callCheckRecords.push({
                rowId: row.id,
                ...(capture.repeatCall ? { repeatCall: capture.repeatCall } : {}),
                ...(capture.argumentMutation?.length ? { argumentMutation: capture.argumentMutation } : {}),
                ...(capture.mockCalls?.length ? { mockCalls: capture.mockCalls } : {})
            });
            if (capture.repeatCall) {
                if (row.oracleStatus !== 'spec-mismatch') {
                    row = { ...row, oracleStatus: 'needs-review', oracleSource: 'repeat-call' };
                    expectation = null;
                }
            } else if (capture.argumentMutation?.length && !allowsInPlaceMutation) {
                if (row.oracleStatus !== 'spec-mismatch') {
                    row = { ...row, oracleStatus: 'needs-review', oracleSource: 'argument-mutation' };
                    expectation = null;
                }
            }
            if (expectation && capture.mockCalls?.length) {
                expectation = { ...expectation, mockCalls: capture.mockCalls };
            }
        }
        if (!expectation) { rows[index] = row; continue; }
        let method = buildRowTestMethod(row, context, expectation, setup);
        row = { ...transitionCaseRow(row, 'test-generated'), testMethod: rowTestMethodName(row) };
        let attempt = 0;
        let run = await runTestFile(runtime, rowTestModule(row.id, 0, suffix), buildCaseTableTestFile(context, [method]), false, row.id);
        while (!(run.passed && run.targetObserved) && attempt < ROW_FIX_MAX_ATTEMPTS) {
            attempt += 1;
            const prompt = getRowFixPrompt({ signature: facts.signature, scenario: row.scenario, methodName: row.testMethod!,
                method, error: run.error || 'The test did not call the function under test.' });
            const fixReply = await askOptional(options, 'row-fix', row.id, prompt.system, prompt.user, 'bug-fixer-row');
            if (fixReply === undefined) { break; }
            const fixed = parseRowFixResponse(fixReply, row.testMethod!);
            const verdict = fixed ? await fixPreservesContract(runtime, method, fixed, row.testMethod!, callees)
                : { accepted: false, violations: ['method-missing'] };
            if (!verdict.accepted) {
                options.log(`[v2] ${row.id}: fix ${attempt} rejected (${verdict.violations.join(', ')}).`);
                continue;
            }
            method = fixed!;
            run = await runTestFile(runtime, rowTestModule(row.id, attempt, suffix), buildCaseTableTestFile(context, [method]), false, row.id);
        }
        if (run.passed && run.targetObserved) {
            passing.set(row.id, method);
            rows[index] = transitionCaseRow(row, 'test-passed');
        } else {
            rows[index] = transitionCaseRow(row, 'test-failed', run.passed ? 'target-not-called' : 'test-failed');
        }
    }
    if (!passing.size) { return { rows, terminal: 'failed', reasonCode: 'no-passing-row-tests', passingMethods: 0, setups, ...(callChecksEnabled ? { callChecks: callCheckRecords } : {}) }; }
    let merged = buildCaseTableTestFile(context, rows.filter(row => passing.has(row.id)).map(row => passing.get(row.id)!));
    const mergedModuleName = mergedTestModule(suffix);
    let mergedRun: Awaited<ReturnType<typeof runTestFile>>;
    try {
        mergedRun = await runTestFile(runtime, mergedModuleName, merged);
    } catch (error) {
        if (!isRowRunnerTimeout(error)) { throw error; }
        options.log(`[v2] Merged test file timed out; falling back to per-row isolation.`);
        for (let idx = 0; idx < rows.length; idx++) {
            const r = rows[idx];
            const methodCode = passing.get(r.id);
            if (!methodCode) { continue; }
            const isoStarted = Date.now();
            try {
                const isoRun = await runTestFile(runtime, rowTestModule(r.id, 99, `${suffix}_iso`), buildCaseTableTestFile(context, [methodCode]), false, r.id);
                if (!(isoRun.passed && isoRun.targetObserved)) {
                    passing.delete(r.id);
                    const { testMethod: _m, ...rest } = r;
                    rows[idx] = { ...rest, status: 'test-failed', reason: isoRun.passed ? 'target-not-called' : 'test-failed' };
                }
            } catch (rowError) {
                if (!isRowRunnerTimeout(rowError)) { throw rowError; }
                passing.delete(r.id);
                const { testMethod: _m, ...rest } = r;
                rows[idx] = {
                    ...rest,
                    status: 'capture-failed',
                    reason: 'capture-timeout',
                    timeoutMs: rowError.diagnostic.timeoutMs ?? runtime.captureTimeoutMs ?? 30000,
                    elapsedMs: Math.max(0, Date.now() - isoStarted)
                };
                options.log(`[v2] ${r.id}: timed out during merged-run isolation; excluded from formal tests.`);
            }
        }
        if (!passing.size) {
            return { rows, terminal: 'failed', reasonCode: 'no-passing-row-tests', passingMethods: 0, setups, ...(callChecksEnabled ? { callChecks: callCheckRecords } : {}) };
        }
        merged = buildCaseTableTestFile(context, rows.filter(row => passing.has(row.id)).map(row => passing.get(row.id)!));
        mergedRun = await runTestFile(runtime, mergedTestModule(`${suffix}_retry`), merged);
    }
    if (!(mergedRun.passed && mergedRun.targetObserved)) {
        return { rows, terminal: 'failed', reasonCode: 'merged-test-failed', testFile: mergedRun.testFile, passingMethods: passing.size, setups, ...(callChecksEnabled ? { callChecks: callCheckRecords } : {}) };
    }
    const coverage = await measureCoverage(runtime, merged);
    const mutation = await measureMutation(runtime, mergedRun.testFile, { ...options.mutation, className: facts.className ?? '' });
    options.log(`[v2] ${passing.size} passing row tests; line coverage ${coverage.available ? `${coverage.linePercent}%` : `unavailable (${coverage.reasonCode})`}; `
        + `mutation score ${mutation.score ?? (mutation.scoring ? 'not applicable (no scorable mutants)' : 'unavailable')}.`);
    // mutation-score-v2: only an unmeasured run fails; a measured run with no scorable mutants is "not applicable".
    if (!mutation.scoring) {
        return { rows, terminal: 'failed', reasonCode: 'mutation-unmeasured', testFile: mergedRun.testFile, mutation, coverage, passingMethods: passing.size, setups, ...(callChecksEnabled ? { callChecks: callCheckRecords } : {}) };
    }

    let currentMutation = mutation;
    let currentMerged = merged;
    let currentMergedRun = mergedRun;
    let currentCoverage = coverage;

    const survivors = currentMutation.run?.mutants.filter(m => m.status === 'SURVIVED') ?? [];
    if (options.qualityAnalyst !== false && survivors.length > 0) {
        const stopPolicy = currentStopPolicy();
        const qualityNoImprovementLimit = stopPolicy?.settings.qualityNoImprovementLimit ?? 3;
        const maxAttempts = options.testFocus === 'mutation' ? 6 : 3;
        let attempts = 0;
        let noImprovementCount = 0;
        const attemptedIds = new Set<string>();

        while (attempts < maxAttempts && noImprovementCount < qualityNoImprovementLimit) {
            const remainingSurvivors = (currentMutation.run?.mutants.filter(m => m.status === 'SURVIVED') ?? [])
                .filter(m => !attemptedIds.has(m.id));
            if (!remainingSurvivors.length) { break; }
            const survivor = remainingSurvivors[0];
            attemptedIds.add(survivor.id);
            attempts += 1;

            options.log(`[v2] Quality Analyst targeting surviving mutant at line ${survivor.line} (${survivor.from} -> ${survivor.to}, attempt ${attempts}/${maxAttempts}).`);
            const promptOptions = {
                signature: facts.signature,
                className: facts.className ?? undefined,
                methodKind: facts.methodKind,
                isAsync: facts.isAsync,
                source: facts.source,
                startLine: facts.startLine,
                dependencies: facts.dependencies,
                survivor: {
                    line: survivor.line,
                    original: survivor.codeChange?.before ?? `${survivor.from} (line ${survivor.line})`,
                    mutated: survivor.codeChange?.after ?? `${survivor.to} (line ${survivor.line})`
                },
                testedInputs: rows.filter(existing => passing.has(existing.id)).map(existing => ({ call: existing.call, mocks: existing.mocks }))
            };
            const prompt = getSurvivorRowPrompt(promptOptions);
            let parsedReply: ReturnType<typeof parseSurvivorReply>;
            try {
                parsedReply = parseSurvivorReply(await options.ask(prompt.system, prompt.user, { role: 'quality-analyst' }),
                    { firstIndex: nextCaseRowIndex(rows) });
                if (!parsedReply.row && parsedReply.rejection) {
                    const { line: badLine, reason, field } = parsedReply.rejection;
                    const correction = getSurvivorRowCorrectionPrompt(badLine, reason, field, promptOptions);
                    parsedReply = parseSurvivorReply(await options.ask(correction.system, correction.user, { role: 'quality-analyst-correction' }),
                        { firstIndex: nextCaseRowIndex(rows) });
                }
            } catch (askError) {
                const reasonCode = optionalModelRequestFailure(askError);
                if (!reasonCode) { throw askError; }
                options.onOptionalModelFailure?.({ rowId: `mutant:${survivor.id}`, step: 'quality-analyst', reasonCode });
                options.log(`[v2] Quality Analyst request failed (${reasonCode}); this round counts as no improvement.`);
                noImprovementCount += 1;
                continue;
            }
            if (!parsedReply.row) {
                options.log(`[v2] Quality Analyst response could not be parsed as a case row.`);
                noImprovementCount += 1;
                continue;
            }
            let row = parsedReply.row;
            if (rows.some(existing => sameCaseInput(existing, row))) {
                options.log(`[v2] Quality Analyst row repeats an existing input; rejected without capture.`);
                noImprovementCount += 1;
                continue;
            }
            if (options.validateRows) {
                row = (await options.validateRows([row]))[0] ?? { ...row, status: 'invalid', reason: 'validation-missing' };
                if (row.status === 'invalid') {
                    rows.push(row);
                    options.log(`[v2] Quality Analyst row ${row.id} is invalid (${row.reason}); not captured.`);
                    noImprovementCount += 1;
                    continue;
                }
                if (rows.some(existing => sameCaseInput(existing, row))) {
                    options.log(`[v2] Quality Analyst row repeats an existing input after normalization; rejected without capture.`);
                    noImprovementCount += 1;
                    continue;
                }
            }
            rows.push(row);
            survivorRows.push({ mutantId: survivor.id, rowId: row.id, line: survivor.line,
                original: survivor.codeChange?.before ?? facts.source.split(/\r?\n/)[survivor.line - (facts.startLine ?? 1)] ?? String(survivor.from),
                mutated: survivor.codeChange?.after ?? String(survivor.to) });
            const rowIndex = rows.length - 1;

            let setup: string | undefined;
            if (needsSetup(row.call) || facts.methodKind === 'instance') {
                const setupPrompt = getRowSetupPrompt(rowSetupPromptInput(row, facts, runtime.target));
                const setupReply = await askOptional(options, 'row-setup', row.id, setupPrompt.system, setupPrompt.user, 'writer-row-setup');
                if (setupReply === undefined) {
                    rows[rowIndex] = transitionCaseRow(row, 'capture-failed', 'setup-request-failed');
                    noImprovementCount += 1;
                    continue;
                }
                setup = parseRowSetupResponse(setupReply, { requireInstance: facts.methodKind === 'instance' }) ?? undefined;
                if (!setup) {
                    rows[rowIndex] = transitionCaseRow(row, 'capture-failed', 'setup-unavailable');
                    noImprovementCount += 1;
                    continue;
                }
                if (!await validateRowSetup(runtime, setup, row.id)) {
                    rows[rowIndex] = transitionCaseRow(row, 'capture-failed', 'setup-forbidden-mutation');
                    noImprovementCount += 1;
                    continue;
                }
                setups.set(row.id, setup);
            }

            const dualCapture = await captureSurvivorRow(runtime, needsSetup(row.call)
                ? { id: row.id, setup, mocks: row.mocks }
                : { id: row.id, args: row.call.args, kwargs: row.call.kwargs, ...(setup ? { setup } : {}), mocks: row.mocks },
                survivor, facts.dependencies);

            if (!dualCapture.distinguishable || dualCapture.status !== 'distinguishable') {
                const reason = dualCapture.reason || (dualCapture.status === 'indistinguishable' ? 'survivor-row-indistinguishable' : 'capture-failed');
                options.log(`[v2] Quality Analyst row ${row.id} not distinguishable (${reason}).`);
                rows[rowIndex] = transitionCaseRow(row, 'capture-failed', reason);
                noImprovementCount += 1;
                continue;
            }

            row = { ...transitionCaseRow(row, 'captured'), ...(dualCapture.clean.materialized ? { materialized: dualCapture.clean.materialized } : {}) };
            capturedRows.set(row.id, { row, capture: dualCapture.clean, ...(setup ? { setup } : {}) });
            const mutantAlternatives: MutantAlternative[] = dualCapture.mutant?.status === 'captured' && dualCapture.mutant.actual
                ? [survivorPairwiseAlternative(row.id, dualCapture.mutant.actual, survivor, facts)] : [];
            let decided = options.decideCapturedRows
                ? (await options.decideCapturedRows([{ row, capture: dualCapture.clean, ...(setup ? { setup } : {}) }], mutantAlternatives)).get(row.id)!
                : options.decideExpected ? await options.decideExpected(row, dualCapture.clean) : observedExpectation(row, dualCapture.clean);
            if (options.postprocessDecision) {
                decided = await options.postprocessDecision(decided, { row: decided.row, capture: dualCapture.clean, ...(setup ? { setup } : {}) });
            }
            row = decided.row;
            if (!decided.expectation) {
                rows[rowIndex] = row;
                noImprovementCount += 1;
                continue;
            }

            let method = buildRowTestMethod(row, context, decided.expectation, setup);
            row = { ...transitionCaseRow(row, 'test-generated'), testMethod: rowTestMethodName(row) };
            let attempt = 0;
            let run = await runTestFile(runtime, rowTestModule(row.id, 0, suffix), buildCaseTableTestFile(context, [method]), false, row.id);
            while (!(run.passed && run.targetObserved) && attempt < ROW_FIX_MAX_ATTEMPTS) {
                attempt += 1;
                const fixPrompt = getRowFixPrompt({ signature: facts.signature, scenario: row.scenario, methodName: row.testMethod!,
                    method, error: run.error || 'The test did not call the function under test.' });
                const fixReply = await askOptional(options, 'row-fix', row.id, fixPrompt.system, fixPrompt.user, 'bug-fixer-row');
                if (fixReply === undefined) { break; }
                const fixed = parseRowFixResponse(fixReply, row.testMethod!);
                const verdict = fixed ? await fixPreservesContract(runtime, method, fixed, row.testMethod!, callees)
                    : { accepted: false, violations: ['method-missing'] };
                if (!verdict.accepted) {
                    options.log(`[v2] ${row.id}: fix ${attempt} rejected (${verdict.violations.join(', ')}).`);
                    continue;
                }
                method = fixed!;
                run = await runTestFile(runtime, rowTestModule(row.id, attempt, suffix), buildCaseTableTestFile(context, [method]), false, row.id);
            }

            if (!(run.passed && run.targetObserved)) {
                rows[rowIndex] = transitionCaseRow(row, 'test-failed', run.passed ? 'target-not-called' : 'test-failed');
                noImprovementCount += 1;
                continue;
            }

            rows[rowIndex] = transitionCaseRow(row, 'test-passed');
            passing.set(row.id, method);
            if (setup) { setups.set(row.id, setup); }

            // Candidate merged test run to check mutation score improvement
            const candidateMerged = buildCaseTableTestFile(context, rows.filter(r => passing.has(r.id)).map(r => passing.get(r.id)!));
            const candidateRun = await runTestFile(runtime, candidateTestModule(row.id, suffix), candidateMerged, false, row.id);
            if (!(candidateRun.passed && candidateRun.targetObserved)) {
                options.log(`[v2] Candidate merged test for survivor row ${row.id} failed; reverting.`);
                passing.delete(row.id);
                noImprovementCount += 1;
                continue;
            }

            const candidateMutation = await measureMutation(runtime, candidateRun.testFile, { ...options.mutation, className: facts.className ?? '' });
            if (candidateMutation.score !== null && (currentMutation.score === null || candidateMutation.score > currentMutation.score)) {
                options.log(`[v2] Survivor row ${row.id} improved mutation score from ${currentMutation.score} to ${candidateMutation.score}.`);
                currentMutation = candidateMutation;
                currentMerged = candidateMerged;
                currentMergedRun = candidateRun;
                currentCoverage = await measureCoverage(runtime, candidateMerged);
                noImprovementCount = 0;
            } else {
                options.log(`[v2] Survivor row ${row.id} did not improve mutation score (${candidateMutation.score} <= ${currentMutation.score}); retaining baseline.`);
                passing.delete(row.id);
                noImprovementCount += 1;
            }
        }
    }

    options.onCapturedRows?.(rows.flatMap(row => {
        const captured = capturedRows.get(row.id);
        return captured ? [{ ...captured, row }] : [];
    }));

    // Ensure the final test file contains the accepted tests
    const finalTestFileName = `${mergedTestModule(suffix)}.py`;
    fs.writeFileSync(path.join(runtime.artifacts, finalTestFileName), currentMerged, 'utf8');

    return {
        rows,
        terminal: 'usable',
        reasonCode: 'usable',
        testFile: path.join(runtime.artifacts, finalTestFileName),
        survivorRows,
        mutation: currentMutation,
        coverage: currentCoverage,
        passingMethods: passing.size,
        setups,
        passing,
        ...(callChecksEnabled ? { callChecks: callCheckRecords } : {})
    };
}

/** Scan once after all generation/coverage/QA work, preserving the measured
 * artifact unless the scan excludes a formal method. Changed subsets are
 * independently re-run and measured; old hashes/scores are never carried over.
 */
export async function finalizeRowStageScan(options: Pick<RowStageOptions, 'runtime' | 'facts' | 'mutation'>,
    stage: RowStageResult, cases: CapturedCase[], scan: (cases: CapturedCase[]) => Promise<Map<string, RowDecision>>): Promise<RowStageResult> {
    if (stage.terminal === 'failed' || !stage.passing) { return stage; }
    const decisions = await scan(cases);
    const passing = new Map(stage.passing);
    let removed = false;
    const rows = stage.rows.map(row => {
        const decision = decisions.get(row.id);
        if (!decision) { return row; }
        if (!decision.expectation && decision.row.oracleStatus !== row.oracleStatus && passing.delete(row.id)) {
            removed = true;
            const { testMethod: _method, ...next } = decision.row;
            return { ...next, status: 'captured' as const };
        }
        return decision.row;
    });
    const result = { ...stage, rows, passing, passingMethods: passing.size };
    if (!removed) { return result; }
    // These measurements belong to a superseded file, even when no rows remain.
    delete result.testFile; delete result.coverage; delete result.mutation;
    if (!passing.size) { return { ...result, terminal: 'failed', reasonCode: 'no-passing-row-tests' }; }
    const { runtime, facts } = options;
    const code = buildCaseTableTestFile(rowTestContext(runtime, facts), rows.filter(row => passing.has(row.id)).map(row => passing.get(row.id)!));
    const run = await runTestFile(runtime, mergedTestModule('_scan'), code);
    result.testFile = run.testFile;
    if (!(run.passed && run.targetObserved)) { return { ...result, terminal: 'failed', reasonCode: 'merged-test-failed' }; }
    result.coverage = await measureCoverage(runtime, code);
    result.mutation = await measureMutation(runtime, run.testFile, { ...options.mutation, className: facts.className ?? '' });
    return result.mutation.scoring ? result : { ...result, terminal: 'failed', reasonCode: 'mutation-unmeasured' };
}
