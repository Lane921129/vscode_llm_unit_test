import { CaseRow } from './caseTable';
import { PatternFinding } from './bugPatterns';
import { CapturedCase, RowDecision } from './runRowStage';

export interface VerdictPostprocessOptions {
    findings: () => readonly PatternFinding[];
    representationOnly: (expected: NonNullable<CaseRow['expected']>, actual: NonNullable<CaseRow['actual']>) => Promise<boolean>;
}

/** One policy after a source has finished deciding, before its formal method
 * is adopted. The same function covers initial rows, QA and final scans.
 */
export function createVerdictPostprocessor(options: VerdictPostprocessOptions) {
    return async (decision: RowDecision, captured: CapturedCase): Promise<RowDecision> => {
        const row = decision.row;
        if (row.oracleStatus !== 'spec-mismatch') { return decision; }
        const quotes = [
            ...(row.predictions ?? []).filter(item => item.basisVerified).map(item => item.basis),
            ...options.findings().filter(item => item.rowId === row.id && item.decision === 'alternative-supported'
                && (!row.expected || (item.candidateActual.kind === row.expected.kind && item.candidateActual.value === row.expected.value)))
                .flatMap(item => item.votes.filter(vote => vote.basisVerified && vote.supports === 'alternative').map(vote => vote.basis))
        ];
        const exceptions = row.mocks.filter(mock => mock.behavior === 'raise')
            .map(mock => mock.value.trim().split('.').pop()!).filter(name => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name));
        let reason: CaseRow['downgradeReason'];
        if (row.category === 'dependency-failure' && !exceptions.some(name => quotes.some(quote => quote.includes(name)))) {
            reason = 'dependency-failure';
        } else if (row.expected && row.actual && row.expected.kind === 'return' && row.actual.kind === 'return'
            && await options.representationOnly(row.expected, row.actual)) {
            reason = 'representation-only';
        }
        if (!reason) { return decision; }
        return { row: { ...row, oracleStatus: 'needs-review', downgradeReason: reason },
            expectation: { ...captured.capture.actual!, exceptionReference: captured.capture.exception?.reference ?? null } };
    };
}

export function countVerdictDowngrades(rows: readonly CaseRow[]) {
    return { dependencyFailure: rows.filter(row => row.oracleStatus === 'needs-review' && row.downgradeReason === 'dependency-failure').length,
        representationOnly: rows.filter(row => row.oracleStatus === 'needs-review' && row.downgradeReason === 'representation-only').length };
}
