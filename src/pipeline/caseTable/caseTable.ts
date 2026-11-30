/**
 * case-table-v1: the row-per-scenario record shared by v2 roles.
 *
 * Every model role in the v2 pipeline reads or proposes rows; the host parses,
 * validates, captures and grades each row independently, so one broken row
 * never fails its neighbours. See docs/三週改版架構_2026_11_04.md section 3.
 */

import { TestFocus } from '../testFocus';
import type { BasisSource } from './specSources';

export const CASE_TABLE_VERSION = 'case-table-v1';

/** Scenario text doubles as test method name/comment source, so it stays short. */
export const SCENARIO_MAX_LENGTH = 80;

export const CASE_CATEGORIES = ['normal', 'boundary', 'error', 'dependency-failure', 'state', 'edge-variant'] as const;
export type CaseCategory = typeof CASE_CATEGORIES[number];

export const CASE_ORIGINS = ['analyst', 'reviewer', 'quality-analyst', 'variant', 'docstring-example'] as const;
export type CaseOrigin = typeof CASE_ORIGINS[number];
export const SPEC_MISMATCH_SOURCES = ['spec-oracle', 'docstring-example', 'relation', 'unexpected-exception', 'repeat-call', 'argument-mutation', 'pattern-fix', 'relation-pairwise', 'prediction-pairwise', 'user', 'mutant-pairwise', 'scan', 'spec-first'] as const;
export type SpecMismatchSource = typeof SPEC_MISMATCH_SOURCES[number];
export const EXPECTED_SOURCES = ['spec', 'observed'] as const;
export type ExpectedSource = typeof EXPECTED_SOURCES[number];
export const ROW_EXPECTED_SOURCES = ['spec-reference', 'docstring-example', 'observed', 'pairwise'] as const;
export type RowExpectedSource = typeof ROW_EXPECTED_SOURCES[number];
export const OUTCOME_KINDS = ['return', 'raise'] as const;
export type OutcomeKind = typeof OUTCOME_KINDS[number];
export type MockBehavior = OutcomeKind;

export const ORACLE_STATUSES = ['spec-matched', 'spec-mismatch', 'needs-review',
    'prediction-unstable', 'observed-unconfirmed'] as const;
export type OracleStatus = typeof ORACLE_STATUSES[number];

export const CASE_ROW_STATUSES = ['proposed', 'invalid', 'captured', 'capture-failed',
    'test-generated', 'test-passed', 'test-failed'] as const;
export type CaseRowStatus = typeof CASE_ROW_STATUSES[number];

/** Host-side rewrites applied to a row, e.g. `args-wrapped-single` when `(70)` became `(70,)`. */
export const ARGS_WRAPPED_SINGLE = 'args-wrapped-single';

/** One patched dependency: `value` is a Python literal (return) or an exception name (raise). */
export interface CaseMock {
    dependency: string;
    behavior: MockBehavior;
    value: string;
}

/** Literal call (Python tuple/dict source text) or a description the Writer turns into setup. */
export type CaseCall = { args: string; kwargs: string } | { needsSetup: string };

export interface CaseOutcome {
    kind: OutcomeKind;
    value: string;
}
export interface ReferenceOutcome {
    sample: number;
    status: 'return' | 'raise' | 'silent' | 'error';
    value?: string;
    reason?: string;
}
export interface ReferenceRowEvidence {
    status: 'spec-matched' | 'escalate' | 'spec-ambiguous';
    results: ReferenceOutcome[];
    representationOnly: boolean;
}

export interface CasePrediction extends CaseOutcome {
    basis: string;
    basisVerified: boolean;
    basisSource?: BasisSource;
}

export interface CaseExpected extends CaseOutcome {
    source: ExpectedSource;
    confirmedBySpec: boolean;
    preferredBySpec?: boolean;
    votes?: number;
}

export interface CaseRow {
    /** Host-assigned: C1, C2, ... */
    id: string;
    origin: CaseOrigin;
    scenario: string;
    category: CaseCategory;
    call: CaseCall;
    mocks: CaseMock[];
    /** Executed capture expanded a synchronous generator before recording its outcome. */
    materialized?: 'list';
    requirementId?: string;
    /** For origin='variant': parent row id and mutation operator name. */
    parentRowId?: string;
    operator?: string;
    /** Reviewer flags are recorded and never change the usable gate. */
    reviewFlags?: string[];
    predictions?: CasePrediction[];
    docstringExpected?: CaseOutcome;
    actual?: CaseOutcome;
    expected?: CaseExpected;
    oracleStatus?: OracleStatus;
    oracleSource?: SpecMismatchSource;
    /** PR #34: explicit provenance of the row's expected outcome. */
    expectedSource?: RowExpectedSource;
    /** PR #34: per-row capture timeout diagnostics when reason === 'capture-timeout'. */
    timeoutMs?: number;
    elapsedMs?: number;
    downgradeReason?: 'dependency-failure' | 'representation-only';
    specFirst?: ReferenceRowEvidence;
    commentBased?: boolean;
    status: CaseRowStatus;
    /** Reason code when the row is invalid or failed. */
    reason?: string;
    testMethod?: string;
    /** Host normalizations applied to the model's row (kept for reporting). */
    normalizations?: string[];
}

/** Persisted form of case_table.json in each target's result folder. */
export interface CaseTableFile {
    version: typeof CASE_TABLE_VERSION;
    target: string;
    rows: CaseRow[];
    testFocus?: TestFocus;
}

export function isCaseCategory(value: unknown): value is CaseCategory {
    return typeof value === 'string' && (CASE_CATEGORIES as readonly string[]).includes(value);
}

/** Derive the PR #34 expected-value source from a row's oracle/spec-first metadata. */
export function deriveExpectedSource(
    row: Pick<CaseRow, 'origin' | 'status' | 'oracleStatus' | 'oracleSource' | 'specFirst' | 'expectedSource' | 'expected'>
): RowExpectedSource | undefined {
    if (row.expectedSource) { return row.expectedSource; }
    if (row.status === 'invalid' || row.status === 'capture-failed') { return undefined; }
    if (row.origin === 'docstring-example' || row.oracleSource === 'docstring-example') { return 'docstring-example'; }
    if (row.oracleSource === 'spec-first' || row.specFirst?.status === 'spec-matched'
        || (row.specFirst?.status === 'escalate' && row.oracleStatus === 'spec-mismatch')) {
        return 'spec-reference';
    }
    if (row.oracleSource === 'pattern-fix' || row.oracleSource === 'relation-pairwise'
        || row.oracleSource === 'prediction-pairwise' || row.oracleSource === 'mutant-pairwise') {
        return 'pairwise';
    }
    if (row.expected || row.oracleStatus) { return 'observed'; }
    return undefined;
}

export function needsSetup(call: CaseCall): call is { needsSetup: string } {
    return 'needsSetup' in call;
}

export function caseRowId(index: number): string {
    if (!Number.isInteger(index) || index < 1) { throw new Error(`Case row index must be a positive integer: ${index}`); }
    return `C${index}`;
}

/** Next free numeric id so rows from later roles never reuse an existing id. */
export function nextCaseRowIndex(rows: readonly Pick<CaseRow, 'id'>[]): number {
    let highest = 0;
    for (const row of rows) {
        const match = /^C([1-9]\d*)$/.exec(row.id);
        if (match) { highest = Math.max(highest, Number(match[1])); }
    }
    return highest + 1;
}

/** The only status changes section 3.2 allows; every other change is a host bug. */
export const CASE_ROW_TRANSITIONS: Readonly<Record<CaseRowStatus, readonly CaseRowStatus[]>> = {
    'proposed': ['invalid', 'captured', 'capture-failed'],
    'captured': ['test-generated'],
    'test-generated': ['test-passed', 'test-failed'],
    'invalid': [],
    'capture-failed': [],
    'test-passed': [],
    'test-failed': []
};

const FAILURE_STATUSES: ReadonlySet<CaseRowStatus> = new Set<CaseRowStatus>(['invalid', 'capture-failed', 'test-failed']);

/**
 * Return a copy of the row in the next status. Failure statuses require a reason
 * code; other statuses drop any earlier reason. Illegal changes throw.
 */
export function transitionCaseRow(row: CaseRow, next: CaseRowStatus, reason?: string): CaseRow {
    if (!CASE_ROW_TRANSITIONS[row.status].includes(next)) {
        throw new Error(`case-row-transition-invalid: ${row.id} ${row.status} -> ${next}`);
    }
    const { reason: _previous, ...rest } = row;
    if (FAILURE_STATUSES.has(next)) {
        if (!reason || !reason.trim()) { throw new Error(`case-row-transition-reason-required: ${row.id} -> ${next}`); }
        return { ...rest, status: next, reason: reason.trim() };
    }
    return { ...rest, status: next };
}
