import { createHash } from 'crypto';
import * as fs from 'fs';
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { ProcessTimeoutError } from '../../utils/processRunner';
import { currentTargetBudget } from '../targetBudget';
import { currentExecution } from '../executionContext';
import { pythonToolPath } from '../pythonTools';
import type { PatternCandidate, PatternDifference, PatternOptions } from './bugPatterns';
import type { CapturedCase } from './runRowStage';

type Options = Pick<PatternOptions, 'source' | 'file' | 'target' | 'importPaths' | 'dependencies' | 'runTool'>;
export interface PatternGroup { candidate: PatternCandidate; difference: PatternDifference; item: CapturedCase; candidates: PatternCandidate[] }
export interface DifferentialExecution {
    status: 'complete' | 'partial'; reasonCode: string | null;
    totalCandidates: number; totalPairs: number;
    completedCandidates: number | null; evaluatedPairs: number | null;
    notRunPairs: number | null; timedOutPairs: number | null; elapsedSeconds: number;
}

/** One target owns one candidate cache and a cumulative distinguishability set. */
export function createPatternSource(options: Options, includeGuards = false) {
    let candidates: PatternCandidate[] | undefined;
    const distinguished = new Set<string>();
    const executions: DifferentialExecution[] = [];
    const sourceSha256 = createHash('sha256').update(options.source).digest('hex');
    async function tool(script: 'sstubCandidates' | 'sstubDifferential' | 'guardCandidates', request: object,
        version: string): Promise<Record<string, unknown>> {
        const run = await options.runTool(pythonToolPath(script), [], JSON.stringify(request));
        let result: unknown;
        try { result = JSON.parse(run.stdout); } catch { throw new AnalysisStageError('tool', 'bug-patterns', 'Malformed source-alternative tool report.'); }
        if (!result || typeof result !== 'object' || Array.isArray(result)) {
            throw new AnalysisStageError('tool', 'bug-patterns', 'Malformed source-alternative tool report.');
        }
        const report = result as Record<string, unknown>;
        if (run.code !== 0 || report.version !== version || report.error
            || (script !== 'guardCandidates' && report.sourceSha256 !== sourceSha256)) {
            throw new AnalysisStageError('tool', 'bug-patterns', 'Source-alternative tool failed.');
        }
        return report;
    }
    async function prepare(): Promise<void> {
        if (!candidates) {
            const generated = await tool('sstubCandidates', { version: 'sstub-candidates-request-v1', file: options.file,
                target: options.target, sourceSha256, limit: 200 }, 'sstub-candidates-v1');
            if (!Array.isArray(generated.candidates) || generated.candidates.length > 200) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Missing or excessive source alternatives.');
            }
            candidates = generated.candidates as PatternCandidate[];
            if (candidates.some(candidate => !candidate || typeof candidate !== 'object'
                || typeof candidate.id !== 'string' || typeof candidate.source !== 'string'
                || !Number.isSafeInteger(candidate.rank) || candidate.rank < 1 || candidate.rank > 20
                || !Number.isSafeInteger(candidate.line) || candidate.line < 1
                || !['patternId', 'transform', 'before', 'after'].every(key => typeof candidate[key as keyof PatternCandidate] === 'string'))
                || new Set(candidates.map(c => c.id)).size !== candidates.length) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid source alternatives.');
            }
            if (includeGuards) {
                const guarded = await tool('guardCandidates', { version: 'sstub-candidates-request-v1', source: options.source,
                    target: options.target, limit: 12 }, 'sstub-candidates-v1');
                if (!Array.isArray(guarded.candidates) || guarded.candidates.length > 12) {
                    throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid guard alternatives.');
                }
                for (const entry of guarded.candidates) {
                    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || typeof entry.source !== 'string'
                        || entry.patternId !== 'missing-if-guard' || typeof entry.template !== 'string'
                        || !Number.isSafeInteger(entry.line) || entry.line < 1 || candidates.some(c => c.id === entry.id)) {
                        throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid guard alternative.');
                    }
                    candidates.push({ id: entry.id, source: entry.source, patternId: entry.patternId, transform: entry.template,
                        rank: 21, line: entry.line, before: '', after: entry.source.split(/\r?\n/)[entry.line - 1] ?? '' });
                }
            }
        }
    }
    async function differences(cases: CapturedCase[]): Promise<PatternGroup[]> {
        await prepare();
        const selected = candidates!;
        const budget = currentTargetBudget();
        currentExecution()?.throwIfCancelled();
        budget?.assertRemaining();
        // Leave time for executable tests and mutation within the original deadline.
        // The hypothesis phase never renews the target budget.
        const reserve = budget ? Math.min(120000, budget.limits.timeoutMs / 3) : 0;
        const phaseMs = Math.min(110000, (budget?.remainingMs() ?? Infinity) - reserve);
        const incomplete = (reasonCode: string, elapsedSeconds = 0): PatternGroup[] => {
            currentExecution()?.throwIfCancelled();
            budget?.assertRemaining();
            if (createHash('sha256').update(fs.readFileSync(options.file)).digest('hex') !== sourceSha256) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Source changed during differential execution.');
            }
            executions.push({ status: 'partial', reasonCode, totalCandidates: selected.length, totalPairs: selected.length * cases.length,
                completedCandidates: null, evaluatedPairs: null, notRunPairs: null, timedOutPairs: null, elapsedSeconds });
            return [];
        };
        if (phaseMs < 1000) { return incomplete('target-time-reserved'); }
        const started = Date.now();
        let report: Record<string, unknown>;
        try { report = await tool('sstubDifferential', { version: 'sstub-differential-request-v1', file: options.file,
            target: options.target, sourceSha256, importPaths: options.importPaths, dependencies: options.dependencies, candidates: selected,
            rows: cases.map(({ row, capture, setup }) => ({ id: row.id, ...('args' in row.call ? row.call : {}),
                ...(setup ? { setup } : {}), mocks: row.mocks, actual: capture.actual })), timeoutSeconds: 2,
            phaseTimeoutSeconds: phaseMs / 1000 }, 'sstub-differential-v1');
        } catch (error) {
            if (!(error instanceof ProcessTimeoutError)) { throw error; }
            return incomplete('host-timeout', (Date.now() - started) / 1000);
        }
        if (!Array.isArray(report.differences)) { throw new AnalysisStageError('tool', 'bug-patterns', 'Missing differential results.'); }
        if (report.execution !== undefined) {
            const execution = report.execution as DifferentialExecution;
            if (!execution || !['complete', 'partial'].includes(execution.status)
                || !(execution.reasonCode === null || typeof execution.reasonCode === 'string')
                || execution.totalCandidates !== selected.length || execution.totalPairs !== selected.length * cases.length
                || !['completedCandidates', 'evaluatedPairs', 'notRunPairs', 'timedOutPairs'].every(key =>
                    Number.isSafeInteger(execution[key as keyof DifferentialExecution]) && Number(execution[key as keyof DifferentialExecution]) >= 0)
                || execution.completedCandidates! > selected.length || execution.evaluatedPairs! > execution.totalPairs
                || execution.notRunPairs! > execution.totalPairs || execution.timedOutPairs! > execution.evaluatedPairs!
                || !Number.isFinite(execution.elapsedSeconds) || execution.elapsedSeconds < 0) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Malformed differential execution accounting.');
            }
            executions.push(execution);
        }
        const byId = new Map(selected.map(c => [c.id, c]));
        const caseById = new Map(cases.map(c => [c.row.id, c]));
        const groups: PatternGroup[] = [];
        for (const diff of report.differences as PatternDifference[]) {
            if (!diff || typeof diff !== 'object') { throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid differential result.'); }
            const candidate = byId.get(diff.candidateId), item = caseById.get(diff.rowId);
            if (!candidate || !item || JSON.stringify(diff.originalActual) !== JSON.stringify(item.capture.actual)
                || !diff.candidateActual || !['return', 'raise'].includes(diff.candidateActual.kind) || typeof diff.candidateActual.value !== 'string'
                || !Array.isArray(diff.mergedCandidateIds) || diff.mergedCandidateIds.some(id => !byId.has(id))) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Differential identity mismatch.');
            }
            diff.mergedCandidateIds.forEach(id => distinguished.add(id));
            groups.push({ candidate, difference: diff, item,
                candidates: [...new Set([diff.candidateId, ...diff.mergedCandidateIds])].map(id => byId.get(id)!) });
        }
        return groups;
    }
    return { prepare, differences, executions, get candidateCount() { return candidates?.length ?? 0; },
        get distinguishableCandidates() { return distinguished.size; } };
}
