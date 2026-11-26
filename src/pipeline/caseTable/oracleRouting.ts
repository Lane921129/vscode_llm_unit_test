import * as fs from 'fs';
import * as path from 'path';
import { getRelationPrompt, getSpecPredictionPrompt, parseRelationPrediction, parseSpecPrediction, SPEC_PREDICTION_TEMPERATURE } from '../../roles/specOracle';
import { CaseOutcome, CaseRow } from './caseTable';
import { PatternFinding, PatternFindingsReport, PatternOptions, countPairwiseVotes, sourceEdit, otherEquivalentCandidates } from './bugPatterns';
import { createPatternSource, PatternGroup } from './patternSource';
import { collectPairwiseVotes } from './pairwiseVoting';
import { CapturedCase, MutantAlternative, RowDecision, observedExpectation } from './runRowStage';
import { OracleComparison } from './oracleDecision';
import { OptionalModelFailureRecord, optionalModelRequestFailure } from './optionalModelFailure';
import { basisSource, hasSpecSource } from './specSources';
import { readPairwiseBudget } from './caseTableSettings';

export type OracleRouting = 'suspicious-first' | 'all-rows';
export const readOracleRouting = (value: unknown): OracleRouting => value === 'all-rows' ? 'all-rows' : 'suspicious-first';

/** Count each original candidate across rows before choosing a representative.
 * Python merges equal outcomes per row, not globally equivalent implementations.
 */
export function planPatternComparisons(groups: PatternGroup[], cases: CapturedCase[], consumed: Set<string>) {
    const order = new Map(cases.map((item, index) => [item.row.id, index]));
    const priority = (item: CapturedCase) => item.row.origin === 'analyst' ? 0
        : item.row.origin === 'docstring-example' ? 1 : item.row.origin === 'variant' ? 3 : 2;
    const candidates = new Map<string, { candidate: PatternGroup['candidate']; rows: Map<string, PatternGroup> }>();
    for (const group of groups) {
        for (const candidate of group.candidates) {
            const entry = candidates.get(candidate.id) ?? { candidate, rows: new Map<string, PatternGroup>() };
            if (!entry.rows.has(group.item.row.id)) { entry.rows.set(group.item.row.id, group); }
            candidates.set(candidate.id, entry);
        }
    }
    const result: Array<PatternGroup & { differingRows: number }> = [];
    const sorted = [...candidates.values()].sort((a, b) => a.rows.size - b.rows.size || a.candidate.rank - b.candidate.rank);
    for (const { candidate, rows } of sorted) {
        if (consumed.has(candidate.id)) { continue; }
        const group = [...rows.values()].sort((a, b) => priority(a.item) - priority(b.item)
            || order.get(a.item.row.id)! - order.get(b.item.row.id)!)[0];
        const merged = group.candidates.map(item => item.id);
        // Equality of outcomes is scoped to this row. A member judged at a
        // different row cannot suppress a new candidate sharing this outcome.
        merged.forEach(id => consumed.add(id));
        consumed.add(candidate.id);
        result.push({ ...group, candidate, differingRows: rows.size,
            difference: { ...group.difference, candidateId: candidate.id } });
    }
    return result;
}
type Source = NonNullable<PatternFinding['source']>;
interface Options extends Omit<PatternOptions, 'ask'> {
    patterns: boolean;
    pairwiseBudget?: number;
    preparedSource?: ReturnType<typeof createPatternSource>;
    compare: (request: object) => Promise<OracleComparison>;
    ask: (system: string, user: string, options: { role: 'analyst-spec' | 'analyst-spec-pairwise'; temperature: number;
        step?: 'spec-prediction' | 'relation' }) => Promise<string>;
}

export function applySuspiciousPairwise(prior: RowDecision, alternative: CaseOutcome, finding: PatternFinding): RowDecision {
    if (prior.row.oracleStatus === 'spec-mismatch') { return prior; }
    if (finding.alternativeVotes >= 2 && finding.observedVotes === 0) {
        if (prior.row.oracleStatus === 'spec-matched' && prior.row.expected?.confirmedBySpec) {
            return { row: { ...prior.row, oracleStatus: 'needs-review' }, expectation: prior.expectation };
        }
        return { row: { ...prior.row, oracleStatus: 'spec-mismatch', oracleSource: finding.source,
            expected: { ...alternative, source: 'spec', confirmedBySpec: true, votes: finding.alternativeVotes } }, expectation: null };
    }
    if (finding.observedVotes > 0 && prior.row.actual && prior.row.oracleStatus !== 'needs-review') {
        return { row: { ...prior.row, oracleStatus: 'spec-matched', oracleSource: finding.source,
            expected: { ...prior.row.actual, source: 'spec', confirmedBySpec: false, preferredBySpec: true, votes: 1 } }, expectation: prior.expectation };
    }
    return prior;
}

/** Routes concrete hypotheses, never free-form implementation or new prompts. */
export function createSuspiciousDecider(options: Options) {
    const source = options.patterns ? options.preparedSource ?? createPatternSource(options, true) : undefined;
    const captures = new Map<string, CapturedCase>();
    const seenPairs = new Set<string>();
    const consumedCandidates = new Set<string>();
    const relationRows = new Set<string>();
    const requestFailures: OptionalModelFailureRecord[] = [];
    const report: PatternFindingsReport = { version: 'pattern-findings-v1', routing: 'suspicious-first',
        candidateCount: 0, distinguishableCandidates: 0, budget: readPairwiseBudget(options.pairwiseBudget), usedGroups: 0, budgetExhausted: false,
        unjudgedGroups: 0, skippedSourceRows: { relation: 0, prediction: 0 }, relationCheckedRows: 0, findings: [] };
    const publish = () => {
        report.budgetExhausted = report.usedGroups >= report.budget;
        fs.writeFileSync(path.join(options.directory, 'pattern_findings.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    };
    publish();
    const verified = (basis: string) => basisSource(basis, options.spec, true) !== undefined;
    function failure(error: unknown, rowId: string, step: OptionalModelFailureRecord['step']): string {
        const reasonCode = optionalModelRequestFailure(error);
        if (!reasonCode) { throw error; }
        requestFailures.push({ rowId, step, reasonCode });
        return reasonCode;
    }
    async function compare(item: CapturedCase, alternative: CaseOutcome) {
        return options.compare({ actual: item.capture.actual, actualMro: item.capture.exception?.mro ?? [], predictions: [alternative] });
    }
    async function decide(cases: CapturedCase[], mutants: readonly MutantAlternative[] = []): Promise<Map<string, RowDecision>> {
        const decisions = new Map<string, RowDecision>();
        const recordBasis = (id: string, basis: string) => {
            if (basisSource(basis, options.spec, true) === 'comment') {
                const prior = decisions.get(id)!;
                decisions.set(id, { ...prior, row: { ...prior.row, commentBased: true } });
            }
        };
        for (const item of cases) {
            captures.set(item.row.id, item);
            decisions.set(item.row.id, item.row.origin === 'docstring-example' && item.row.docstringExpected
                ? await options.decideExpected(item.row, item.capture) : observedExpectation(item.row, item.capture));
        }
        if (!hasSpecSource(options.spec)) { publish(); return decisions; }
        const mutantRows = new Set(mutants.map(mutant => mutant.rowId));
        const candidateRows = new Set<string>(mutantRows);
        async function judge(item: CapturedCase, alternative: CaseOutcome, origin: Source,
            metadata: Partial<PatternFinding> = {}) {
            alternative = { kind: alternative.kind, value: alternative.value };
            const key = JSON.stringify([item.row.id, alternative]);
            if (seenPairs.has(key)) { return; }
            seenPairs.add(key);
            if (origin === 'mutant-pairwise') { report.mutantGroups = (report.mutantGroups ?? 0) + 1; }
            else {
                if (report.usedGroups >= report.budget) { report.unjudgedGroups++; return; }
                report.usedGroups++;
            }
            const prior = decisions.get(item.row.id)!;
            const finding: PatternFinding = { ...metadata, rowId: item.row.id, source: origin,
                originalActual: item.capture.actual!, candidateActual: alternative, votes: [], observedVotes: 0,
                alternativeVotes: 0, decision: 'inconclusive', priorStatus: prior.row.oracleStatus };
            try {
                await collectPairwiseVotes(options, item.row, item.capture.actual!, alternative, finding.votes, true);
                const counts = countPairwiseVotes(finding.votes);
                finding.observedVotes = counts.observed;
                finding.alternativeVotes = counts.alternative;
                finding.decision = counts.alternative >= 2 && counts.observed === 0 ? 'alternative-supported'
                    : counts.observed > 0 ? 'observed-preferred' : 'inconclusive';
                const next = applySuspiciousPairwise(prior, alternative, finding);
                decisions.set(item.row.id, next);
                finding.resultStatus = next.row.oracleStatus;
            } catch (error) {
                const counts = countPairwiseVotes(finding.votes);
                finding.observedVotes = counts.observed;
                finding.alternativeVotes = counts.alternative;
                finding.reasonCode = failure(error, item.row.id, 'pairwise');
                finding.decision = 'request-failed';
            }
            if (finding.votes.some(vote => vote.basisSource === 'comment')) { recordBasis(item.row.id, finding.votes.find(vote => vote.basisSource === 'comment')!.basis); }
            report.findings.push(finding);
            publish();
        }
        for (const mutant of mutants) {
            const item = cases.find(entry => entry.row.id === mutant.rowId);
            if (!item) { continue; }
            await judge(item, mutant.outcome, 'mutant-pairwise', { candidateId: mutant.mutantId,
                patternId: 'mutant-pairwise', line: mutant.line, before: mutant.before, after: mutant.after });
        }
        const sourceCases = cases.filter(item => !mutantRows.has(item.row.id));
        if (source && sourceCases.length) {
            const groups = await source.differences(sourceCases);
            report.candidateCount = source.candidateCount;
            report.distinguishableCandidates = source.distinguishableCandidates;
            for (const { candidate, candidates, difference, item, differingRows } of planPatternComparisons(groups, cases, consumedCandidates)) {
                candidateRows.add(item.row.id);
                await judge(item, difference.candidateActual, 'pattern-fix', { ...difference,
                    patternId: candidate.patternId, rank: candidate.rank, line: candidate.line, before: candidate.before,
                    after: candidate.after, edit: sourceEdit(options.source, candidate.source), differingRows,
                    equivalentCandidates: otherEquivalentCandidates(candidates, candidate.id) });
            }
        }
        // Generated variants retain the generator's operator-priority order.
        for (const item of cases) {
            const row = item.row;
            if (row.origin !== 'variant' || !row.parentRowId || candidateRows.has(row.id) || relationRows.has(row.id)) { continue; }
            const parent = captures.get(row.parentRowId);
            if (!parent || report.relationCheckedRows! >= 12) { continue; }
            if (report.usedGroups >= report.budget) { report.skippedSourceRows!.relation++; continue; }
            relationRows.add(row.id);
            report.relationCheckedRows!++;
            try {
                const prompt = getRelationPrompt(options.spec, parent.row, row, options.target);
                const prediction = parseRelationPrediction(await options.ask(prompt.system, prompt.user,
                    { role: 'analyst-spec', step: 'relation', temperature: SPEC_PREDICTION_TEMPERATURE }));
                if (!prediction) { continue; }
                recordBasis(row.id, prediction.basis);
                const relationSource = basisSource(prediction.basis, options.spec, true);
                const relationPrior = decisions.get(row.id)!;
                decisions.set(row.id, { ...relationPrior, row: { ...relationPrior.row, predictions: [{ kind: parent.capture.actual!.kind,
                    value: `relation:${prediction.relation}`, basis: prediction.basis, basisVerified: verified(prediction.basis),
                    ...(relationSource ? { basisSource: relationSource } : {}) }] } });
                if (prediction.relation === 'unspecified' || !verified(prediction.basis)) { continue; }
                const comparison = await compare(item, parent.capture.actual!);
                if (!comparison.parsed || !comparison.actualLiteral) { continue; }
                const same = comparison.matchesActual;
                if (prediction.relation === 'same' && !same) { await judge(item, parent.capture.actual!, 'relation-pairwise'); }
                else if (prediction.relation === 'different' && same) {
                    const prior = decisions.get(row.id)!;
                    if (prior.row.oracleStatus !== 'spec-mismatch') {
                        decisions.set(row.id, { ...prior, row: { ...prior.row, oracleStatus: 'needs-review', oracleSource: 'relation' } });
                    }
                }
            } catch (error) { failure(error, row.id, 'relation'); }
        }
        for (const item of cases) {
            const row = item.row;
            if (['analyst', 'variant', 'docstring-example'].includes(row.origin) || candidateRows.has(row.id)) { continue; }
            if (report.usedGroups >= report.budget) { report.skippedSourceRows!.prediction++; continue; }
            try {
                const prompt = getSpecPredictionPrompt(options.spec, row, options.target);
                const prediction = parseSpecPrediction(await options.ask(prompt.system, prompt.user,
                    { role: 'analyst-spec', step: 'spec-prediction', temperature: SPEC_PREDICTION_TEMPERATURE }));
                if (!prediction) { continue; }
                recordBasis(row.id, prediction.basis);
                const predictionSource = basisSource(prediction.basis, options.spec, true);
                const predictionPrior = decisions.get(row.id)!;
                decisions.set(row.id, { ...predictionPrior, row: { ...predictionPrior.row, predictions: [{ ...prediction,
                    basisVerified: verified(prediction.basis), ...(predictionSource ? { basisSource: predictionSource } : {}) }] } });
                const comparison = await compare(item, prediction);
                if (!comparison.parsed || !comparison.actualLiteral) { continue; }
                if (comparison.matchesActual) {
                    const prior = decisions.get(row.id)!;
                    const source = basisSource(prediction.basis, options.spec, true);
                    decisions.set(row.id, { ...prior, row: { ...prior.row, predictions: [{ ...prediction, basisVerified: verified(prediction.basis), ...(source ? { basisSource: source } : {}) }],
                        oracleStatus: 'spec-matched', oracleSource: 'spec-oracle',
                        expected: { ...item.capture.actual!, source: 'spec', confirmedBySpec: false, votes: 1 } } });
                } else { await judge(item, prediction, 'prediction-pairwise'); }
            } catch (error) { failure(error, row.id, 'spec-prediction'); }
        }
        publish();
        return decisions;
    }
    return Object.assign(decide, { report, requestFailures });
}
