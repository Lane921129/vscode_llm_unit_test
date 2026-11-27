import { redactCredentialStrings } from '../pipeline/artifactSafety';
import { basisSource, BasisSource, SpecSources } from '../pipeline/caseTable/specSources';

/** Constructed from a sanitized parameter contract, never a target body or a row. */
export interface SpecReferenceInput {
    functionName: string;
    signature: string;
    defaults: { name: string; value: string | null }[];
    specification: Pick<SpecSources, 'docstring' | 'comments' | 'requirements'>;
}
export interface ReferenceRule { id: string; text: string; quote: string; basisSource: BasisSource }
export interface DroppedReferenceRule { id: string | null; reason: 'invalid-rule' | 'quote-not-in-spec' | 'duplicate-id' }
export const SPEC_REFERENCE_SYSTEM = [
    'You write an independent Python reference implementation from authored specification only.',
    'You cannot see the target implementation. Do not infer or invent behavior not explicitly stated in the supplied specification.',
    'Return exactly one JSON object: {"rules":[{"id":"R1","text":"one rule","quote":"verbatim specification passage"}],"code":"def reference(...):\\n    ..."}.',
    'Each rule must quote one passage word for word from a supplied specification source. Include no prose or Markdown fences.',
    'Define reference with the supplied parameter names, kinds and defaults, without decorators or annotations.',
    'For an input whose result is not determined by the specification, raise SpecSilent(). This exception class is supplied by the runtime.',
    'Only implement behavior explicitly supported by your quoted rules. A missing rule is not permission to guess.',
    'Only these standard library modules may be imported: math, re, decimal, fractions, datetime, string, itertools, functools, collections.',
    'No other imports, file or network access, shell commands, reflection, private/dunder attributes, open, eval, exec, compile, __import__, globals or dynamic attribute lookup.',
    'Some unsafe library members are unavailable. Use ordinary arithmetic, literals and public computation helpers.',
    'A nonliteral parameter default marked unknown is not a value you may guess; if needed but omitted, raise SpecSilent().'
].join('\n');

function privateText(value: string): string {
    return String(redactCredentialStrings(value)).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]');
}

/** Explicit field projection is deliberate: structural extra fields cannot reach the role. */
export function getSpecReferencePrompt(input: SpecReferenceInput): { system: string; user: string } {
    const sources = [
        ...(input.specification.docstring ? [{ source: 'docstring', text: input.specification.docstring }] : []),
        ...input.specification.comments.map((text, index) => ({ source: `comment:${index + 1}`, text })),
        ...input.specification.requirements.map(item => ({ source: `requirement:${item.id}`, text: item.text }))
    ];
    return { system: SPEC_REFERENCE_SYSTEM, user: privateText(JSON.stringify({ functionName: input.functionName,
        signature: input.signature, defaults: input.defaults.map(item => ({ name: item.name, value: item.value })), specification: sources }, null, 2)) };
}

export function parseSpecReference(response: string, spec: SpecSources): {
    code: string; rules: ReferenceRule[]; droppedRules: DroppedReferenceRule[]; reason?: string;
} {
    let value: unknown;
    try { value = JSON.parse(response.trim()); } catch { return { code: '', rules: [], droppedRules: [], reason: 'response-malformed' }; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return { code: '', rules: [], droppedRules: [], reason: 'response-malformed' }; }
    const entry = value as Record<string, unknown>;
    if (typeof entry.code !== 'string' || !entry.code.trim() || entry.code.length > 40000 || !Array.isArray(entry.rules) || entry.rules.length > 50) {
        return { code: '', rules: [], droppedRules: [], reason: 'response-malformed' };
    }
    const rules: ReferenceRule[] = [], droppedRules: DroppedReferenceRule[] = [], seen = new Set<string>();
    for (const raw of entry.rules) {
        const rule = raw as Record<string, unknown> | null;
        const id = typeof rule?.id === 'string' ? rule.id : null;
        if (!id || !/^R[1-9]\d*$/.test(id) || typeof rule?.text !== 'string' || !rule.text.trim() || rule.text.length > 2000
            || typeof rule.quote !== 'string' || rule.quote.length > 2000) {
            droppedRules.push({ id, reason: 'invalid-rule' }); continue;
        }
        if (seen.has(id)) { droppedRules.push({ id, reason: 'duplicate-id' }); continue; }
        seen.add(id);
        const source = basisSource(rule.quote, spec, true);
        if (!source) { droppedRules.push({ id, reason: 'quote-not-in-spec' }); continue; }
        rules.push({ id, text: rule.text, quote: rule.quote, basisSource: source });
    }
    return { code: entry.code, rules, droppedRules, ...(!rules.length ? { reason: 'no-valid-rules' } : {}) };
}
