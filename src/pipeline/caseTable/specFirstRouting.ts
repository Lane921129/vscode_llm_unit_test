import { CaseOutcome } from './caseTable';
import { observedExpectation, CapturedCase, RowDecision } from './runRowStage';
import type { PatternFinding } from './bugPatterns';
import type { SpecFirst } from './specFirst';

/** Reference handling precedes legacy judging; ambiguous inputs retain the old route. */
export async function seedReferenceDecisions(reference: SpecFirst | undefined, cases: CapturedCase[], decisions: Map<string, RowDecision>,
    fallback: (item: CapturedCase) => Promise<RowDecision>,
    escalate: (item: CapturedCase, alternative: CaseOutcome) => Promise<void>, markJudged?: (id: string) => void): Promise<void> {
    const assessments = reference?.report.applied && cases.length ? await reference.assess(cases) : new Map();
    for (const item of cases) {
        const assessment = assessments.get(item.row.id);
        if (assessment && reference) {
            item.row = reference.annotate(item, assessment);
            if (assessment.status === 'spec-matched') {
                decisions.set(item.row.id, reference.matched(item, assessment));
                markJudged?.(item.row.id); continue;
            }
            if (assessment.status === 'escalate') {
                const cached = reference.cachedDecision(item);
                if (cached) { decisions.set(item.row.id, cached); markJudged?.(item.row.id); continue; }
                const prior = observedExpectation(item.row, item.capture);
                decisions.set(item.row.id, { ...prior, row: { ...prior.row, oracleSource: 'spec-first',
                    predictions: reference.prediction(assessment.expected!) } });
                markJudged?.(item.row.id);
                await escalate(item, assessment.expected!); continue;
            }
        }
        decisions.set(item.row.id, await fallback(item));
    }
}

/** A resolved reference row needs no new vote. Preserve actual prior votes for
 * exact same-outcome candidate fixes; never manufacture approval or votes.
 */
export function reuseReferenceFinding(reference: SpecFirst | undefined, prior: RowDecision, item: CapturedCase,
    alternative: CaseOutcome, findings: PatternFinding[], source: PatternFinding['source'], metadata: Partial<PatternFinding>): boolean {
    if (!reference?.report.applied || prior.row.oracleSource !== 'spec-first') { return false; }
    if (prior.row.oracleStatus === 'spec-matched') { return true; }
    if (prior.row.oracleStatus !== 'spec-mismatch') { return false; }
    const agreed = findings.find(finding => finding.rowId === item.row.id && finding.source === 'spec-first'
        && finding.decision === 'alternative-supported'
        && finding.candidateActual.kind === alternative.kind && finding.candidateActual.value === alternative.value
        && JSON.stringify(finding.originalActual) === JSON.stringify(item.capture.actual));
    if (agreed) {
        findings.push({ ...metadata, rowId: item.row.id, source, originalActual: item.capture.actual!, candidateActual: alternative,
            votes: agreed.votes.map(vote => ({ ...vote })), observedVotes: agreed.observedVotes, alternativeVotes: agreed.alternativeVotes,
            decision: 'alternative-supported', priorStatus: prior.row.oracleStatus, resultStatus: prior.row.oracleStatus, referenceReuse: true });
    }
    return true;
}
