import { currentTargetBudget } from '../targetBudget';
import { SpecFirstSetting, readSpecFirst, readSpecFirstSamples } from './specFirstSettings';
import { createSpecFirst, SpecFirst, SpecFirstReport } from './specFirst';
import { createVerdictPostprocessor, countVerdictDowngrades } from './verdictPostprocess';
import { pipelineException, PipelineException, safePipelineLines } from './pipelineException';
import { runWithProcessTiming, processFailureTiming } from '../../utils/processTiming';
import { REQUIREMENTS_COVERAGE_JSON, REQUIREMENTS_COVERAGE_MD, DESIGN_FINDINGS_MD } from './artifactNames';
import { NonSuspiciousScan, OracleMode, readPairwiseBudget, resolveOracleModeSettings } from './caseTableSettings';
/**
 * v2 case-table pipeline entry (llmUnitTest.pipelineVersion = "v2-case-table").
 *
 * PR #6 scope: AST facts -> Analyst-scenario rows -> per-line format correction
 * -> Python row validation -> case_table.json. Capture, tests and spec oracle
 * are added by later PRs. The orchestrator only routes here; all v2 logic lives
 * in this module and its siblings, and v1 is untouched.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createAnalysisDirectory } from '../analysisOutput';
import { pythonToolPath } from '../pythonTools';
import { runSpawn } from '../../utils/processRunner';
import { AnalysisStageError, classifyExecutionFailure, ExecutionFailureCategory } from '../../utils/executionFailureCategory';
import { CASE_TABLE_VERSION, CaseRow, caseRowId, deriveExpectedSource, needsSetup, nextCaseRowIndex } from './caseTable';
import { RejectedCaseLine } from './caseRowParser';
import { applyCaseRowValidation, buildCaseRowValidationRequest } from './caseRowValidation';
import { CaseTableFacts, readCaseTableFacts } from './caseTableFacts';
import { writeCaseTable } from './caseTableStore';
import { RequirementEntry, loadRequirementsFiles, writeRequirementsCoverage } from './requirements';
import { getSpecDraftPrompt, parseSpecDraftResponse, shouldDraftSpec, SpecDraftItem, SpecDraftsSetting, writeSpecDraft } from '../../roles/specDrafter';
import { buildTargetConfirmationItems, ConfirmationQueueSetting, upsertConfirmationQueue } from './confirmationQueue';
import { readUserDecisions } from './userDecisions';
import { writeDesignFindings } from './designFindings';
import { appendReadableTail, readTiming, renderReadableHead } from './readableReport';
import { OptionalModelFailureRecord, optionalModelRequestFailure, summarizeOptionalModelFailures } from './optionalModelFailure';
import { CaseTableQualityAssessment, writeCaseTableQuality } from './caseTableQuality';
import { reviewCaseTable, appendCaseTableReviewReport } from './reviewCaseTable';
import { CallChecksSetting, EdgeVariantsSetting, ExtendedVariantsSetting, StaticChecksSetting, generateEdgeVariants } from './caseVariants';
import { extractDocstringExamples } from './docstringExamples';
import { formatStaticFindingsMarkdown, runStaticBugChecks, StaticBugFinding, writeStaticFindingsArtifact } from './staticBugChecks';
import { CASE_SCENARIO_ROW_LIMIT, getCaseRowCorrectionPrompt, getCaseScenarioPrompt, parseCaseRows } from '../../roles/semanticAnalyzer';
import { CapturedCase, finalizeRowStageScan, RowStageResult, RowStageOptions, rowTestContext, runRowStage, observedExpectation } from './runRowStage';
import { collectSpecSources, hasSpecSource } from './specSources';
import { createSpecDecider } from './oracleDecision';
import { BugPatternsSetting, createPatternDecider } from './bugPatterns';
import { OracleRouting, readOracleRouting, createSuspiciousDecider } from './oracleRouting';
import { emptyModelRequestSteps, modelRequestStep, ModelRequestsByStep, MODEL_REQUEST_STEPS } from './modelRequestSteps';
import { createPatternSource } from './patternSource';
import { SpecMismatchSummary, writeSpecMismatchArtifacts } from './specMismatchReport';
import { TestFocus } from '../testFocus';
import { isRunnerDiagnostic } from './runnerFailure';
import { ROW_RUN_DIRECTORY } from './artifactNames';
import { redactCredentialStrings, redactReportText } from '../artifactSafety';
import { createHash, randomUUID } from 'node:crypto';

export type PipelineVersion = 'v1' | 'v2-case-table';
export type SpecOracleSetting = 'auto' | 'off';
export type QualityAnalystSetting = 'auto' | 'off';
export const CASE_TABLE_REJECTIONS_FILE = 'case_table_rejections.json';
export const CASE_TABLE_RESULT_FILE = 'v2_result.json';

export function readPipelineVersion(value: unknown): PipelineVersion {
    return value === 'v2-case-table' ? 'v2-case-table' : 'v1';
}

export function readSpecOracleSetting(value: unknown): SpecOracleSetting {
    return value === 'off' ? 'off' : 'auto';
}

export function readQualityAnalystSetting(value: unknown): QualityAnalystSetting {
    return value === 'off' ? 'off' : 'auto';
}

/** Per-request options; only the spec oracle sets a temperature (user-approved 0.7). */
export interface ModelRequestOptions {
    temperature?: number;
    /** Transport telemetry for role_events (same RequestTelemetry objects v1 records). */
    onTiming?: (timing: object) => void;
    role?: 'spec-reference';
}

/** v2 role names recorded in role_events.jsonl (v1's event format is unchanged). */
export type CaseTableRole = 'analyst-scenario' | 'analyst-scenario-correction' | 'writer-row-setup' | 'bug-fixer-row'
    | 'analyst-spec' | 'analyst-spec-correction' | 'analyst-spec-pairwise' | 'quality-analyst' | 'quality-analyst-correction' | 'case-table-review' | 'case-table-review-correction'
    | 'spec-drafter' | 'spec-reference';

export interface RoleAskOptions {
    role: CaseTableRole;
    temperature?: number;
    step?: 'spec-prediction' | 'relation' | 'scan';
}

export interface PythonToolResult {
    code: number | null;
    stdout: string;
    stderr: string;
}

export interface CaseTablePipelineOptions {
    filePath: string;
    funcName: string;
    projectRoot: string;
    outputPath: string;
    sessionDate: string;
    projectName?: string;
    /** Existing batch directory; the target folder is reserved inside it. */
    batchDirectory?: string;
    /** Called once the target folder exists (batch journal attachment). */
    onTargetDirectory?: (directory: string) => void;
    pythonExecutable: string;
    /** Path of the requirements file, absolute or relative to projectRoot; empty means none. */
    requirementsFile?: string;
    /** PR #26: additional requirements files merged after requirementsFile. */
    requirementsFiles?: readonly string[];
    specOracle: SpecOracleSetting;
    requestModel: (system: string, user: string, options?: ModelRequestOptions) => Promise<string>;
    log: (text: string) => void;
    /** Test seam; defaults to running an extension-owned script through runSpawn. */
    runPythonTool?: (script: string, args: string[], input?: string) => Promise<PythonToolResult>;
    /** Mutation settings shared with v1 (engine, workers, stage seconds). */
    mutation?: { engine: unknown; workers: unknown; stageSeconds: number };
    /** Run capture, tests and mutation after the case table (default true). */
    runRows?: boolean;
    /** PR #10 Quality Analyst survivor loop (default 'auto'; 'off' disables). */
    qualityAnalyst?: QualityAnalystSetting | boolean;
    caseTableReview?: 'auto' | 'off';
    /** PR #22: programmatic forgotten edge-variant rows (default 'auto'; 'off' disables). */
    edgeVariants?: EdgeVariantsSetting;
    /** PR #24: extended input boundary variants (default 'auto'; disabled when edgeVariants is 'off'). */
    extendedVariants?: ExtendedVariantsSetting;
    /** PR #24: call-behavior checks during capture (default 'auto'; 'off' disables). */
    callChecks?: CallChecksSetting;
    /** PR #24: pure-AST static bug checks on target function (default 'auto'; 'off' disables). */
    staticChecks?: StaticChecksSetting;
    /** PR #34: flow mode ('teacher' defaults specFirst=auto, bugPatterns=off, nonSuspiciousScan=off; 'hybrid' keeps legacy defaults). */
    oracleMode?: OracleMode;
    /** PR #34: optional per-row capture timeout override in milliseconds. */
    captureTimeoutMs?: number;
    /** PR #23: specification-only comparison of source alternatives (requires a specification). */
    bugPatterns?: BugPatternsSetting;
    oracleRouting?: OracleRouting;
    pairwiseBudget?: number;
    nonSuspiciousScan?: NonSuspiciousScan;
    specFirst?: SpecFirstSetting;
    specFirstSamples?: number;
    commentSpec?: 'auto' | 'off';
    /** PR #26: draft a human-reviewable specification when target has no docstring/requirements/comments (default 'auto'). */
    specDrafts?: SpecDraftsSetting;
    /** PR #26: append mismatch, needs-review, and draft items to batch confirmation_queue.json (default 'auto'). */
    confirmationQueue?: ConfirmationQueueSetting;
    /** PR #8 hook passed to the row stage. */
    decideExpected?: RowStageOptions['decideExpected'];
    /** Sidebar result card updates (updateCoverage / updateOutcome with a caseTable summary). */
    postMessage?: (message: Record<string, unknown>) => void;
    /** PR #13b: test focus (full | boundary | coverage | mutation). */
    testFocus?: TestFocus;
    knownSecrets?: readonly string[];
    requestSettings?: { localThinkingMode: 'provider-default' | 'disabled' | null; requestContextTokens: number | null; requestOutputTokens: number | null };
}

export interface CaseTableCardSummary {
    tier: 'usable' | 'quality-passed' | 'failed';
    usableRows: number;
    totalRows: number;
    specMismatch: number;
    specMismatchDetails?: {
        mismatches: Array<{ id: string; input: string; expected: string; actual: string; basis: string }>;
        needsReview: Array<{ id: string; input: string; predicted: string; actual: string; basis: string }>;
    };
}

export interface RecordedRejection extends RejectedCaseLine {
    source: 'scenario' | 'correction' | 'coverage-followup';
    /** For scenario lines: whether the single correction produced a usable row. */
    corrected?: boolean;
}

export interface CaseTablePipelineResult {
    directory: string;
    rows: CaseRow[];
    rejected: RecordedRejection[];
    overLimit: { line: number; reason: 'row-limit' }[];
    decorated: boolean;
    modelRequests: number;
    modelRequestsByStep: ModelRequestsByStep;
    /** Present when the row stage ran. */
    stage?: RowStageResult;
    /** Whether spec prediction ran (specOracle auto and a docstring or requirement exists). */
    specOracleUsed: boolean;
    specMismatch?: SpecMismatchSummary;
}

interface CaseTableExecutionState {
    roleEvents: { stage: string; status: string; detail: Record<string, unknown> }[];
    rows: CaseRow[];
    modelRequests: number;
    modelRequestsByStep: ModelRequestsByStep;
    specOracleUsed: boolean;
    specFirst?: SpecFirstReport;
    /** PR #31: total time shown in the readable report. */
    startedAt?: number;
}

function annotateExpectedSources(rows: CaseRow[]): CaseRow[] {
    return rows.map(row => {
        const expectedSource = deriveExpectedSource(row);
        return expectedSource ? { ...row, expectedSource } : row;
    });
}

/** A v2 failure must leave the same terminal/provenance artifacts the batch verifies. */
export async function runCaseTablePipeline(options: CaseTablePipelineOptions): Promise<CaseTablePipelineResult> {
    const directory = createAnalysisDirectory(options.outputPath || path.dirname(options.filePath), options.sessionDate,
        options.filePath, options.funcName, options.projectName, options.projectRoot, options.batchDirectory);
    const state: CaseTableExecutionState = { roleEvents: [], rows: [], modelRequests: 0, modelRequestsByStep: emptyModelRequestSteps(), specOracleUsed: false,
        startedAt: Date.now() };
    const resolvedOracle = resolveOracleModeSettings({
        oracleMode: options.oracleMode,
        specFirst: options.specFirst,
        bugPatterns: options.bugPatterns,
        nonSuspiciousScan: options.nonSuspiciousScan
    });
    try {
        options.onTargetDirectory?.(directory);
        return await runWithProcessTiming(event => {
            fs.appendFileSync(path.join(directory, 'tool_timings.jsonl'), JSON.stringify({ ...event,
                operation: safePipelineLines(event.operation, options.knownSecrets)[0] }) + '\n', 'utf8');
        }, () => runCaseTableStages(options, directory, state));
    } catch (error) {
        const exception = pipelineException(error, options.knownSecrets);
        const category = error instanceof AnalysisStageError ? error.category
            : classifyExecutionFailure(error instanceof Error ? error.message : String(error));
        const observedTiming = processFailureTiming(error);
        const timing = observedTiming ? { ...observedTiming,
            operation: safePipelineLines(observedTiming.operation, options.knownSecrets)[0] } : undefined;
        const failureStage = error instanceof AnalysisStageError ? error.stage : timing ? `python-tool:${timing.operation}` : 'case-table';
        const diagnostic = error instanceof AnalysisStageError ? redactCredentialStrings(error.diagnostic, options.knownSecrets)
            : timing ? { reasonCode: timing.status === 'timeout' ? 'python-tool-timeout' : 'python-tool-failed', ...timing } : undefined;
        const reason = (diagnostic as { reasonCode?: unknown } | undefined)?.reasonCode;
        const reasonCode = typeof reason === 'string' ? reason : 'v2-pipeline-error';
        state.rows = annotateExpectedSources(state.rows);
        const stage: RowStageResult = { terminal: 'failed', reasonCode, rows: state.rows,
            passingMethods: 0, setups: new Map() };
        const specMismatch = { specMismatchCount: state.rows.filter(row => row.oracleStatus === 'spec-mismatch').length,
            needsReviewCount: state.rows.filter(row => row.oracleStatus === 'needs-review').length, testFile: null };
        const failureTestFocus = options.testFocus ?? 'full';
        writeCaseTable(directory, { version: CASE_TABLE_VERSION, target: options.funcName, rows: state.rows, testFocus: failureTestFocus });
        writeStageResult(directory, options.funcName, state.rows, stage, state.modelRequests, state.specOracleUsed, specMismatch, failureTestFocus, isRunnerDiagnostic(diagnostic) ? diagnostic : { exception },
            undefined, { byStep: state.modelRequestsByStep, routing: readOracleRouting(options.oracleRouting),
                oracleMode: resolvedOracle.oracleMode,
                effectiveOracleSettings: { specFirst: resolvedOracle.specFirst, bugPatterns: resolvedOracle.bugPatterns, nonSuspiciousScan: resolvedOracle.nonSuspiciousScan },
                ...(state.specFirst ? { specFirst: state.specFirst } : {}) },
            { roleEvents: state.roleEvents, startedAt: state.startedAt, knownSecrets: options.knownSecrets });
        fs.appendFileSync(path.join(directory, 'final_report.md'),
            `\n- Failure stage: ${failureStage}\n- Failure category: ${category}\n`
                + `- Failure: ${exception.message}\n- Exception class: ${exception.errorClass}\n`
                + (exception.stack.length ? `\nException stack (bounded, redacted):\n\n\`\`\`text\n${exception.stack.join('\n')}\n\`\`\`\n` : ''), 'utf8');
        writeBatchRecords(directory, options.filePath, options.funcName, state.roleEvents, {
            terminal: 'failed', reasonCode, specMismatchCount: specMismatch.specMismatchCount,
            failure: { category, stage: failureStage, message: exception.message, diagnostic, exception },
            caseTableResult: { mutationScore: null, lineCoveragePercent: null, coverageReasonCode: null,
                testPassedRows: 0, totalRows: state.rows.length, needsReviewCount: specMismatch.needsReviewCount }
        });
        appendReadableTail(directory, options.knownSecrets);
        postResultCard(options, directory, state.rows, stage, specMismatch.specMismatchCount);
        throw error;
    }
}

async function runCaseTableStages(options: CaseTablePipelineOptions, directory: string,
    state: CaseTableExecutionState): Promise<CaseTablePipelineResult> {
    const runTool = options.runPythonTool ?? ((script, args, input) => defaultRunPythonTool(options.pythonExecutable, script, args, input));
    const resolvedOracle = resolveOracleModeSettings({
        oracleMode: options.oracleMode,
        specFirst: options.specFirst,
        bugPatterns: options.bugPatterns,
        nonSuspiciousScan: options.nonSuspiciousScan
    });
    const specFirstSetting = resolvedOracle.specFirst, specFirstSamples = readSpecFirstSamples(options.specFirstSamples);
    if (specFirstSetting === 'auto') { state.modelRequestsByStep['spec-first'] = 0; }
    const bugPatternsSetting = resolvedOracle.bugPatterns;
    const pairwiseBudget = readPairwiseBudget(options.pairwiseBudget);
    const nonSuspiciousScan = resolvedOracle.nonSuspiciousScan;
    const source = fs.readFileSync(options.filePath, 'utf8');
    const { entries: requirements, resolvedFiles: resolvedReqFiles } = readAllRequirementsFiles(options.requirementsFile, options.requirementsFiles, options.projectRoot);
    const userDecisions = readUserDecisions(options.projectRoot).decisions;
    const facts = await extractFacts(runTool, options.filePath, options.funcName);
    const spec = collectSpecSources(facts, requirements, options.commentSpec);
    const legacySpecOracleUsed = options.specOracle === 'auto' && hasSpecSource(spec);
    let specOracleUsed = legacySpecOracleUsed;
    state.specOracleUsed = specOracleUsed;
    const routing = readOracleRouting(options.oracleRouting);
    const staticChecksSetting: StaticChecksSetting = options.staticChecks ?? 'auto';
    const earlyStatic = routing === 'suspicious-first' && staticChecksSetting !== 'off'
        ? await runStaticBugChecks({ source, target: options.funcName, runTool }) : undefined;
    if (earlyStatic) { writeStaticFindingsArtifact(directory, options.funcName, earlyStatic); }
    const preparedSource = routing === 'suspicious-first' && specOracleUsed && bugPatternsSetting !== 'off' && options.runRows !== false
        ? createPatternSource({ file: path.resolve(options.filePath), target: options.funcName, source,
            importPaths: [...new Set([path.dirname(path.resolve(options.filePath)), path.resolve(options.projectRoot)])],
            dependencies: facts.dependencies, runTool }, true) : undefined;
    await preparedSource?.prepare();
    options.log(`[v2] case table for ${options.funcName}: ${facts.branches.length} branch conditions, `
        + `${facts.dependencies.length} mockable dependencies, ${requirements.length} requirements.`);

    let modelRequests = 0;
    // Every request is journaled like v1: requested, transport timing (tokens, completionReason), completed/error.
    const roleEvents = state.roleEvents;
    const ask = async (system: string, user: string, request: RoleAskOptions) => {
        modelRequests += 1;
        state.modelRequests = modelRequests;
        const step = modelRequestStep(request.role, request.step);
        state.modelRequestsByStep[step] = (state.modelRequestsByStep[step] ?? 0) + 1;
        const started = Date.now();
        const settings = options.requestSettings;
        const requestDetail = { role: request.role, step, pipeline: 'v2-case-table', localThinkingMode: settings?.localThinkingMode ?? null,
            requestContextTokens: settings?.requestContextTokens ?? null, num_ctx: settings?.requestContextTokens ?? null,
            requestOutputTokens: settings?.requestOutputTokens ?? null, num_predict: settings?.requestOutputTokens ?? null };
        roleEvents.push({ stage: 'model-request', status: 'requested', detail: requestDetail });
        try {
            const response = await options.requestModel(system, user, {
                ...(request.role === 'spec-reference' ? { role: 'spec-reference' as const } : {}),
                ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
                onTiming: timing => { roleEvents.push({ stage: 'model-request', status: 'timing', detail: { ...timing, ...requestDetail } }); }
            });
            roleEvents.push({ stage: 'model-request', status: 'completed', detail: { ...requestDetail, elapsedMs: Date.now() - started } });
            return response;
        } catch (error) {
            const reasonCode = (error as { diagnostic?: { reasonCode?: unknown } })?.diagnostic?.reasonCode;
            roleEvents.push({ stage: 'model-request', status: 'error', detail: { ...requestDetail, elapsedMs: Date.now() - started,
                ...(typeof reasonCode === 'string' ? { reasonCode } : {}) } });
            throw error;
        }
    };
    let specFirst: SpecFirst | undefined;
    if (specFirstSetting === 'auto') {
        specFirst = createSpecFirst({ facts, spec, directory, samples: specFirstSamples, ask, runTool, knownSecrets: options.knownSecrets });
        state.specFirst = specFirst.report;
        await specFirst.prepare();
        if (specFirst.report.applied) { specOracleUsed = true; state.specOracleUsed = true; }
    }
    const testFocus: TestFocus = options.testFocus ?? 'full';
    const scenarioPrompt = getCaseScenarioPrompt(facts, requirements, { testFocus });
    const response = await ask(scenarioPrompt.system, scenarioPrompt.user, { role: 'analyst-scenario' });
    const requirementIds = requirements.map(entry => entry.id);
    const parsed = parseCaseRows(response, { origin: 'analyst', requirementIds, knownSecrets: options.knownSecrets });
    const parseRepair = parsed.parseRepair.map(repair => ({ ...repair, source: 'scenario' }));
    let rows = [...parsed.rows];
    if (testFocus === 'boundary') {
        const boundaryOrError = rows.filter(r => r.category === 'boundary' || r.category === 'error');
        const others = rows.filter(r => r.category !== 'boundary' && r.category !== 'error');
        rows = [...boundaryOrError, ...others].map((row, i) => ({ ...row, id: caseRowId(i + 1) }));
    }
    const rejected: RecordedRejection[] = [];
    const responseLines = response.split(/\r?\n/);
    for (const rejection of parsed.rejected) {
        const original = (responseLines[rejection.line - 1] ?? '').trim();
        // Only lines that attempted a row get the single correction; prose and full rows are just recorded.
        if (!original.startsWith('{') || rows.length >= CASE_SCENARIO_ROW_LIMIT) {
            rejected.push({ ...rejection, source: 'scenario', corrected: false });
            continue;
        }
        const correction = getCaseRowCorrectionPrompt(original, rejection.reason, rejection.field, facts, requirements);
        const correctionReply = await ask(correction.system, correction.user, { role: 'analyst-scenario-correction' });
        const corrected = parseCaseRows(correctionReply,
            { origin: 'analyst', requirementIds, firstIndex: nextCaseRowIndex(rows), limit: 1, knownSecrets: options.knownSecrets });
        parseRepair.push(...corrected.parseRepair.map(repair => ({ ...repair, source: 'correction' })));
        if (corrected.rows.length) {
            rows.push(corrected.rows[0]);
            rejected.push({ ...rejection, source: 'scenario', corrected: true });
        } else {
            rejected.push({ ...rejection, source: 'scenario', corrected: false });
            const reason = corrected.rejected[0]?.reason ?? 'invalid-json';
            rejected.push({ line: rejection.line, reason, ...(corrected.rejected[0]?.field ? { field: corrected.rejected[0].field } : {}),
                rawExcerpt: corrected.rejected[0]?.rawExcerpt ?? Array.from(redactReportText(correctionReply, options.knownSecrets)).slice(0, 4000).join(''),
                source: 'correction' });
        }
    }

    const request = buildCaseRowValidationRequest(rows, { source, target: options.funcName,
        dependencies: facts.dependencies.map(dependency => dependency.name) });
    const validated = await runTool(pythonToolPath('caseRowValidator'), [], JSON.stringify(request));
    let report: unknown;
    try { report = JSON.parse(validated.stdout); } catch {
        throw new AnalysisStageError('tool', 'case-row-validation', 'Case row validator returned malformed output.');
    }
    const outcome = (() => {
        try { return applyCaseRowValidation(rows, report); } catch (error) {
            throw new AnalysisStageError('tool', 'case-row-validation', (error as Error).message);
        }
    })();

    state.rows = outcome.rows;
    const validateProposedRows = async (proposed: CaseRow[]) => {
        if (!proposed.length) { return []; }
        const request = buildCaseRowValidationRequest(proposed, { source, target: options.funcName,
            dependencies: facts.dependencies.map(dependency => dependency.name) });
        const result = await runTool(pythonToolPath('caseRowValidator'), [], JSON.stringify(request));
        try { return applyCaseRowValidation(proposed, JSON.parse(result.stdout)).rows; } catch {
            throw new AnalysisStageError('tool', 'case-row-validation', 'Reviewer row validator returned malformed output.');
        }
    };
    const reviewedRows = options.caseTableReview === 'off' ? outcome.rows : await reviewCaseTable({
        directory, rows: outcome.rows, source: facts.source, requirements, ask,
        validate: validateProposedRows
    });
    const docstringRows = options.edgeVariants === 'off' || options.specOracle === 'off' ? [] : await extractDocstringExamples({
        rows: reviewedRows, facts, runTool, validateRows: validateProposedRows
    });
    const baseRows = [...reviewedRows, ...docstringRows];
    const extendedVariantsSetting: ExtendedVariantsSetting = options.edgeVariants === 'off' ? 'off' : (options.extendedVariants ?? 'auto');
    const callChecksSetting: CallChecksSetting = options.callChecks ?? 'auto';
    const variantRows = options.edgeVariants === 'off' ? [] : await generateEdgeVariants({
        rows: baseRows, facts, runTool, validateRows: validateProposedRows,
        extendedVariants: extendedVariantsSetting
    });
    const staticFindings: StaticBugFinding[] | undefined = routing === 'suspicious-first' ? earlyStatic
        : staticChecksSetting === 'off' ? undefined : await runStaticBugChecks({ source, target: options.funcName, runTool });
    if (staticFindings && routing === 'all-rows') {
        writeStaticFindingsArtifact(directory, options.funcName, staticFindings);
    }
    const preparedRows = [...baseRows, ...variantRows];
    let finalRows = preparedRows;
    state.rows = finalRows;
    let stage: RowStageResult | undefined;
    const validBeforeRows = preparedRows.filter(row => row.status === 'proposed').length;
    let specMismatch: SpecMismatchSummary | undefined;
    /** Optional model requests that failed for a model reason; each only affected its row or round. */
    const optionalFailures: OptionalModelFailureRecord[] = [];
    let specDecider: ReturnType<typeof createSpecDecider> | undefined;
    let patternDecider: ReturnType<typeof createPatternDecider> | ReturnType<typeof createSuspiciousDecider> | undefined;
    if (options.runRows !== false && validBeforeRows > 0) {
        const runtime = { python: options.pythonExecutable, sourceFile: path.resolve(options.filePath), target: options.funcName,
            importPaths: [...new Set([path.dirname(path.resolve(options.filePath)), path.resolve(options.projectRoot)])],
            artifacts: path.join(directory, ROW_RUN_DIRECTORY), knownSecrets: options.knownSecrets,
            ...(options.captureTimeoutMs ? { captureTimeoutMs: options.captureTimeoutMs } : {}) };
        const needsDecider = legacySpecOracleUsed
            || (options.specOracle !== 'off' && (docstringRows.length > 0 || (variantRows.length > 0 && Boolean(spec.returns?.trim()))));
        specDecider = !options.decideExpected && needsDecider
            ? createSpecDecider({
                spec, functionName: options.funcName, ask, python: options.pythonExecutable,
                rowsById: new Map(preparedRows.map(r => [r.id, r]))
            }) : undefined;
        const decideExpected = options.decideExpected ?? specDecider ?? (specFirst?.report.applied
            ? async (row: CaseRow, capture: CapturedCase['capture']) => observedExpectation(row, capture) : undefined);
        if (decideExpected) {
            const patternOptions = { file: runtime.sourceFile, target: runtime.target, source, directory, spec,
                importPaths: runtime.importPaths, dependencies: facts.dependencies, runTool, ask, decideExpected,
                ...(specFirst ? { specFirst, fallbackSpec: options.specOracle !== 'off' } : {}) };
            patternDecider = readOracleRouting(options.oracleRouting) === 'suspicious-first' && (options.specOracle !== 'off' || specFirst?.report.applied)
                ? createSuspiciousDecider({ ...patternOptions, patterns: legacySpecOracleUsed && bugPatternsSetting !== 'off',
                    preparedSource, pairwiseBudget, nonSuspiciousScan,
                    remainingLogicalRequests: () => {
                        const snapshot = currentTargetBudget()?.snapshot();
                        return snapshot ? snapshot.limits.logicalRequests - snapshot.used.logicalRequests : 128 - state.modelRequests;
                    },
                    compare: (specDecider ?? createSpecDecider({ spec, functionName: options.funcName, ask, python: options.pythonExecutable })).compare })
                : (legacySpecOracleUsed && bugPatternsSetting !== 'off') || specFirst?.report.applied
                    ? createPatternDecider({ ...patternOptions, patterns: legacySpecOracleUsed && bugPatternsSetting !== 'off' }) : undefined;
        }
        const qualityAnalystEnabled = typeof options.qualityAnalyst === 'boolean'
            ? options.qualityAnalyst
            : readQualityAnalystSetting(options.qualityAnalyst) !== 'off';
        const scanCaptures = new Map<string, CapturedCase>();
        const onCapturedRows = (cases: CapturedCase[]) => { for (const captured of cases) { scanCaptures.set(captured.row.id, captured); } };
        const requirementsText = requirements.map(entry => `${entry.id}: ${entry.text}`).join('\n');
        const weakPostprocess = createVerdictPostprocessor({ findings: () => patternDecider?.report.findings ?? [],
            representationOnly: async (expected, actual) => {
                const run = await runTool(pythonToolPath('caseOracleCompare'), [], JSON.stringify({ operation: 'representation-only', expected, actual }));
                let result: unknown;
                try { result = JSON.parse(run.stdout); } catch { result = undefined; }
                if (run.code !== 0 || !result || typeof (result as { representationOnly?: unknown }).representationOnly !== 'boolean') {
                    throw new AnalysisStageError('tool', 'oracle-postprocess', 'Representation comparison did not return a boolean.',
                        { reasonCode: 'representation-comparison-malformed' });
                }
                return (result as { representationOnly: boolean }).representationOnly;
            } });
        const postprocessDecision = async (decision: Parameters<typeof weakPostprocess>[0], captured: CapturedCase) => {
            const result = await weakPostprocess(decision, captured);
            specFirst?.recordDecision(result);
            return result;
        };
        stage = await runRowStage({
            runtime, facts, rows: preparedRows, ask, log: options.log, postprocessDecision,
            mutation: options.mutation ?? { engine: 'builtin', workers: 2, stageSeconds: 120 },
            qualityAnalyst: qualityAnalystEnabled,
            testFocus,
            callChecks: callChecksSetting,
            requirementsText,
            validateRows: validateProposedRows,
            userDecisions,
            projectRootForDecisions: options.projectRoot,
            onOptionalModelFailure: record => { optionalFailures.push(record); },
            ...(decideExpected ? { decideExpected } : {}),
            ...(patternDecider ? { decideCapturedRows: patternDecider } : {}),
            onCapturedRows
        });
        finalRows = stage.rows;
        state.rows = finalRows;

        if (testFocus === 'coverage' && stage && stage.terminal === 'usable' && stage.coverage?.available
            && stage.coverage.missingBranches && stage.coverage.missingBranches.length > 0
            && finalRows.length < CASE_SCENARIO_ROW_LIMIT) {
            const missingBranchLines = new Set(stage.coverage.missingBranches.map(b => parseInt(b.split('->')[0], 10)).filter(n => !isNaN(n)));
            const uncovered = facts.branches.filter(b => missingBranchLines.has(b.line));
            if (uncovered.length > 0) {
                const uncoveredStr = uncovered.map(b => `line ${b.line} (${b.condition})`).join(', ');
                const remainingLimit = CASE_SCENARIO_ROW_LIMIT - finalRows.length;
                options.log(`[v2] coverage-first: proposing supplementary scenarios for uncovered branches: ${uncoveredStr}`);
                const suppPrompt = getCaseScenarioPrompt(facts, requirements, {
                    testFocus: 'coverage',
                    uncoveredBranches: uncoveredStr,
                    rowLimit: remainingLimit
                });
                // The follow-up round is optional: a model failure keeps the existing rows (an empty reply adds none).
                let suppResponse = '';
                try { suppResponse = await ask(suppPrompt.system, suppPrompt.user, { role: 'analyst-scenario' }); } catch (error) {
                    const reasonCode = optionalModelRequestFailure(error);
                    if (!reasonCode) { throw error; }
                    optionalFailures.push({ rowId: 'coverage-followup', step: 'coverage-followup', reasonCode });
                    options.log(`[v2] coverage-first follow-up request failed (${reasonCode}); keeping the existing rows.`);
                }
                const suppParsed = parseCaseRows(suppResponse, {
                    origin: 'analyst',
                    requirementIds,
                    firstIndex: nextCaseRowIndex(finalRows),
                    limit: remainingLimit,
                    knownSecrets: options.knownSecrets
                });
                parseRepair.push(...suppParsed.parseRepair.map(repair => ({ ...repair, source: 'coverage-followup' })));
                rejected.push(...suppParsed.rejected.map(rejection => ({ ...rejection, source: 'coverage-followup' as const, corrected: false })));
                if (suppParsed.rows.length > 0) {
                    const suppValidationRequest = buildCaseRowValidationRequest(suppParsed.rows, {
                        source, target: options.funcName,
                        dependencies: facts.dependencies.map(dependency => dependency.name)
                    });
                    const suppValidated = await runTool(pythonToolPath('caseRowValidator'), [], JSON.stringify(suppValidationRequest));
                    let suppReport: unknown;
                    try { suppReport = JSON.parse(suppValidated.stdout); } catch { suppReport = null; }
                    if (suppReport) {
                        const suppOutcome = applyCaseRowValidation(suppParsed.rows, suppReport);
                        const validSuppRows = suppOutcome.rows.filter(r => r.status === 'proposed');
                        if (validSuppRows.length > 0) {
                            const combinedRows = [...finalRows, ...suppOutcome.rows];
                            stage = await runRowStage({
                                runtime, facts, rows: combinedRows, ask, log: options.log, postprocessDecision,
                                mutation: options.mutation ?? { engine: 'builtin', workers: 2, stageSeconds: 120 },
                                qualityAnalyst: qualityAnalystEnabled,
                                testFocus,
                                callChecks: callChecksSetting,
                                requirementsText,
                                validateRows: validateProposedRows,
                                onOptionalModelFailure: record => { optionalFailures.push(record); },
                                fileSuffix: '_followup',
                                initialPassing: stage.passing,
                                initialSetups: stage.setups,
                                initialSurvivorRows: stage.survivorRows,
                                initialCallChecks: stage.callChecks,
                                ...(decideExpected ? { decideExpected } : {}),
                                ...(patternDecider ? { decideCapturedRows: patternDecider } : {}),
                                onCapturedRows
                            });
                            finalRows = stage.rows;
                            state.rows = finalRows;
                        } else {
                            finalRows = [...finalRows, ...suppOutcome.rows];
                            state.rows = finalRows;
                        }
                    }
                }
            }
        }
        if (patternDecider && 'scan' in patternDecider) {
            const scan = patternDecider.scan;
            stage = await finalizeRowStageScan({ runtime, facts, mutation: options.mutation ?? { engine: 'builtin', workers: 2, stageSeconds: 120 } },
                { ...stage, rows: finalRows }, finalRows.flatMap(row => {
                    const captured = scanCaptures.get(row.id);
                    return captured ? [{ ...captured, row }] : [];
                }), async cases => {
                    const decisions = await scan(cases);
                    for (const captured of cases) {
                        const decision = decisions.get(captured.row.id);
                        if (decision) { decisions.set(captured.row.id, await postprocessDecision(decision, captured)); }
                    }
                    return decisions;
                });
            finalRows = stage.rows;
            state.rows = finalRows;
        }
        if (specFirst && patternDecider) {
            patternDecider.report.specFirst = specFirst.report;
            fs.writeFileSync(path.join(directory, 'pattern_findings.json'), JSON.stringify(patternDecider.report, null, 2) + '\n', 'utf8');
        }
        specMismatch = writeSpecMismatchArtifacts(directory, options.funcName, finalRows, rowTestContext(runtime, facts), stage.setups, {
            ...(specFirst ? { specFirst: specFirst.report } : {}),
            ...(callChecksSetting !== 'off' ? { callChecks: stage.callChecks ?? [] } : {}),
            ...(staticFindings ? { staticFindings } : {}),
            ...(patternDecider ? { patternFindings: patternDecider.report } : {}),
            ...(requirements.length ? { requirements } : {})
        });
        options.log(`[v2] spec oracle ${specOracleUsed ? 'on' : 'off'}: ${specMismatch.specMismatchCount} spec mismatches, `
            + `${specMismatch.needsReviewCount} rows need manual review.`);
    }
    finalRows = annotateExpectedSources(finalRows);
    state.rows = finalRows;
    if (stage) {
        stage.rows = finalRows;
        stage.qualityAssessment = writeCaseTableQuality(directory, options.filePath, options.funcName, stage,
            finalRows, options.caseTableReview !== 'off');
        if (stage.qualityAssessment?.fullyPassed) {
            stage.terminal = 'quality-passed';
            stage.reasonCode = 'quality-passed';
        }
    }
    writeCaseTable(directory, { version: CASE_TABLE_VERSION, target: options.funcName, rows: finalRows, testFocus });
    fs.writeFileSync(path.join(directory, CASE_TABLE_REJECTIONS_FILE), JSON.stringify({
        version: 'case-table-rejections-v1', target: options.funcName, rejected, overLimit: parsed.overLimit,
        decorated: outcome.decorated, modelRequests, specOracle: options.specOracle, parseRepair
    }, null, 2) + '\n', 'utf8');
    if (stage) {
        postResultCard(options, directory, finalRows, stage, specMismatch!.specMismatchCount);
        writeStageResult(directory, options.funcName, finalRows, stage, modelRequests, specOracleUsed, specMismatch!, testFocus, undefined,
            { spec: specDecider?.requestFailures ?? [], optional: [...optionalFailures, ...(patternDecider?.requestFailures ?? [])] },
            { byStep: state.modelRequestsByStep, routing: readOracleRouting(options.oracleRouting),
                oracleMode: resolvedOracle.oracleMode,
                effectiveOracleSettings: { specFirst: resolvedOracle.specFirst, bugPatterns: resolvedOracle.bugPatterns, nonSuspiciousScan: resolvedOracle.nonSuspiciousScan },
                ...(specFirst ? { specFirst: specFirst.report } : {}) },
            { roleEvents, startedAt: state.startedAt, knownSecrets: options.knownSecrets });
        writeBatchRecords(directory, options.filePath, options.funcName, roleEvents, { terminal: stage.terminal, reasonCode: stage.reasonCode,
            specMismatchCount: specMismatch!.specMismatchCount, qualityAssessment: stage.qualityAssessment, diagnostic: stage.mutation?.diagnostic, caseTableResult: {
                mutationScore: stage.mutation?.score ?? null, lineCoveragePercent: stage.coverage?.available ? stage.coverage.linePercent : null,
                coverageReasonCode: stage.coverage?.reasonCode ?? null, testPassedRows: finalRows.filter(row => row.status === 'test-passed').length,
                totalRows: finalRows.length, needsReviewCount: specMismatch!.needsReviewCount } });
    }
    const requirementsCoverage = writeRequirementsCoverage(directory, options.funcName, requirements, finalRows,
        resolvedReqFiles.length > 0);
    let draftItems: SpecDraftItem[] = [];
    if (options.specDrafts !== 'off' && shouldDraftSpec({ docstring: facts.docstring, requirementsCount: requirements.length,
        targetSource: facts.source, ...(options.commentSpec === 'off' ? {} : { comments: facts.comments }) })) {
        try {
            const draftPrompt = getSpecDraftPrompt(facts.source);
            const draftReply = await ask(draftPrompt.system, draftPrompt.user, { role: 'spec-drafter' });
            draftItems = parseSpecDraftResponse(draftReply);
            if (draftItems.length > 0) {
                writeSpecDraft(directory, draftItems);
            }
        } catch (error) {
            const reasonCode = optionalModelRequestFailure(error);
            if (!reasonCode) { throw error; }
            options.log(`[v2] spec-drafter request failed (${reasonCode}); continuing without draft.`);
        }
    }
    if (options.confirmationQueue !== 'off') {
        const queueItems = buildTargetConfirmationItems({
            filePath: options.filePath,
            projectRoot: options.projectRoot,
            funcName: options.funcName,
            targetDirectory: directory,
            rows: finalRows,
            drafts: draftItems
        });
        if (queueItems.length > 0) {
            upsertConfirmationQueue(options.batchDirectory ?? directory, queueItems);
        }
    }
    const qualityAnalystEnabled = typeof options.qualityAnalyst === 'boolean' ? options.qualityAnalyst
        : readQualityAnalystSetting(options.qualityAnalyst) !== 'off';
    const findings = qualityAnalystEnabled ? writeDesignFindings(directory, options.funcName, stage?.survivorRows ?? [], finalRows) : undefined;
    fs.appendFileSync(path.join(directory, 'final_report.md'), '\n## 需求涵蓋 / Requirements coverage\n\n'
        + (requirementsCoverage.hasRequirementsFile ? `${requirementsCoverage.covered}/${requirementsCoverage.total} requirements have a passing row.\n`
            : '無需求檔 / No requirements file\n')
        + `See ${REQUIREMENTS_COVERAGE_MD} and ${REQUIREMENTS_COVERAGE_JSON}.\n`
        + (findings ? `\n## 設計疑點 / Design findings\n\n${findings.length} possible redundant conditions or dead-code findings; see ${DESIGN_FINDINGS_MD}.\n` : '')
        + (staticFindings ? `\n${formatStaticFindingsMarkdown(staticFindings)}` : ''), 'utf8');
    if (options.caseTableReview !== 'off') { appendCaseTableReviewReport(directory, finalRows); }
    const partialDifferentials = patternDecider?.report.differentialExecutions?.filter(item => item.status === 'partial') ?? [];
    if (partialDifferentials.length) {
        fs.appendFileSync(path.join(directory, 'final_report.md'), '\n## 假說差分未完成 / Incomplete hypothesis comparisons\n\n'
            + 'Executable test and mutation measurements remain independent. Unchecked hypotheses are not evidence of absence of bugs.\n\n'
            + partialDifferentials.map(item => `- ${item.reasonCode}: ${item.completedCandidates ?? 'unknown'}/${item.totalCandidates} complete candidates; `
                + `${item.evaluatedPairs ?? 'unknown'}/${item.totalPairs} evaluated pairs.`).join('\n') + '\n', 'utf8');
    }
    const valid = validBeforeRows;
    options.log(`[v2] case_table.json: ${valid} valid rows, ${reviewedRows.length - valid} invalid rows, `
        + `${rejected.filter(item => item.source === 'scenario' && !item.corrected).length} rejected lines, `
        + `${parsed.overLimit.length} over the row limit.`);
    if (valid === 0) {
        writeBatchRecords(directory, options.filePath, options.funcName, roleEvents, { terminal: 'failed', reasonCode: 'no-valid-case-rows',
            specMismatchCount: 0, caseTableResult: { mutationScore: null, lineCoveragePercent: null, coverageReasonCode: null,
                testPassedRows: 0, totalRows: outcome.rows.length, needsReviewCount: 0 } });
        throw new AnalysisStageError('model-format', 'case-scenario', 'No usable case row was produced.',
            { reasonCode: 'no-valid-case-rows', directory });
    }
    appendReadableTail(directory, options.knownSecrets);
    return { directory, rows: finalRows, rejected, overLimit: parsed.overLimit, decorated: outcome.decorated, modelRequests,
        specOracleUsed, modelRequestsByStep: { ...state.modelRequestsByStep }, ...(stage ? { stage } : {}), ...(specMismatch ? { specMismatch } : {}) };
}

/** mutation-score-v2 line: score (or why there is none) and the counts behind it. */
function mutationScoreLine(stage: RowStageResult): string {
    const scoring = stage.mutation?.scoring;
    if (!scoring) { return 'unavailable'; }
    const { killed, survived, timeout, error, notRun } = scoring.counts;
    const detail = `${scoring.scoreVersion}: killed ${killed}, timeout ${timeout} (counted as killed), survived ${survived}; `
        + `not scored: error ${error}, notRun ${notRun}${scoring.incomplete ? '; incomplete' : ''}`;
    return scoring.score === null ? `not applicable (${scoring.reasonCode}; ${detail})` : `${scoring.score} (${detail})`;
}

function postResultCard(options: CaseTablePipelineOptions, directory: string, rows: CaseRow[], stage: RowStageResult, specMismatch: number): void {
    if (!options.postMessage) { return; }
    const file = options.projectName ? path.relative(options.projectRoot, options.filePath).replace(/\\/g, '/') : path.basename(options.filePath);
    const identity = { fileName: `${file}:${options.funcName}`, file, func: options.funcName };
    const score = stage.mutation?.score;
    options.postMessage({ command: 'updateCoverage', ...identity, score: typeof score === 'number' ? `${Math.round(score * 10) / 10}%` : 'N/A',
        coverage: stage.coverage?.available ? `${stage.coverage.linePercent}%` : null });
    const mismatches = rows.filter(row => row.oracleStatus === 'spec-mismatch').map(r => ({
        id: r.id,
        input: needsSetup(r.call) ? `<needs-setup: ${r.call.needsSetup}>` : `${r.call.args} ${r.call.kwargs}`,
        expected: r.expected ? `${r.expected.kind} ${r.expected.value}` : '-',
        actual: r.actual ? `${r.actual.kind} ${r.actual.value}` : '-',
        basis: `${r.predictions?.[0]?.basis ?? '-'}${r.predictions?.length && r.predictions.every(p => p.basisVerified) ? '' : ' (unverified)'}`
    }));
    const needsReview = rows.filter(row => row.oracleStatus === 'needs-review').map(r => ({
        id: r.id,
        input: needsSetup(r.call) ? `<needs-setup: ${r.call.needsSetup}>` : `${r.call.args} ${r.call.kwargs}`,
        predicted: r.predictions?.[0] ? `${r.predictions[0].kind} ${r.predictions[0].value}` : '-',
        actual: r.actual ? `${r.actual.kind} ${r.actual.value}` : '-',
        basis: r.predictions?.[0]?.basis ?? '-'
    }));
    const caseTable: CaseTableCardSummary = { tier: stage.terminal, usableRows: rows.filter(row => row.status === 'test-passed').length,
        totalRows: rows.length, specMismatch,
        ...(mismatches.length || needsReview.length ? { specMismatchDetails: { mismatches, needsReview } } : {}) };
    options.postMessage({ command: 'updateOutcome', ...identity, reportPath: path.join(directory, 'final_report.md'),
        outcome: { label: `v2 ${stage.terminal}`, kind: stage.terminal === 'quality-passed' ? 'passed' : stage.terminal === 'usable' ? 'executed' : 'failed' }, caseTable });
}

/** Minimal records the batch journal reads (function_knowledge, run_manifest, role_events) for a v2 target. */
interface BatchRecord {
    terminal: 'usable' | 'quality-passed' | 'failed';
    qualityAssessment?: CaseTableQualityAssessment;
    reasonCode: string;
    specMismatchCount: number;
    diagnostic?: unknown;
    failure?: { category: ExecutionFailureCategory; stage: string; message: string; diagnostic?: unknown; exception?: PipelineException };
    /** Nested so the batch tier classifier keeps treating v2 knowledge as a terminal-status-only record. */
    caseTableResult: { mutationScore: number | null; lineCoveragePercent: number | null; coverageReasonCode: string | null;
        testPassedRows: number; totalRows: number; needsReviewCount: number };
}

/** Records the batch journal and eval_aggregate read: function_knowledge, run_manifest and v1-format role_events. */
function writeBatchRecords(directory: string, file: string, target: string,
    roleEvents: { stage: string; status: string; detail: Record<string, unknown> }[], record: BatchRecord): void {
    const runId = randomUUID();
    const sourceHash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const base = { runId, sourceHash, target, validationMode: 'full', pipelineVersion: 'v2-case-table' };
    fs.writeFileSync(path.join(directory, 'run_manifest.json'), JSON.stringify(base, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(directory, 'function_knowledge.json'), JSON.stringify({ ...base, schemaVersion: 2,
        terminalStatus: record.terminal, ...(record.terminal === 'failed' ? {
            failureCategory: record.failure?.category ?? 'validation', failureStage: record.failure?.stage ?? 'case-table',
            reasonCode: record.reasonCode, ...(record.failure ? { failure: record.failure.message, diagnostic: record.failure.diagnostic } : {}) } : {}),
        ...(record.qualityAssessment ? { qualityContractVersion: 'case-table-quality-v1', qualityAssessment: record.qualityAssessment } : {}),
        specMismatchCount: record.specMismatchCount, caseTableResult: record.caseTableResult }, null, 2) + '\n', 'utf8');
    const time = new Date().toISOString();
    const diagnostic = record.failure?.diagnostic ?? record.diagnostic;
    const detail = { ...(isRunnerDiagnostic(diagnostic) ? diagnostic : diagnostic ? { diagnostic } : {}), reasonCode: record.reasonCode,
        ...(record.failure?.exception ? { exception: record.failure.exception } : {}) };
    const events = [...roleEvents, { stage: 'v2-case-table', status: record.terminal, detail }]
        .map((event, index) => ({ sequence: index + 1, runId, sourceHash, time, loop: 1, ...event }));
    fs.writeFileSync(path.join(directory, 'role_events.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n', 'utf8');
}

function writeStageResult(directory: string, target: string, rows: CaseRow[], stage: RowStageResult, modelRequests: number,
    specOracleUsed: boolean, specMismatch: SpecMismatchSummary, testFocus: TestFocus = 'full', diagnostic?: unknown,
    failures: { spec: OptionalModelFailureRecord[]; optional: OptionalModelFailureRecord[] } = { spec: [], optional: [] },
    requests: {
        byStep: ModelRequestsByStep;
        routing: OracleRouting;
        oracleMode?: OracleMode;
        effectiveOracleSettings?: { specFirst: SpecFirstSetting; bugPatterns: BugPatternsSetting; nonSuspiciousScan: NonSuspiciousScan };
        specFirst?: SpecFirstReport;
    } = { byStep: emptyModelRequestSteps(), routing: 'suspicious-first' },
    readable: { roleEvents?: CaseTableExecutionState['roleEvents']; startedAt?: number; knownSecrets?: readonly string[] } = {}): void {
    const specFailures = summarizeOptionalModelFailures(failures.spec);
    const optionalFailures = summarizeOptionalModelFailures(failures.optional);
    const codes = (summary: ReturnType<typeof summarizeOptionalModelFailures>) =>
        Object.entries(summary.reasonCodes).map(([code, n]) => `${code} ×${n}`).join(', ');
    const count = (status: string) => rows.filter(row => row.status === status).length;
    const run = stage.mutation?.run;
    const summary = {
        version: 'case-table-result-v1', target, terminal: stage.terminal, reasonCode: stage.reasonCode,
        ...(stage.qualityAssessment ? { qualityAssessment: stage.qualityAssessment } : {}),
        testFocus,
        ...((diagnostic ?? stage.mutation?.diagnostic) ? { diagnostic: diagnostic ?? stage.mutation?.diagnostic } : {}),
        rows: { total: rows.length, invalid: count('invalid'), captureFailed: count('capture-failed'),
            testPassed: count('test-passed'), testFailed: count('test-failed') },
        testFile: stage.testFile ? path.relative(directory, stage.testFile).replace(/\\/g, '/') : null,
        mutation: run ? { engine: run.engine, score: stage.mutation?.score ?? null, killed: run.counts.killed,
            survived: run.counts.survived, executed: run.counts.executed,
            ...(stage.mutation?.scoring ? { scoreVersion: stage.mutation.scoring.scoreVersion, counts: stage.mutation.scoring.counts,
                incomplete: stage.mutation.scoring.incomplete,
                ...(stage.mutation.scoring.reasonCode ? { reasonCode: stage.mutation.scoring.reasonCode } : {}) } : {}) }
            : { score: null, failure: stage.mutation?.failure ?? null },
        coverage: stage.coverage ?? null,
        specOracle: { used: specOracleUsed, specMismatchCount: specMismatch.specMismatchCount, needsReviewCount: specMismatch.needsReviewCount,
            mismatchTestFile: specMismatch.testFile ? path.basename(specMismatch.testFile) : null,
            // Rows whose spec requests failed for a model reason: no spec judgment, observed value kept (observed-unconfirmed).
            requestFailures: { count: specFailures.count, reasonCodes: specFailures.reasonCodes, rowIds: specFailures.rows.map(item => item.rowId) } },
        optionalModelFailures: optionalFailures,
        modelRequests, modelRequestsByStep: { ...requests.byStep }, oracleRouting: requests.routing,
        ...(requests.oracleMode ? { oracleMode: requests.oracleMode } : {}),
        ...(requests.effectiveOracleSettings ? { effectiveOracleSettings: requests.effectiveOracleSettings } : {}),
        downgrades: countVerdictDowngrades(rows),
        ...(requests.specFirst ? { specFirst: requests.specFirst } : {})
    };
    fs.writeFileSync(path.join(directory, CASE_TABLE_RESULT_FILE), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    const timing = readTiming(directory, readable.roleEvents);
    const lines = [
        // PR #31: readable Chinese sections first; the original measurement lines follow unchanged.
        ...renderReadableHead({ target, rows, terminal: stage.terminal, reasonCode: stage.reasonCode,
            coveragePercent: stage.coverage?.available ? stage.coverage.linePercent : null, mutationScore: stage.mutation?.score ?? null,
            mutationNotApplicable: stage.mutation?.scoring?.reasonCode === 'no-scorable-mutants',
            timing: { ...timing, ...(readable.startedAt ? { totalMs: Date.now() - readable.startedAt } : {}) },
            requestsByStep: { ...requests.byStep }, modelRequests, oracleMode: requests.oracleMode }),
        '## 量測紀錄（原始欄位）', '',
        `- Terminal: **${stage.terminal}** (${stage.reasonCode})`,
        `- Oracle routing: ${requests.routing}; model requests: ${modelRequests}`,
        '', '| Model step | Requests |', '| --- | --- |',
        ...[...MODEL_REQUEST_STEPS, ...('spec-first' in requests.byStep ? ['spec-first' as const] : [])]
            .map(step => `| ${step} | ${requests.byStep[step]} |`), '',
        `- Rows: ${summary.rows.total} total, ${summary.rows.testPassed} passing tests, ${summary.rows.testFailed} failing, `
            + `${summary.rows.captureFailed} capture-failed, ${summary.rows.invalid} invalid`,
        `- Mutation score: ${mutationScoreLine(stage)}`,
        `- Coverage: ${stage.coverage?.available ? `${stage.coverage.linePercent}% of target lines; branches ${stage.coverage.branchesCovered === null ? 'unknown'
            : stage.coverage.branchesCovered ? 'all covered' : `missing ${stage.coverage.missingBranches.join(', ')}`}`
            : `unavailable (${stage.coverage?.reasonCode ?? 'not-measured'})`}`,
        `- Spec oracle: ${specOracleUsed ? 'on' : 'off'}; spec mismatches: ${specMismatch.specMismatchCount} (see spec_mismatch.md); `
            + `needs manual review: ${specMismatch.needsReviewCount}`,
        ...(specFailures.count ? [`- Spec requests failed / 規格預測請求失敗: ${specFailures.count} rows without a spec judgment `
            + `(${specFailures.rows.map(item => item.rowId).join(', ')}; ${codes(specFailures)}); they keep the observed value.`] : []),
        ...(optionalFailures.count ? [`- Optional model requests failed / 選用步驟請求失敗: ${optionalFailures.count} `
            + `(${optionalFailures.rows.map(item => `${item.rowId} ${item.step}`).join(', ')}; ${codes(optionalFailures)}); only those rows or rounds were affected.`] : []),
        '',
        '| Row | Category | Status | Expected from | Scenario |', '| --- | --- | --- | --- | --- |',
        ...rows.map(row => `| ${row.id} | ${row.category} | ${row.status}${row.reason ? ` (${row.reason})` : ''} | ${row.oracleStatus ?? '-'} | `
            + `${row.scenario.replace(/\|/g, '\\|')}${row.commentBased ? ' [comment-based / 註解依據]' : ''} |`)
    ];
    fs.writeFileSync(path.join(directory, 'final_report.md'), redactReportText(lines.join('\n') + '\n', readable.knownSecrets), 'utf8');
}

function readAllRequirementsFiles(legacyFile: string | undefined, files: readonly string[] | undefined, projectRoot: string): { entries: RequirementEntry[]; resolvedFiles: string[] } {
    try {
        return loadRequirementsFiles(legacyFile, files, projectRoot);
    } catch (error) {
        const msg = (error as Error).message;
        const reasonCode = msg.startsWith('requirements-file-unreadable') ? 'requirements-file-unreadable' : 'requirements-file-invalid';
        throw new AnalysisStageError('environment', 'requirements-file', msg, { reasonCode });
    }
}

async function extractFacts(runTool: NonNullable<CaseTablePipelineOptions['runPythonTool']>, file: string, target: string): Promise<CaseTableFacts> {
    const result = await runTool(pythonToolPath('caseTableFacts'), [file, target]);
    try { return readCaseTableFacts(result.stdout); } catch (error) {
        throw new AnalysisStageError('tool', 'case-table-facts', (error as Error).message);
    }
}

async function defaultRunPythonTool(python: string, script: string, args: string[], input?: string): Promise<PythonToolResult> {
    const result = await runSpawn(python, [script, ...args], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        ...(script === pythonToolPath('sstubDifferential') ? { timeout: 120000 } : {}),
        ...(input === undefined ? {} : { input }) });
    return { code: result.code, stdout: result.stdout, stderr: result.stderr };
}
