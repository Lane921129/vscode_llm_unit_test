import { redactCredentialStrings } from '../pipeline/artifactSafety';
import { basisSource, BasisSource, SpecSources } from '../pipeline/caseTable/specSources';

/** Constructed from a sanitized parameter contract, never a target body or a row. */
export interface SpecReferenceInput {
    functionName: string;
    signature: string;
    defaults: { name: string; value: string | null }[];
    specification: Pick<SpecSources, 'docstring' | 'comments' | 'requirements'>;
}
export interface ReferenceRule { id: string; text: string; quote: string; basisSource: BasisSource; quoteFromText?: boolean }
export interface DroppedReferenceRule {
    id: string | null; reason: 'invalid-rule' | 'quote-not-in-spec' | 'duplicate-id' | 'sensitive-rule';
    quote?: string; text?: string;
}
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

export function privateReferenceText(value: string, knownSecrets: readonly string[] = []): string {
    return String(redactCredentialStrings(value, knownSecrets)).replace(/[^\s<>"'()[\]{},;:]+@[^\s<>"'()[\]{},;:]+\.[^\s<>"'()[\]{},;:]+/gu, '[redacted-email]');
}
function privatePacket(value: unknown, knownSecrets: readonly string[]): unknown {
    if (typeof value === 'string') { return privateReferenceText(value, knownSecrets); }
    if (Array.isArray(value)) { return value.map(item => privatePacket(item, knownSecrets)); }
    if (value && typeof value === 'object') { return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, privatePacket(item, knownSecrets)])); }
    return value;
}

/** Explicit field projection is deliberate: structural extra fields cannot reach the role. */
export function getSpecReferencePrompt(input: SpecReferenceInput, knownSecrets: readonly string[] = []): { system: string; user: string } {
    const sources = [
        ...(input.specification.docstring ? [{ source: 'docstring', text: input.specification.docstring }] : []),
        ...input.specification.comments.map((text, index) => ({ source: `comment:${index + 1}`, text })),
        ...input.specification.requirements.map(item => ({ source: `requirement:${item.id}`, text: item.text }))
    ];
    return { system: SPEC_REFERENCE_SYSTEM, user: JSON.stringify(privatePacket({ functionName: input.functionName,
        signature: input.signature, defaults: input.defaults.map(item => ({ name: item.name, value: item.value })), specification: sources }, knownSecrets), null, 2) };
}

export function parseSpecReference(response: string, spec: SpecSources, knownSecrets: readonly string[] = []): {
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
    const drop = (id: string | null, reason: DroppedReferenceRule['reason'], rule: Record<string, unknown> | null) => {
        droppedRules.push({ id: id === null ? null : privateReferenceText(id, knownSecrets).slice(0, 100), reason,
            ...(typeof rule?.quote === 'string' ? { quote: privateReferenceText(rule.quote, knownSecrets).slice(0, 500) } : {}),
            ...(typeof rule?.text === 'string' ? { text: privateReferenceText(rule.text, knownSecrets).slice(0, 500) } : {}) });
    };
    for (const raw of entry.rules) {
        const rule = raw as Record<string, unknown> | null;
        const id = typeof rule?.id === 'string' ? rule.id : null;
        if (!id || !/^R[1-9]\d*$/.test(id) || typeof rule?.text !== 'string' || !rule.text.trim() || rule.text.length > 2000) {
            drop(id, 'invalid-rule', rule); continue;
        }
        const hasQuote = typeof rule.quote === 'string';
        if (hasQuote && (rule.quote as string).length > 2000) {
            drop(id, 'invalid-rule', rule); continue;
        }
        if (!hasQuote) {
            const textSource = basisSource(rule.text, spec, true);
            if (!textSource) { drop(id, 'invalid-rule', rule); continue; }
            if (seen.has(id)) { drop(id, 'duplicate-id', rule); continue; }
            seen.add(id);
            if (privateReferenceText(rule.text, knownSecrets) !== rule.text) {
                drop(id, 'sensitive-rule', rule); continue;
            }
            rules.push({ id, text: rule.text, quote: rule.text, basisSource: textSource, quoteFromText: true });
            continue;
        }
        if (seen.has(id)) { drop(id, 'duplicate-id', rule); continue; }
        seen.add(id);
        const quote = rule.quote as string;
        const source = basisSource(quote, spec, true);
        if (!source) { drop(id, 'quote-not-in-spec', rule); continue; }
        if (privateReferenceText(quote, knownSecrets) !== quote || privateReferenceText(rule.text, knownSecrets) !== rule.text) {
            drop(id, 'sensitive-rule', rule); continue;
        }
        rules.push({ id, text: rule.text, quote, basisSource: source });
    }
    return { code: entry.code, rules, droppedRules, ...(!rules.length ? { reason: 'no-valid-rules' } : {}) };
}
