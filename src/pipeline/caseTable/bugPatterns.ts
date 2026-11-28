import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { PairwiseChoice } from '../../roles/specOracle';
import { CaseOutcome, CaseRow } from './caseTable';
import { CapturedCase, RowDecision, observedExpectation } from './runRowStage';
import { BasisSource, SpecSources } from './specSources';
import { optionalModelRequestFailure, OptionalModelFailureRecord } from './optionalModelFailure';
import { createPatternSource, DifferentialExecution } from './patternSource';
import { collectPairwiseVotes } from './pairwiseVoting';
import type { SpecFirst, SpecFirstReport } from './specFirst';
import { seedReferenceDecisions, reuseReferenceFinding } from './specFirstRouting';

export type BugPatternsSetting = 'auto' | 'off';
export interface SourceEdit { start: number; end: number; replacement: string; sourceSha256: string }
export interface PatternCandidate {
    id: string; patternId: string; rank: number; transform: string; line: number;
    before: string; after: string; source: string;
}
export type EquivalentCandidate = Pick<PatternCandidate, 'id' | 'patternId' | 'line' | 'before' | 'after'>;
export function otherEquivalentCandidates(candidates: readonly PatternCandidate[], representativeId: string): EquivalentCandidate[] {
    return candidates.filter(candidate => candidate.id !== representativeId)
        .map(({ id, patternId, line, before, after }) => ({ id, patternId, line, before, after }));
}
export interface PatternDifference {
    candidateId: string; rowId: string; originalActual: CaseOutcome; candidateActual: CaseOutcome; mergedCandidateIds: string[];
}
export interface PairwiseVote {
    choice: PairwiseChoice; basis: string; basisVerified: boolean; observedPosition: 'A' | 'B';
    supports: 'observed' | 'alternative' | 'neither';
    basisSource?: BasisSource;
}
export interface PatternFinding {
    rowId: string; candidateId?: string; patternId?: string; rank?: number; line?: number; before?: string; after?: string;
    edit?: SourceEdit; originalActual: CaseOutcome; candidateActual: CaseOutcome; mergedCandidateIds?: string[];
    source?: 'pattern-fix' | 'relation-pairwise' | 'prediction-pairwise' | 'mutant-pairwise' | 'scan' | 'spec-first';
    referenceReuse?: boolean;
    votes: PairwiseVote[]; observedVotes: number; alternativeVotes: number;
    decision: 'alternative-supported' | 'observed-supported' | 'observed-preferred' | 'inconclusive' | 'request-failed';
    priorStatus?: CaseRow['oracleStatus']; resultStatus?: CaseRow['oracleStatus']; reasonCode?: string;
    differingRows?: number;
    /** Same outcome on this tested row only; not a proof of program equivalence. */
    equivalentCandidates?: EquivalentCandidate[];
}
export interface PatternFindingsReport {
    version: 'pattern-findings-v1'; candidateCount: number; distinguishableCandidates: number;
    budget: number; usedGroups: number; budgetExhausted: boolean; unjudgedGroups: number; findings: PatternFinding[];
    routing?: 'suspicious-first';
    skippedSourceRows?: { relation: number; prediction: number };
    relationCheckedRows?: number;
    mutantGroups?: number;
    differentialExecutions?: DifferentialExecution[];
    specFirst?: SpecFirstReport;
    scan?: { checkedRows: number; disagreements: number; unverifiedDisagreements: number; escalated: number; skippedForBudget: number };
}
export interface PatternOptions {
    file: string; target: string; source: string; directory: string; spec: SpecSources;
    importPaths: string[]; dependencies: unknown[];
    runTool: (script: string, args: string[], input?: string) => Promise<{ code: number | null; stdout: string; stderr: string }>;
    ask: (system: string, user: string, options: { role: 'analyst-spec-pairwise'; temperature: number }) => Promise<string>;
    decideExpected: (row: CaseRow, capture: CapturedCase['capture']) => Promise<RowDecision>;
    specFirst?: SpecFirst;
    patterns?: boolean;
    fallbackSpec?: boolean;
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
    const source = createPatternSource(options);
    const requestFailures: OptionalModelFailureRecord[] = [];
    const seen = new Set<string>();
    const report: PatternFindingsReport = { version: 'pattern-findings-v1', candidateCount: 0, distinguishableCandidates: 0,
        budget: 12, usedGroups: 0, budgetExhausted: false, unjudgedGroups: 0, findings: [] };
    const publish = () => {
        if (source.executions.length) { report.differentialExecutions = source.executions; }
        if (options.specFirst) { report.specFirst = options.specFirst.report; }
        fs.writeFileSync(path.join(options.directory, 'pattern_findings.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    };
    publish();
    async function decide(cases: CapturedCase[]): Promise<Map<string, RowDecision>> {
        const decisions = new Map<string, RowDecision>();
        await seedReferenceDecisions(options.specFirst, cases, decisions,
            item => options.decideExpected(item.row, item.capture), async (item, alternative) => {
                await judge(decisions, item, alternative, { source: 'spec-first' });
            });
        if (!cases.length) { return decisions; }
        const groups = options.patterns === false ? [] : await source.differences(cases);
        report.candidateCount = source.candidateCount;
        for (const { candidate, candidates, difference: diff, item } of groups) {
            await judge(decisions, item, diff.candidateActual, { ...diff, patternId: candidate.patternId, rank: candidate.rank,
                line: candidate.line, before: candidate.before, after: candidate.after, edit: sourceEdit(options.source, candidate.source),
                equivalentCandidates: otherEquivalentCandidates(candidates, candidate.id) });
        }
        report.distinguishableCandidates = source.distinguishableCandidates;
        report.budgetExhausted = report.usedGroups >= report.budget;
        publish();
        return decisions;
    }
    async function judge(decisions: Map<string, RowDecision>, item: CapturedCase, alternative: CaseOutcome, metadata: Partial<PatternFinding>) {
            const diff = { rowId: item.row.id, originalActual: item.capture.actual!, candidateActual: alternative };
            const prior = decisions.get(diff.rowId) ?? observedExpectation(item.row, item.capture);
            if (metadata.source !== 'spec-first' && reuseReferenceFinding(options.specFirst, prior, item, alternative, report.findings,
                metadata.source ?? 'pattern-fix', metadata)) { publish(); return; }
            const key = JSON.stringify([diff.rowId, diff.candidateActual]);
            if (seen.has(key)) { return; }
            seen.add(key);
            if (report.usedGroups >= report.budget) { report.unjudgedGroups++; return; }
            report.usedGroups++;
            const finding: PatternFinding = { ...diff, ...metadata,
                votes: [], observedVotes: 0, alternativeVotes: 0, decision: 'inconclusive', priorStatus: prior.row.oracleStatus };
            try {
                const voting = metadata.source === 'spec-first' && options.specFirst ? { ...options,
                    ask: (system: string, user: string, request: { role: 'analyst-spec-pairwise'; temperature: number }) =>
                        options.ask(system, options.specFirst!.privateText(user), request) } : options;
                await collectPairwiseVotes(voting, item.row, diff.originalActual, diff.candidateActual, finding.votes);
                const counts = countPairwiseVotes(finding.votes);
                finding.observedVotes = counts.observed;
                finding.alternativeVotes = counts.alternative;
                finding.decision = counts.alternative >= 2 && counts.observed === 0 ? 'alternative-supported'
                    : counts.observed >= 2 && counts.alternative === 0 ? 'observed-supported' : 'inconclusive';
                let next = applyPairwiseDecision(prior, diff.candidateActual, finding.votes);
                if (metadata.source === 'spec-first') { next = { ...next, row: { ...next.row, oracleSource: 'spec-first' } }; }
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
            if (finding.votes.some(vote => vote.basisSource === 'comment')) {
                const next = decisions.get(item.row.id)!;
                decisions.set(item.row.id, { ...next, row: { ...next.row, commentBased: true } });
            }
            report.findings.push(finding);
            report.distinguishableCandidates = source.distinguishableCandidates;
            report.budgetExhausted = report.usedGroups >= report.budget;
            publish();
    }
    return Object.assign(decide, { report, requestFailures });
}
