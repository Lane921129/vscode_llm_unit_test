/**
 * Host-side reader for python_scripts/case_table_facts.py (case-table-facts-v1).
 */
export const CASE_TABLE_FACTS_VERSION = 'case-table-facts-v1';

export interface CaseTableParameter {
    name: string;
    kind: 'positional_only' | 'positional_or_keyword' | 'var_positional' | 'keyword_only' | 'var_keyword';
    annotation: string | null;
    default: string | null;
}

export interface CaseTableBranch {
    line: number;
    kind: string;
    condition: string;
}

/** `chain` is empty when `patch` itself is the mocked callable; otherwise it walks from the patched root. */
export interface CaseTableDependency {
    name: string;
    patch: string;
    chain: string[];
    create?: boolean;
}

export interface CaseTableFacts {
    version: typeof CASE_TABLE_FACTS_VERSION;
    target: string;
    className: string | null;
    methodKind: 'module' | 'instance' | 'static' | 'class';
    isAsync: boolean;
    signature: string;
    parameters: CaseTableParameter[];
    returns: string | null;
    docstring: string | null;
    comments: string[];
    commentsTruncated: boolean;
    branches: CaseTableBranch[];
    raises: string[];
    dependencies: CaseTableDependency[];
    source: string;
    /** File line number of the def line; `source` starts there. */
    startLine?: number;
    /** Owner class header plus __init__ (or field declarations); row-setup prompt only, never the spec prompt. */
    classContext?: string | null;
}

/** Parse tool stdout; a tool error or malformed shape throws (tool failure, not a model failure). */
export function readCaseTableFacts(stdout: string): CaseTableFacts {
    let value: unknown;
    try { value = JSON.parse(stdout); } catch { throw new Error('case-table-facts-malformed: not JSON'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { throw new Error('case-table-facts-malformed: not an object'); }
    const facts = value as Record<string, unknown>;
    if (facts.version !== CASE_TABLE_FACTS_VERSION) { throw new Error('case-table-facts-malformed: version'); }
    if (typeof facts.error === 'string') { throw new Error(`case-table-facts-failed: ${facts.error}`); }
    const isList = (key: string) => Array.isArray(facts[key]);
    if (typeof facts.target !== 'string' || typeof facts.signature !== 'string' || typeof facts.source !== 'string'
        || !isList('parameters') || !isList('branches') || !isList('raises') || !isList('dependencies')
        || !['module', 'instance', 'static', 'class'].includes(facts.methodKind as string)) {
        throw new Error('case-table-facts-malformed: fields');
    }
    if (facts.startLine !== undefined && !(Number.isInteger(facts.startLine) && (facts.startLine as number) >= 1)) {
        throw new Error('case-table-facts-malformed: startLine');
    }
    if (facts.classContext !== undefined && facts.classContext !== null && typeof facts.classContext !== 'string') {
        throw new Error('case-table-facts-malformed: classContext');
    }
    for (const dependency of facts.dependencies as unknown[]) {
        const item = dependency as Record<string, unknown>;
        if (!item || typeof item.name !== 'string' || typeof item.patch !== 'string' || !Array.isArray(item.chain)
            || !item.chain.every(step => typeof step === 'string')) {
            throw new Error('case-table-facts-malformed: dependency');
        }
    }
    if (facts.comments !== undefined && (!Array.isArray(facts.comments) || !facts.comments.every(item => typeof item === 'string')
        || (facts.comments as string[]).reduce((sum, item) => sum + Array.from(item).length, 0) > 600)) {
        throw new Error('case-table-facts-malformed: comments');
    }
    if (facts.commentsTruncated !== undefined && typeof facts.commentsTruncated !== 'boolean') {
        throw new Error('case-table-facts-malformed: commentsTruncated');
    }
    return { ...value as CaseTableFacts, comments: facts.comments as string[] ?? [], commentsTruncated: facts.commentsTruncated === true };
}
