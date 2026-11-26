/**
 * Analyst-spec prompt for the v2 spec oracle (architecture 1.3, 3.1, 5).
 *
 * The prompt is blind by construction: it is built only from SpecSources
 * (signature, docstring, annotations, requirements) and the row's scenario and
 * inputs. It never receives the function body, traces, observed outcomes or
 * any "verified" wording; specPromptBlindness.test.ts enforces this.
 */
import { CaseRow, needsSetup } from '../pipeline/caseTable/caseTable';
import { SpecSources } from '../pipeline/caseTable/specSources';

/** Architecture 1.3: each row is predicted independently k = 3 times. */
export const SPEC_PREDICTION_COUNT = 3;
/** User-approved 2026-11-09: spec predictions sample at 0.7 so k answers are independent; other roles keep their settings. */
export const SPEC_PREDICTION_TEMPERATURE = 0.7;

export interface SpecPrediction {
    kind: 'return' | 'raise';
    value: string;
    basis: string;
}

const SYSTEM = [
    'You predict what a Python function should do according to its specification.',
    'You cannot see the implementation. Use only the docstring, type annotations and requirements given.'
].join('\n');

/** Split a literal's top level on `separator`, ignoring separators inside strings and brackets. */
function splitTopLevel(text: string, separator: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let quote: string | undefined;
    let escaped = false;
    let current = '';
    for (const character of text) {
        if (quote) {
            current += character;
            if (escaped) { escaped = false; } else if (character === '\\') { escaped = true; } else if (character === quote) { quote = undefined; }
            continue;
        }
        if (character === "'" || character === '"') { quote = character; }
        else if ('([{'.includes(character)) { depth += 1; }
        else if (')]}'.includes(character)) { depth -= 1; }
        else if (character === separator && depth === 0) { parts.push(current.trim()); current = ''; continue; }
        current += character;
    }
    if (current.trim()) { parts.push(current.trim()); }
    return parts;
}

/** Render a validated tuple/dict literal call as ordinary Python, e.g. `f(70, 1.75)` or `f(1, key='a')`. */
export function formatSpecCall(functionName: string, args: string, kwargs: string): string {
    const trimmedArgs = args.trim();
    const positional = trimmedArgs.startsWith('(') && trimmedArgs.endsWith(')') ? splitTopLevel(trimmedArgs.slice(1, -1), ',') : [trimmedArgs];
    const trimmedKwargs = kwargs.trim();
    const entries = trimmedKwargs.startsWith('{') && trimmedKwargs.endsWith('}') ? splitTopLevel(trimmedKwargs.slice(1, -1), ',') : [];
    const keywords: string[] = [];
    for (const entry of entries) {
        const [key, ...value] = splitTopLevel(entry, ':');
        const name = /^(['"])([A-Za-z_][A-Za-z0-9_]*)\1$/.exec(key ?? '');
        if (!name || !value.length) { return `${functionName}(${[...positional, `**${trimmedKwargs}`].filter(Boolean).join(', ')})`; }
        keywords.push(`${name[2]}=${value.join(':').trim()}`);
    }
    return `${functionName}(${[...positional, ...keywords].filter(Boolean).join(', ')})`;
}

function commentLines(spec: SpecSources): string[] {
    return spec.comments.length ? ['', 'Code comments (written by the developer; they may be outdated, and the docstring and requirements take precedence):',
        ...spec.comments.map(comment => `- ${comment}`)] : [];
}

/** Only the user-approved comment additions; an empty corpus keeps legacy bytes. */
function withComments(text: string, spec: SpecSources): string {
    return spec.comments.length ? text.replace('Use only the docstring, type annotations and requirements given.',
        'Use only the docstring, type annotations, requirements and code comments given.')
        .replace('copy word for word one passage from the docstring or from a single requirement that decides the answer',
            'copy word for word one passage from the docstring, from a single requirement, or from a single code comment that decides the answer') : text;
}

function specLines(spec: SpecSources, row: CaseRow, functionName: string): string[] {
    // User-approved 2026-11-09: no scenario text, only the call, mocks and spec sources.
    const call = needsSetup(row.call) ? [`Inputs: ${row.call.needsSetup}`] : [`Call: ${formatSpecCall(functionName, row.call.args, row.call.kwargs)}`];
    return [
        `Function: ${spec.signature}`,
        '',
        'Docstring:',
        spec.docstring ?? '(none)',
        '',
        'Type annotations:',
        ...(spec.annotations.length || spec.returns
            ? [...spec.annotations.map(item => `- ${item.name}: ${item.annotation}`), ...(spec.returns ? [`- returns: ${spec.returns}`] : [])]
            : ['(none)']),
        '',
        'Requirements:',
        ...(spec.requirements.length ? spec.requirements.map(entry => `${entry.id}: ${entry.text}`) : ['(none)']),
        ...commentLines(spec),
        '',
        ...call,
        'Mocked dependencies:',
        ...(row.mocks.length ? row.mocks.map(mock => `- ${mock.dependency} ${mock.behavior === 'raise' ? 'raises' : 'returns'} ${mock.value}`) : ['(none)'])
    ];
}

const FORMAT = [
    'Answer with one JSON object on one line:',
    '- "expect": "return <Python literal>" or "raise <ExceptionName>"',
    '- "basis": copy word for word one passage from the docstring or from a single requirement that decides the answer; do not reword or combine sentences',
    'Example:',
    '{"expect":"return 10","basis":"Values above high are clamped to high."}'
];

export function getSpecPredictionPrompt(spec: SpecSources, row: CaseRow, functionName: string): { system: string; user: string } {
    return { system: withComments(SYSTEM, spec), user: [...specLines(spec, row, functionName), '', ...FORMAT.map(line => withComments(line, spec)), 'Output only that one JSON line.'].join('\n') };
}

export type PairwiseChoice = 'A' | 'B' | 'either' | 'unspecified';
export interface PairwisePrediction { choice: PairwiseChoice; basis: string }

// User-approved verbatim PR #23 prompt, 2026-11-24. Do not add implementation context.
const PAIRWISE_SYSTEM = 'You judge which of two possible outcomes of a Python function call its specification requires.\n'
    + 'You cannot see the implementation. Use only the docstring, type annotations and requirements given.';
const PAIRWISE_FORMAT = [
    'Which outcome does the specification require?',
    'Answer with one JSON object on one line:',
    '- "choice": "A", "B", "either", or "unspecified"',
    '- "basis": copy word for word one passage from the docstring or from a single requirement that decides the answer (use "" only when choice is "either" or "unspecified"); do not reword or combine sentences',
    'Example:',
    '{"choice":"B","basis":"Values above high are clamped to high."}',
    'Output only that one JSON line.'
];

export function getPairwiseSpecPrompt(spec: SpecSources, row: CaseRow, functionName: string,
    outcomeA: { kind: 'return' | 'raise'; value: string }, outcomeB: { kind: 'return' | 'raise'; value: string }): { system: string; user: string } {
    const lines = specLines(spec, row, functionName);
    // Move the existing call to immediately before the outcomes without changing other roles' prompts.
    const callIndex = lines.length - (row.mocks.length || 1) - 2;
    const [call] = lines.splice(callIndex, 1);
    return { system: withComments(PAIRWISE_SYSTEM, spec), user: [...lines, '', call,
        `Outcome A: ${outcomeA.kind} ${outcomeA.value}`, `Outcome B: ${outcomeB.kind} ${outcomeB.value}`, '', ...PAIRWISE_FORMAT.map(line => withComments(line, spec))].join('\n') };
}

export function parsePairwisePrediction(response: string): PairwisePrediction | null {
    try {
        if (response.trim().includes('\n') || response.trim().includes('\r')) { return null; }
        const value: unknown = JSON.parse(response.trim());
        if (!value || typeof value !== 'object' || Array.isArray(value)) { return null; }
        const record = value as Record<string, unknown>;
        if (Object.keys(record).some(key => key !== 'choice' && key !== 'basis') || typeof record.basis !== 'string'
            || !['A', 'B', 'either', 'unspecified'].includes(String(record.choice))) { return null; }
        if ((record.choice === 'A' || record.choice === 'B') && !record.basis.trim()) { return null; }
        return { choice: record.choice as PairwiseChoice, basis: record.basis };
    } catch { return null; }
}

export type RelationAnswer = 'same' | 'different' | 'unspecified';
export interface RelationPrediction {
    relation: RelationAnswer;
    basis: string;
}

const RELATION_SYSTEM = [
    'You compare two calls to a Python function according to its specification.',
    'You cannot see the implementation. Use only the docstring, type annotations and requirements given.'
].join('\n');

const RELATION_FORMAT = [
    'According to the specification, should the two calls produce the same outcome or different outcomes?',
    'Answer with one JSON object on one line:',
    '- "relation": "same", "different", or "unspecified"',
    '- "basis": copy word for word one passage from the docstring or from a single requirement that decides the answer (use "" only when relation is "unspecified"); do not reword or combine sentences',
    'Example:',
    '{"relation":"same","basis":"Values above high are clamped to high."}'
];

function relationSpecLines(spec: SpecSources, originalRow: CaseRow, variantRow: CaseRow, functionName: string): string[] {
    const origCall = needsSetup(originalRow.call) ? `Inputs: ${originalRow.call.needsSetup}` : `Original call: ${formatSpecCall(functionName, originalRow.call.args, originalRow.call.kwargs)}`;
    const varCall = needsSetup(variantRow.call) ? `Variant inputs: ${variantRow.call.needsSetup}` : `Variant call: ${formatSpecCall(functionName, variantRow.call.args, variantRow.call.kwargs)}`;
    return [
        `Function: ${spec.signature}`,
        '',
        'Docstring:',
        spec.docstring ?? '(none)',
        '',
        'Type annotations:',
        ...(spec.annotations.length || spec.returns
            ? [...spec.annotations.map(item => `- ${item.name}: ${item.annotation}`), ...(spec.returns ? [`- returns: ${spec.returns}`] : [])]
            : ['(none)']),
        '',
        'Requirements:',
        ...(spec.requirements.length ? spec.requirements.map(entry => `${entry.id}: ${entry.text}`) : ['(none)']),
        ...commentLines(spec),
        '',
        origCall,
        varCall,
        'Mocked dependencies:',
        ...(variantRow.mocks.length ? variantRow.mocks.map(mock => `- ${mock.dependency} ${mock.behavior === 'raise' ? 'raises' : 'returns'} ${mock.value}`) : ['(none)'])
    ];
}

export function getRelationPrompt(spec: SpecSources, originalRow: CaseRow, variantRow: CaseRow, functionName: string): { system: string; user: string } {
    return { system: withComments(RELATION_SYSTEM, spec), user: [...relationSpecLines(spec, originalRow, variantRow, functionName), '', ...RELATION_FORMAT.map(line => withComments(line, spec)), 'Output only that one JSON line.'].join('\n') };
}

export type RelationProblem = 'invalid-json' | 'relation-format' | 'basis-empty';
const RELATION_PROBLEMS: Record<RelationProblem, string> = {
    'invalid-json': 'it is not one valid JSON object',
    'relation-format': '"relation" must be "same", "different", or "unspecified"',
    'basis-empty': '"basis" must be non-empty when relation is "same" or "different"'
};

export function diagnoseRelationPrediction(response: string): RelationProblem | null {
    if (parseRelationPrediction(response)) { return null; }
    const line = response.split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith('{'));
    let value: unknown;
    try { value = line ? JSON.parse(line) : undefined; } catch { value = undefined; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return 'invalid-json'; }
    const { relation } = value as Record<string, unknown>;
    if (relation !== 'same' && relation !== 'different' && relation !== 'unspecified') { return 'relation-format'; }
    return 'basis-empty';
}

export function getRelationCorrectionPrompt(spec: SpecSources, originalRow: CaseRow, variantRow: CaseRow, functionName: string, previous: string,
    problem: RelationProblem = diagnoseRelationPrediction(previous) ?? 'invalid-json'): { system: string; user: string } {
    const shown = previous.length > 300 ? previous.slice(0, 300) : previous;
    return { system: withComments(RELATION_SYSTEM, spec), user: [...relationSpecLines(spec, originalRow, variantRow, functionName), '',
        `Your previous answer could not be used: ${shown}`, `Problem: ${RELATION_PROBLEMS[problem]}.`, ...RELATION_FORMAT.map(line => withComments(line, spec)), 'Output only one corrected JSON line.'].join('\n') };
}

export function parseRelationPrediction(response: string): RelationPrediction | null {
    const line = response.split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith('{'));
    if (!line) { return null; }
    let value: unknown;
    try { value = JSON.parse(line); } catch { return null; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return null; }
    const { relation, basis } = value as Record<string, unknown>;
    if (relation !== 'same' && relation !== 'different' && relation !== 'unspecified') { return null; }
    if (typeof basis !== 'string') { return null; }
    if (relation !== 'unspecified' && !basis.trim()) { return null; }
    return { relation, basis: basis.trim() };
}

export type SpecPredictionProblem = 'invalid-json' | 'expect-format' | 'basis-empty';

const SPEC_PROBLEMS: Record<SpecPredictionProblem, string> = {
    'invalid-json': 'it is not one valid JSON object',
    'expect-format': '"expect" does not start with "return" or "raise"',
    'basis-empty': '"basis" is empty'
};

/** Single format correction for an unusable prediction line; the Problem line says why, like the scenario correction. */
export function getSpecPredictionCorrectionPrompt(spec: SpecSources, row: CaseRow, functionName: string, previous: string,
    problem: SpecPredictionProblem = diagnoseSpecPrediction(previous) ?? 'invalid-json'): { system: string; user: string } {
    const shown = previous.length > 300 ? previous.slice(0, 300) : previous;
    return { system: withComments(SYSTEM, spec), user: [...specLines(spec, row, functionName), '', `Your previous answer could not be used: ${shown}`,
        `Problem: ${SPEC_PROBLEMS[problem]}.`, ...FORMAT.map(line => withComments(line, spec)), 'Output only one corrected JSON line.'].join('\n') };
}

/** Why parseSpecPrediction rejected a reply; null when the reply is usable. */
export function diagnoseSpecPrediction(response: string): SpecPredictionProblem | null {
    if (parseSpecPrediction(response)) { return null; }
    const line = response.split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith('{'));
    let value: unknown;
    try { value = line ? JSON.parse(line) : undefined; } catch { value = undefined; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return 'invalid-json'; }
    const { expect, basis } = value as Record<string, unknown>;
    if (typeof expect !== 'string' || !(RAISE.test(expect.trim()) || RETURN.test(expect.trim()))) { return 'expect-format'; }
    return typeof basis === 'string' && basis.trim() ? 'expect-format' : 'basis-empty';
}

const RETURN = /^return\s+([\s\S]+)$/;
const RAISE = /^raise\s+([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)$/;

export function parseSpecPrediction(response: string): SpecPrediction | null {
    const line = response.split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith('{'));
    if (!line) { return null; }
    let value: unknown;
    try { value = JSON.parse(line); } catch { return null; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return null; }
    const { expect, basis } = value as Record<string, unknown>;
    if (typeof expect !== 'string' || typeof basis !== 'string' || !basis.trim()) { return null; }
    const raised = RAISE.exec(expect.trim());
    if (raised) { return { kind: 'raise', value: raised[1], basis: basis.trim() }; }
    const returned = RETURN.exec(expect.trim());
    return returned ? { kind: 'return', value: returned[1].trim(), basis: basis.trim() } : null;
}
