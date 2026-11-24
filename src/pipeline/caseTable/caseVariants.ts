/**
 * Host-side caller for python_scripts/case_variants.py (PR #22 Stage 1).
 *
 * Generates common forgotten edge-variant rows programmatically from validated
 * rows and static target facts, then runs them through case_row_validator.
 */
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { pythonToolPath } from '../pythonTools';
import { CaseMock, CaseRow, needsSetup, nextCaseRowIndex } from './caseTable';
import { CaseTableFacts } from './caseTableFacts';

export const CASE_VARIANTS_REQUEST_VERSION = 'case-variants-request-v1';
export const CASE_VARIANTS_VERSION = 'case-variants-v1';
export const EDGE_VARIANTS_LIMIT = 16;
export const EXTENDED_VARIANTS_LIMIT = 24;

export type EdgeVariantsSetting = 'auto' | 'off';
export type ExtendedVariantsSetting = 'auto' | 'off';
export type CallChecksSetting = 'auto' | 'off';
export type StaticChecksSetting = 'auto' | 'off';

interface RawVariantEntry {
    id: string;
    origin: 'variant';
    parentRowId: string;
    operator: string;
    scenario: string;
    category: 'edge-variant';
    args: string;
    kwargs: string;
    mocks: CaseMock[];
}

export interface PythonToolRunner {
    (script: string, args: string[], input?: string): Promise<{ code: number | null; stdout: string; stderr: string }>;
}

export async function generateEdgeVariants(options: {
    rows: readonly CaseRow[];
    facts: CaseTableFacts;
    runTool: PythonToolRunner;
    validateRows: (proposed: CaseRow[]) => Promise<CaseRow[]>;
    extendedVariants?: ExtendedVariantsSetting;
    limit?: number;
}): Promise<CaseRow[]> {
    const { rows, facts, runTool, validateRows, extendedVariants = 'off' } = options;
    const extended = extendedVariants !== 'off';
    const limit = options.limit ?? (extended ? EXTENDED_VARIANTS_LIMIT : EDGE_VARIANTS_LIMIT);
    const serializedRows = rows.map(row => needsSetup(row.call)
        ? { id: row.id, status: row.status, needsSetup: row.call.needsSetup, mocks: row.mocks }
        : { id: row.id, status: row.status, args: row.call.args, kwargs: row.call.kwargs, mocks: row.mocks });
    const request = {
        version: CASE_VARIANTS_REQUEST_VERSION,
        rows: serializedRows,
        facts: { parameters: facts.parameters, branches: facts.branches },
        firstIndex: nextCaseRowIndex(rows),
        extendedVariants: extended,
        limit
    };
    const result = await runTool(pythonToolPath('caseVariants'), [], JSON.stringify(request));
    let report: { version?: string; error?: string; variants?: RawVariantEntry[] };
    try {
        report = JSON.parse(result.stdout);
    } catch {
        throw new AnalysisStageError('tool', 'case-variants', 'Case variants generator returned malformed output.');
    }
    if (result.code !== 0 || report.error || report.version !== CASE_VARIANTS_VERSION || !Array.isArray(report.variants)) {
        throw new AnalysisStageError('tool', 'case-variants', report.error || 'Case variants generator failed.');
    }
    if (!report.variants.length) { return []; }
    const proposed: CaseRow[] = report.variants.map(entry => ({
        id: entry.id,
        origin: 'variant',
        parentRowId: entry.parentRowId,
        operator: entry.operator,
        scenario: entry.scenario,
        category: 'edge-variant',
        call: { args: entry.args, kwargs: entry.kwargs },
        mocks: entry.mocks,
        status: 'proposed'
    }));
    return validateRows(proposed);
}
