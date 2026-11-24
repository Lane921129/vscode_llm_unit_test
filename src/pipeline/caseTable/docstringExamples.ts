/**
 * Host-side caller for python_scripts/case_docstring_examples.py (PR #22 Stage 2).
 *
 * Extracts doctest and Examples-section calls from the target's docstring into
 * CaseRow entries with origin='docstring-example' and docstringExpected.
 */
import { AnalysisStageError } from '../../utils/executionFailureCategory';
import { pythonToolPath } from '../pythonTools';
import { CaseOutcome, CaseRow, caseRowId, needsSetup, nextCaseRowIndex } from './caseTable';
import { CaseTableFacts } from './caseTableFacts';
import { PythonToolRunner } from './caseVariants';

export const CASE_DOCSTRING_EXAMPLES_REQUEST_VERSION = 'case-docstring-examples-request-v1';
export const CASE_DOCSTRING_EXAMPLES_VERSION = 'case-docstring-examples-v1';

interface RawDocstringExample {
    scenario: string;
    category: 'normal' | 'error';
    args: string;
    kwargs: string;
    expected: CaseOutcome;
}

export async function extractDocstringExamples(options: {
    rows: readonly CaseRow[];
    facts: CaseTableFacts;
    runTool: PythonToolRunner;
    validateRows: (proposed: CaseRow[]) => Promise<CaseRow[]>;
}): Promise<CaseRow[]> {
    const { rows, facts, runTool, validateRows } = options;
    if (!facts.docstring?.trim()) { return []; }
    const request = {
        version: CASE_DOCSTRING_EXAMPLES_REQUEST_VERSION,
        target: facts.target,
        docstring: facts.docstring
    };
    const result = await runTool(pythonToolPath('caseDocstringExamples'), [], JSON.stringify(request));
    let report: { version?: string; error?: string; examples?: RawDocstringExample[] };
    try {
        report = JSON.parse(result.stdout);
    } catch {
        throw new AnalysisStageError('tool', 'docstring-examples', 'Docstring examples extractor returned malformed output.');
    }
    if (result.code !== 0 || report.error || report.version !== CASE_DOCSTRING_EXAMPLES_VERSION || !Array.isArray(report.examples)) {
        throw new AnalysisStageError('tool', 'docstring-examples', report.error || 'Docstring examples extractor failed.');
    }
    const existingKeys = new Set(
        rows.filter(row => !needsSetup(row.call) && row.mocks.length === 0)
            .map(row => `${(row.call as { args: string; kwargs: string }).args}|${(row.call as { args: string; kwargs: string }).kwargs}`)
    );
    let nextIndex = nextCaseRowIndex(rows);
    const proposed: CaseRow[] = [];
    for (const entry of report.examples) {
        const key = `${entry.args}|${entry.kwargs}`;
        if (existingKeys.has(key)) { continue; }
        existingKeys.add(key);
        proposed.push({
            id: caseRowId(nextIndex++),
            origin: 'docstring-example',
            scenario: entry.scenario,
            category: entry.category,
            call: { args: entry.args, kwargs: entry.kwargs },
            mocks: [],
            docstringExpected: entry.expected,
            status: 'proposed'
        });
    }
    return proposed.length ? validateRows(proposed) : [];
}
