import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { getPairwiseSpecPrompt, parsePairwisePrediction, SPEC_PREDICTION_TEMPERATURE, PairwiseChoice } from '../../roles/specOracle';
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { pythonToolPath } from '../pythonTools';
import { CaseOutcome, CaseRow } from './caseTable';
import { CapturedCase, RowDecision, observedExpectation } from './runRowStage';
import { SpecSources, basisVerified } from './specSources';
import { optionalModelRequestFailure, OptionalModelFailureRecord } from './optionalModelFailure';

export type BugPatternsSetting = 'auto' | 'off';
export interface SourceEdit { start: number; end: number; replacement: string; sourceSha256: string }
export interface PatternCandidate {
    id: string; patternId: string; rank: number; transform: string; line: number;
    before: string; after: string; source: string;
}
export interface PatternDifference {
    candidateId: string; rowId: string; originalActual: CaseOutcome; candidateActual: CaseOutcome; mergedCandidateIds: string[];
}
export interface PairwiseVote {
    choice: PairwiseChoice; basis: string; basisVerified: boolean; observedPosition: 'A' | 'B';
    supports: 'observed' | 'alternative' | 'neither';
}
export interface PatternFinding {
    rowId: string; candidateId: string; patternId: string; rank: number; line: number; before: string; after: string;
    edit: SourceEdit; originalActual: CaseOutcome; candidateActual: CaseOutcome; mergedCandidateIds: string[];
    votes: PairwiseVote[]; observedVotes: number; alternativeVotes: number;
    decision: 'alternative-supported' | 'observed-supported' | 'inconclusive' | 'request-failed';
    priorStatus?: CaseRow['oracleStatus']; resultStatus?: CaseRow['oracleStatus']; reasonCode?: string;
}
export interface PatternFindingsReport {
    version: 'pattern-findings-v1'; candidateCount: number; distinguishableCandidates: number;
    budget: number; usedGroups: number; budgetExhausted: boolean; unjudgedGroups: number; findings: PatternFinding[];
}
export interface PatternOptions {
    file: string; target: string; source: string; directory: string; spec: SpecSources;
    importPaths: string[]; dependencies: unknown[];
    runTool: (script: string, args: string[], input?: string) => Promise<{ code: number | null; stdout: string; stderr: string }>;
    ask: (system: string, user: string, options: { role: 'analyst-spec-pairwise'; temperature: number }) => Promise<string>;
    decideExpected: (row: CaseRow, capture: CapturedCase['capture']) => Promise<RowDecision>;
}

export function sourceEdit(source: string, alternative: string): SourceEdit {
    const before = Array.from(source), changed = Array.from(alternative);
    let start = 0, end = before.length, after = changed.length;
    while (start < end && start < after && before[start] === changed[start]) { start++; }
    while (end > start && after > start && before[end - 1] === changed[after - 1]) { end--; after--; }
    return { start: Buffer.byteLength(before.slice(0, start).join('')), end: Buffer.byteLength(before.slice(0, end).join('')),
        replacement: changed.slice(start, after).join(''), sourceSha256: createHash('sha256').update(source).digest('hex') };
}

export function countPairwiseVotes(votes: readonly PairwiseVote[]): { observed: number; alternative: number } {
    return { observed: votes.filter(vote => vote.supports === 'observed').length,
        alternative: votes.filter(vote => vote.supports === 'alternative').length };
}

export function applyPairwiseDecision(prior: RowDecision, alternative: CaseOutcome,
    votes: readonly PairwiseVote[]): RowDecision {
    const count = countPairwiseVotes(votes);
    if (prior.row.oracleStatus === 'spec-mismatch') { return prior; }
    if (count.alternative >= 2 && count.observed === 0) {
        if (prior.row.oracleStatus === 'spec-matched') {
            return { row: { ...prior.row, oracleStatus: 'needs-review' }, expectation: null };
        }
        return { row: { ...prior.row, oracleStatus: 'spec-mismatch', oracleSource: 'pattern-fix',
            expected: { ...alternative, source: 'spec', confirmedBySpec: true } }, expectation: null };
    }
    if (count.observed >= 2 && count.alternative === 0 && prior.row.actual) {
        // Independent call-behavior concerns are not cleared by a return-value vote.
        if (prior.row.oracleStatus === 'needs-review') { return prior; }
        return { row: { ...prior.row, oracleStatus: 'spec-matched', oracleSource: 'pattern-fix',
            expected: { ...prior.row.actual, source: 'spec', confirmedBySpec: true } }, expectation: prior.expectation };
    }
    return prior;
}

export function createPatternDecider(options: PatternOptions) {
    let candidates: PatternCandidate[] | undefined;
    const requestFailures: OptionalModelFailureRecord[] = [];
    const seen = new Set<string>();
    const report: PatternFindingsReport = { version: 'pattern-findings-v1', candidateCount: 0, distinguishableCandidates: 0,
        budget: 12, usedGroups: 0, budgetExhausted: false, unjudgedGroups: 0, findings: [] };
    const distinguished = new Set<string>();
    const sourceSha256 = createHash('sha256').update(options.source).digest('hex');
    const publish = () => fs.writeFileSync(path.join(options.directory, 'pattern_findings.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    publish();
    async function tool(script: 'sstubCandidates' | 'sstubDifferential', request: object, version: string): Promise<Record<string, unknown>> {
        const run = await options.runTool(pythonToolPath(script), [], JSON.stringify(request));
        let result: unknown;
        try { result = JSON.parse(run.stdout); } catch { throw new AnalysisStageError('tool', 'bug-patterns', 'Malformed source-alternative tool report.'); }
        if (!result || typeof result !== 'object' || Array.isArray(result)) {
            throw new AnalysisStageError('tool', 'bug-patterns', 'Malformed source-alternative tool report.');
        }
        const report = result as Record<string, unknown>;
        if (run.code !== 0 || report.version !== version || report.error || report.sourceSha256 !== sourceSha256) {
            throw new AnalysisStageError('tool', 'bug-patterns', 'Source-alternative tool failed.');
        }
        return report;
    }
    async function decide(cases: CapturedCase[]): Promise<Map<string, RowDecision>> {
        const decisions = new Map<string, RowDecision>();
        for (const item of cases) { decisions.set(item.row.id, await options.decideExpected(item.row, item.capture)); }
        if (!cases.length) { return decisions; }
        if (!candidates) {
            const generated = await tool('sstubCandidates', { version: 'sstub-candidates-request-v1', file: options.file, target: options.target,
                sourceSha256, limit: 60 }, 'sstub-candidates-v1');
            if (!Array.isArray(generated.candidates) || generated.candidates.length > 60) { throw new AnalysisStageError('tool', 'bug-patterns', 'Missing or excessive source alternatives.'); }
            candidates = generated.candidates as PatternCandidate[];
            if (candidates.some(candidate => !candidate || typeof candidate !== 'object'
                || typeof candidate.id !== 'string' || typeof candidate.source !== 'string'
                || !Number.isSafeInteger(candidate.rank) || candidate.rank < 1 || candidate.rank > 20
                || !Number.isSafeInteger(candidate.line) || candidate.line < 1
                || !['patternId', 'transform', 'before', 'after'].every(key => typeof candidate[key as keyof PatternCandidate] === 'string'))
                || new Set(candidates.map(c => c.id)).size !== candidates.length) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid source alternatives.');
            }
            report.candidateCount = candidates.length;
        }
        const differences = await tool('sstubDifferential', { version: 'sstub-differential-request-v1', file: options.file,
            target: options.target, sourceSha256, importPaths: options.importPaths, dependencies: options.dependencies, candidates,
            rows: cases.map(({ row, capture, setup }) => ({ id: row.id, ...('args' in row.call ? row.call : {}),
                ...(setup ? { setup } : {}), mocks: row.mocks, actual: capture.actual })), timeoutSeconds: 2 }, 'sstub-differential-v1');
        if (!Array.isArray(differences.differences)) { throw new AnalysisStageError('tool', 'bug-patterns', 'Missing differential results.'); }
        const byId = new Map(candidates.map(c => [c.id, c]));
        const caseById = new Map(cases.map(c => [c.row.id, c]));
        for (const diff of differences.differences as PatternDifference[]) {
            if (!diff || typeof diff !== 'object') { throw new AnalysisStageError('tool', 'bug-patterns', 'Invalid differential result.'); }
            const candidate = byId.get(diff.candidateId), item = caseById.get(diff.rowId);
            if (!candidate || !item || JSON.stringify(diff.originalActual) !== JSON.stringify(item.capture.actual)
                || !diff.candidateActual || !['return', 'raise'].includes(diff.candidateActual.kind) || typeof diff.candidateActual.value !== 'string'
                || !Array.isArray(diff.mergedCandidateIds) || diff.mergedCandidateIds.some(id => !byId.has(id))) {
                throw new AnalysisStageError('tool', 'bug-patterns', 'Differential identity mismatch.');
            }
            diff.mergedCandidateIds.forEach(id => distinguished.add(id));
            const key = JSON.stringify([diff.rowId, diff.candidateActual]);
            if (seen.has(key)) { continue; }
            seen.add(key);
            if (report.usedGroups >= report.budget) { report.unjudgedGroups++; continue; }
            report.usedGroups++;
            const prior = decisions.get(diff.rowId) ?? observedExpectation(item.row, item.capture);
            const finding: PatternFinding = { ...diff, patternId: candidate.patternId, rank: candidate.rank,
                line: candidate.line, before: candidate.before, after: candidate.after, edit: sourceEdit(options.source, candidate.source),
                votes: [], observedVotes: 0, alternativeVotes: 0, decision: 'inconclusive', priorStatus: prior.row.oracleStatus };
            try {
                for (let index = 0; index < 3; index++) {
                    const observedPosition = index % 2 === 0 ? 'A' : 'B';
                    const prompt = getPairwiseSpecPrompt(options.spec, item.row, options.target,
                        observedPosition === 'A' ? diff.originalActual : diff.candidateActual,
                        observedPosition === 'A' ? diff.candidateActual : diff.originalActual);
                    const prediction = parsePairwisePrediction(await options.ask(prompt.system, prompt.user,
                        { role: 'analyst-spec-pairwise', temperature: SPEC_PREDICTION_TEMPERATURE }));
                    const basis = prediction?.basis ?? '';
                    const verified = basisVerified(basis, options.spec)
                        && [options.spec.docstring ?? '', ...options.spec.requirements.map(r => r.text)].some(text => text.includes(basis));
                    const choice = prediction && (prediction.choice === 'either' || prediction.choice === 'unspecified' || verified)
                        ? prediction.choice : 'unspecified';
                    finding.votes.push({ choice, basis, basisVerified: verified, observedPosition,
                        supports: choice === 'either' || choice === 'unspecified' ? 'neither' : choice === observedPosition ? 'observed' : 'alternative' });
                }
                const counts = countPairwiseVotes(finding.votes);
                finding.observedVotes = counts.observed;
                finding.alternativeVotes = counts.alternative;
                finding.decision = counts.alternative >= 2 && counts.observed === 0 ? 'alternative-supported'
                    : counts.observed >= 2 && counts.alternative === 0 ? 'observed-supported' : 'inconclusive';
                const next = applyPairwiseDecision(prior, diff.candidateActual, finding.votes);
                decisions.set(item.row.id, next);
                finding.resultStatus = next.row.oracleStatus;
            } catch (error) {
                const reasonCode = optionalModelRequestFailure(error);
                if (!reasonCode) { throw error; }
                const counts = countPairwiseVotes(finding.votes);
                finding.observedVotes = counts.observed;
                finding.alternativeVotes = counts.alternative;
                finding.decision = 'request-failed';
                finding.reasonCode = reasonCode;
                requestFailures.push({ rowId: item.row.id, step: 'pairwise', reasonCode });
            }
            report.findings.push(finding);
            report.distinguishableCandidates = distinguished.size;
            report.budgetExhausted = report.usedGroups >= report.budget;
            publish();
        }
        report.distinguishableCandidates = distinguished.size;
        report.budgetExhausted = report.usedGroups >= report.budget;
        publish();
        return decisions;
    }
    return Object.assign(decide, { report, requestFailures });
}
