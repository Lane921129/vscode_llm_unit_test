/**
 * Per-row capture and per-method execution for the v2 pipeline (architecture section 4 rows 5 and 8).
 *
 * Each row is captured in its own process, and each generated method runs alone
 * through the existing generated_test_runner (same isolation guard and target
 * invocation evidence as v1). Passing methods are merged and measured with the
 * existing mutation engines.
 */
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pythonToolPath } from '../pythonTools';
import { runSpawn } from '../../utils/processRunner';
import { buildGeneratedTestEnvironment, generatedUnittestArguments } from '../../utils/pythonTestEnvironment';
import { mutationArguments, selectMutationEngine } from '../../mutation/mutationSelection';
import { MutationRun, mutationScoreDetail, parseIsolatedMutationRun } from '../../mutation/mutationResult';
import { MutationScoreResult } from '../../mutation/mutationScore';
import { assessTargetCoverageEvidence } from '../../mutation/targetCoverage';
import { CaseMock } from './caseTable';
import { CaseTableDependency } from './caseTableFacts';
import { ExceptionReference } from './rowToTest';
import { isRunnerDiagnostic, RunnerDiagnostic, runnerCrashed, runnerDiagnostic, runRowProcess } from './runnerFailure';
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { INVOCATION_SUFFIX, ISOLATION_SUFFIX, RUNNER_RESULT_SUFFIX, coverageTestModule } from './artifactNames';

export interface CaptureRequestRow {
    id: string;
    args?: string;
    kwargs?: string;
    setup?: string;
    mocks: CaseMock[];
}

export interface ArgumentMutationRecord {
    param: string;
    before: string;
    after: string;
}

export interface MockCallRecord {
    dependency: string;
    count: number;
    calls: string[];
}

export interface RepeatCallRecord {
    first: { kind: 'return' | 'raise'; value: string };
    second: { kind: 'return' | 'raise'; value: string };
}

export interface CaptureReport {
    id: string;
    status: 'captured' | 'capture-failed';
    reason?: string;
    timeoutMs?: number;
    elapsedMs?: number;
    actual?: { kind: 'return' | 'raise'; value: string };
    materialized?: 'list';
    exception?: { name: string; mro: string[]; reference: ExceptionReference | null };
    repeatCall?: RepeatCallRecord;
    argumentMutation?: ArgumentMutationRecord[];
    mockCalls?: MockCallRecord[];
}

export interface RowRuntime {
    python: string;
    sourceFile: string;
    target: string;
    importPaths: string[];
    artifacts: string;
    knownSecrets?: readonly string[];
    /** Optional per-row capture timeout override in milliseconds (PR #34; defaults to 30000ms). */
    captureTimeoutMs?: number;
}

const CAPTURE_TIMEOUT_MS = 30000;
const METHOD_TIMEOUT_MS = 30000;

export function isRowRunnerTimeout(error: unknown): error is AnalysisStageError & { diagnostic: RunnerDiagnostic & { timeoutMs?: number } } {
    return error instanceof AnalysisStageError
        && error.category === 'timeout'
        && error.stage === 'case-table-runner'
        && isRunnerDiagnostic(error.diagnostic)
        && error.diagnostic.reasonCode === 'runner-timeout';
}

export function sha256File(file: string): string {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function environment(runtime: RowRuntime): NodeJS.ProcessEnv {
    return buildGeneratedTestEnvironment(process.env, runtime.importPaths);
}

export async function captureRow(runtime: RowRuntime, row: CaptureRequestRow, dependencies: readonly CaseTableDependency[],
    options?: { callChecks?: boolean }): Promise<CaptureReport> {
    const request = { version: 'case-capture-request-v1', file: runtime.sourceFile, target: runtime.target,
        importPaths: runtime.importPaths, dependencies, row, ...(options?.callChecks ? { callChecks: true } : {}) };
    const timeoutMs = runtime.captureTimeoutMs && runtime.captureTimeoutMs > 0 ? runtime.captureTimeoutMs : CAPTURE_TIMEOUT_MS;
    const startedAt = Date.now();
    let run: Awaited<ReturnType<typeof runRowProcess>>;
    try {
        run = await runRowProcess(runtime.python, ['-B', pythonToolPath('caseCapture')],
            { cwd: runtime.artifacts, env: environment(runtime), timeout: timeoutMs, input: JSON.stringify(request) }, 'capture', { rowId: row.id, knownSecrets: runtime.knownSecrets });
    } catch (error) {
        if (isRowRunnerTimeout(error)) {
            return {
                id: row.id,
                status: 'capture-failed',
                reason: 'capture-timeout',
                timeoutMs: error.diagnostic.timeoutMs ?? timeoutMs,
                elapsedMs: Math.max(0, Date.now() - startedAt)
            };
        }
        throw error;
    }
    if (run.code !== 0) { throw runnerCrashed('capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets }); }
    let report: CaptureReport & { error?: string };
    try { report = JSON.parse(run.stdout); } catch { throw runnerCrashed('capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets }); }
    if (report.error || report.id !== row.id || !['captured', 'capture-failed'].includes(report.status)
        || (report.materialized !== undefined && report.materialized !== 'list')) {
        throw runnerCrashed('capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets });
    }
    return report;
}

export interface MutantCaptureReport {
    id: string;
    status: 'distinguishable' | 'indistinguishable' | 'capture-failed';
    distinguishable: boolean;
    reason?: string;
    clean: CaptureReport;
    mutant?: CaptureReport;
}

export async function captureSurvivorRow(runtime: RowRuntime, row: CaptureRequestRow, mutant: {
    id: string; line: number; from?: string; to?: string; codeChange?: { before: string; after: string };
}, dependencies: readonly CaseTableDependency[]): Promise<MutantCaptureReport> {
    const request = {
        version: 'case-mutant-capture-request-v1',
        file: runtime.sourceFile,
        target: runtime.target,
        importPaths: runtime.importPaths,
        dependencies,
        row,
        mutant
    };
    const run = await runRowProcess(runtime.python, ['-B', pythonToolPath('mutation'), '--capture-mutant'],
        { cwd: runtime.artifacts, env: environment(runtime), timeout: CAPTURE_TIMEOUT_MS * 2, input: JSON.stringify(request) }, 'survivor-capture', { rowId: row.id, knownSecrets: runtime.knownSecrets });
    if (run.code !== 0) { throw runnerCrashed('survivor-capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets }); }
    let report: MutantCaptureReport & { error?: string };
    try { report = JSON.parse(run.stdout); } catch { throw runnerCrashed('survivor-capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets }); }
    if (report.error || report.id !== row.id || !['distinguishable', 'indistinguishable', 'capture-failed'].includes(report.status)) {
        throw runnerCrashed('survivor-capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets });
    }
    // A killed nested capture can be wrapped in a normal dual-capture reply.
    // Missing worker JSON is infrastructure failure, never mutant behavior.
    if ([report.clean?.reason, report.mutant?.reason].some(reason =>
        reason === 'clean-capture-parse-failed' || reason === 'mutant-capture-parse-failed')) {
        throw runnerCrashed('survivor-capture', run.code, { ...run, rowId: row.id, knownSecrets: runtime.knownSecrets });
    }
    return report;
}

export interface MethodRun {
    passed: boolean;
    targetObserved: boolean;
    error: string;
    testFile: string;
}

/** Run one test file through generated_test_runner; `module` is the file stem inside runtime.artifacts. */
export async function runTestFile(runtime: RowRuntime, module: string, code: string, useCoverage = false, rowId: string | null = null): Promise<MethodRun> {
    const testFile = path.join(runtime.artifacts, `${module}.py`);
    fs.writeFileSync(testFile, code, { encoding: 'utf8', flag: 'wx' });
    const evidence = path.join(runtime.artifacts, `${module}${INVOCATION_SUFFIX}`);
    const resultFile = path.join(runtime.artifacts, `${module}${RUNNER_RESULT_SUFFIX}`);
    const args = [...generatedUnittestArguments(module, path.dirname(runtime.sourceFile), useCoverage, true),
        '--target-file', runtime.sourceFile, '--target-name', runtime.target, '--target-test-file', testFile,
        '--target-evidence', evidence, '--target-run-id', randomUUID(),
        '--violation-report', path.join(runtime.artifacts, `${module}${ISOLATION_SUFFIX}`),
        '--result-json', resultFile, '--load-test-file'];
    const run = await runRowProcess(runtime.python, args,
        { cwd: runtime.artifacts, env: environment(runtime), timeout: METHOD_TIMEOUT_MS }, 'runTestFile', { rowId, resultFile, knownSecrets: runtime.knownSecrets });
    const read = (file: string): Record<string, unknown> | undefined => {
        try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; }
    };
    const result = read(resultFile);
    const invocation = read(evidence);
    if (run.code === null || !result || result.schemaVersion !== 'generated-test-result-v1'
        || (run.code !== 0 && result.status === 'passed')) {
        // Coverage is optional. A normal interpreter exit reporting its absent
        // package remains unavailable coverage, rather than a killed test worker.
        if (!(useCoverage && run.code !== null && /ModuleNotFoundError: No module named ['"]coverage['"]/.test(run.stderr))) {
            throw runnerCrashed('runTestFile', run.code, { ...run, rowId, resultFile, knownSecrets: runtime.knownSecrets });
        }
    }
    const passed = run.code === 0 && result?.status === 'passed';
    const targetObserved = invocation?.observed === true && invocation?.status === 'passed';
    const output = `${run.stdout}\n${run.stderr}`.trim();
    return { passed, targetObserved, error: output.length > 3000 ? output.slice(output.length - 3000) : output, testFile };
}

export interface CoverageMeasurement {
    available: boolean;
    /** Covered share of the target's executable lines, 0-100. */
    linePercent: number | null;
    executableLines: number;
    missingLines: number[];
    /** null when branch data could not be determined. */
    branchesCovered: boolean | null;
    missingBranches: string[];
    reasonCode?: string;
}

/**
 * Line and branch coverage of the merged formal test file with the existing tools
 * (generated_test_runner --coverage-source, coverage_read.py, assessTargetCoverageEvidence).
 * Failure only yields a reason code; it never changes the usable verdict.
 */
export async function measureCoverage(runtime: RowRuntime, code: string): Promise<CoverageMeasurement> {
    const unavailable = (reasonCode: string): CoverageMeasurement => ({ available: false, linePercent: null, executableLines: 0,
        missingLines: [], branchesCovered: null, missingBranches: [], reasonCode });
    try {
        const id = randomUUID().replace(/-/g, '').slice(0, 8);
        const module = coverageTestModule(id);
        const run = await runTestFile(runtime, module, code, true);
        if (!run.passed || !run.targetObserved) { return unavailable('coverage-run-failed'); }
        const evidence = path.join(runtime.artifacts, `${module}${INVOCATION_SUFFIX}`);
        const invocation = JSON.parse(fs.readFileSync(evidence, 'utf8'));
        const expectedRun = { testRunId: String(invocation.testRunId), testHash: String(invocation.testHash) };
        const read = await runSpawn(runtime.python, ['-B', pythonToolPath('coverage'), runtime.sourceFile, runtime.target,
            '--invocation-evidence', evidence, '--expected-run-id', expectedRun.testRunId, '--expected-test-hash', expectedRun.testHash],
            { cwd: runtime.artifacts, env: environment(runtime), timeout: 10000 });
        if (read.code !== 0) { return unavailable('coverage-read-failed'); }
        fs.writeFileSync(path.join(runtime.artifacts, 'coverage.json'), read.stdout, 'utf8');
        const assessment = assessTargetCoverageEvidence(read.stdout, runtime.sourceFile, runtime.target, sha256File(runtime.sourceFile), expectedRun);
        if (!assessment.available || !assessment.executableTargetLines) { return unavailable(assessment.reason || 'coverage-unavailable'); }
        const executable = assessment.executableTargetLines.length;
        const missing = assessment.missingTargetLines ?? [];
        return { available: true, linePercent: executable ? Math.round(((executable - missing.length) / executable) * 1000) / 10 : null,
            executableLines: executable, missingLines: missing, branchesCovered: assessment.targetBranchesCovered ?? null,
            missingBranches: assessment.missingTargetBranches ?? [] };
    } catch (error) {
        if (error instanceof AnalysisStageError && error.stage === 'case-table-runner') { throw error; }
        return unavailable('coverage-failed');
    }
}

export interface MutationMeasurement {
    run?: MutationRun;
    score: number | null;
    /** mutation-score-v2 detail; present only when the run was measured (a null score here means no-scorable-mutants). */
    scoring?: MutationScoreResult;
    failure?: string;
    diagnostic?: RunnerDiagnostic;
}

export async function measureMutation(runtime: RowRuntime, testFile: string, options: {
    engine: unknown; workers: unknown; stageSeconds: number; className: string;
}): Promise<MutationMeasurement> {
    const env = environment(runtime);
    try {
        // A trial must contain both the original source and a distinct test file.
        // Preserve the delivered short name, wx and the exact accepted test hash.
        let mutationTestFile = testFile;
        if (path.basename(testFile).toLowerCase() === path.basename(runtime.sourceFile).toLowerCase()) {
            mutationTestFile = path.join(runtime.artifacts, `m_${randomUUID().replace(/-/g, '').slice(0, 8)}.py`);
            fs.writeFileSync(mutationTestFile, fs.readFileSync(testFile), { flag: 'wx' });
        }
        const selection = await selectMutationEngine(options.engine, options.workers,
            args => runSpawn(runtime.python, args, { env, timeout: 10000 }));
        const execution = await runRowProcess(runtime.python,
            mutationArguments(selection, runtime.sourceFile, mutationTestFile, runtime.target.split('.').pop() || '', options.className, options.stageSeconds),
            { cwd: runtime.artifacts, env, timeout: (options.stageSeconds + 5) * 1000 }, 'mutation', { knownSecrets: runtime.knownSecrets });
        if (execution.code !== 0) { return { score: null, failure: `mutation-exit-${execution.code}`,
            diagnostic: runnerDiagnostic('mutation', execution.code, { ...execution, knownSecrets: runtime.knownSecrets }, 'mutation-process-failed') }; }
        const run = parseIsolatedMutationRun(execution.stdout, {
            sourcePath: runtime.sourceFile, sourceHash: sha256File(runtime.sourceFile), testHash: sha256File(testFile),
            targetScope: { kind: 'function', qualifiedName: runtime.target }, stageTimeoutSeconds: options.stageSeconds
        }, selection.actual);
        const scoring = mutationScoreDetail(run);
        return { run, score: scoring?.score ?? null, ...(scoring ? { scoring } : {}) };
    } catch (error) {
        return { score: null, failure: (error as Error)?.message || 'mutation-failed',
            ...(error instanceof AnalysisStageError && isRunnerDiagnostic(error.diagnostic) ? { diagnostic: error.diagnostic } : {}) };
    }
}

/**
 * A Bug Fixer edit may only change setup before the first target call: from that statement to the end
 * the method must stay AST-identical, setup may not rebind or patch the target, and target calls,
 * assertions, mock setup and surrounding control flow must match (case_row_assertions.py).
 */
export async function fixPreservesContract(runtime: RowRuntime, before: string, after: string, method: string,
    callees: readonly string[]): Promise<{ accepted: boolean; violations: string[] }> {
    const run = await runSpawn(runtime.python, ['-B', pythonToolPath('caseRowAssertions')],
        { env: environment(runtime), timeout: 10000, input: JSON.stringify({ before, after, method, callees,
            module: path.basename(runtime.sourceFile, '.py'), target: runtime.target, protectEnvironment: true }) });
    try {
        const report = JSON.parse(run.stdout);
        const violations = Array.isArray(report.violations) ? report.violations.filter((item: unknown) => typeof item === 'string') : ['invalid-report'];
        return { accepted: report.accepted === true && violations.length === 0, violations };
    } catch { return { accepted: false, violations: ['invalid-report'] }; }
}

/** Reuse the Python target-rebound guard, with environment roots enabled only for v2 setup. */
export async function validateRowSetup(runtime: RowRuntime, setup: string, rowId: string | null = null): Promise<boolean> {
    const run = await runRowProcess(runtime.python, ['-B', pythonToolPath('caseRowAssertions')],
        { env: environment(runtime), timeout: 10000, input: JSON.stringify({ operation: 'setup', setup,
            module: path.basename(runtime.sourceFile, '.py'), target: runtime.target }) }, 'setup-validation', { rowId, knownSecrets: runtime.knownSecrets });
    let report: { accepted?: unknown; violations?: unknown };
    try { report = JSON.parse(run.stdout); } catch { throw runnerCrashed('setup-validation', run.code, { ...run, rowId, knownSecrets: runtime.knownSecrets }); }
    if (run.code !== 0 || typeof report.accepted !== 'boolean' || !Array.isArray(report.violations)) {
        throw runnerCrashed('setup-validation', run.code, { ...run, rowId, knownSecrets: runtime.knownSecrets });
    }
    return report.accepted && report.violations.length === 0;
}
