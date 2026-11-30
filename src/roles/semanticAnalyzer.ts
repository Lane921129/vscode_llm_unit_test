/**
 * semantic_analyzer_prompt.ts
 * Role: Semantic Analyzer
 *
 * Triggered for ALL functions (not just cross-file dependencies).
 * Runs BEFORE test generation to:
 *   1. Integrate selected-function source, AST facts and bounded execution observations
 *   2. Propose dependency and input scenarios for deterministic verification
 *
 * The deterministic dispatcher owns test-rule selection after this role returns.
 */

import { BehaviorObservations, observationsForPrompt } from '../pipeline/evidenceContracts';
import { isolatedResourceSystemRule } from '../prompts/isolatedResourceContext';
import { hasRoleTemplateEcho, hasTemplatePlaceholder } from '../validation/templatePlaceholder';
import { relevantSourceImports } from '../prompts/dependencyMockContract';
import { createPromptContextReferences } from '../prompts/compactWriterContext';
import { CaseRowParseResult, ParseCaseRowsOptions, parseCaseRows as parseCaseRowLines } from '../pipeline/caseTable/caseRowParser';
import { TestFocus } from '../pipeline/testFocus';

// === Type Definitions ===

export interface DependencyBehavior {
    name: string;
    when_caller_passes: string;
    always_returns: string;
    can_raise: string[];
}

export interface UnreachablePath {
    condition: string;
    reason: string;
}

export interface TestInputHint {
    param_name: string;       // 參數名稱, e.g. "measurement"
    strategy: string;         // 策略說明, e.g. "numeric: cover all comparison thresholds"
    boundary_inputs: string[]; // 具體邊界值 repr, e.g. ["40", "55", "70", "85"]
    invalid_inputs: string[]; // 預期引發例外的值, e.g. ["0", "-1", "None", "'abc'"]
    notes: string;            // 額外推導說明, e.g. "division requires a non-zero denominator"
}

export interface TestStrategy {
    approach: string;          // 整體策略說明
    input_hints: TestInputHint[];
    assertion_style: 'assertEqual' | 'assertRaises' | 'mixed';
    mock_needed: boolean;
    key_rules: string[];       // 關鍵規則：LLM 必須遵守
}

export interface SemanticAnalysis {
    dependency_behaviors: DependencyBehavior[];
    unreachable_paths: UnreachablePath[];
    mock_required_for?: { path: string; mock_target: string; example: string }[];
    test_strategy: TestStrategy;     // AI-derived test data strategy for this specific function
}

/** A short initial test plan, not an exhaustive analysis of every source path.
 * Limits constrain new transport output; legacy plans remain readable without
 * truncating source, observations, Python repr or already-recorded guidance. */
export const SEMANTIC_PLAN_LIMITS = Object.freeze({
    approachCharacters: 240,
    inputHints: 2,
    strategyCharacters: 160,
    notesCharacters: 120,
    scalarInputsPerKind: 2,
    scalarCharacters: 80,
    keyRules: 3,
    ruleCharacters: 160,
    dependencyBehaviors: 1,
    unreachablePaths: 1,
    mockUsePoints: 2,
    detailCharacters: 160
});

const planText = (maxLength: number, minLength = 1) => ({ type: 'string', minLength, maxLength });

/** Shared by local Ollama and compatible providers; semantic validation is
 * still performed after decoding and source-bound parameter filtering. */
export const SEMANTIC_PLAN_RESPONSE_SCHEMA: Record<string, unknown> = {
    type: 'object', additionalProperties: false, required: ['test_strategy'],
    properties: {
        test_strategy: {
            type: 'object', additionalProperties: false,
            required: ['approach', 'input_hints', 'assertion_style', 'mock_needed', 'key_rules'],
            properties: {
                approach: planText(SEMANTIC_PLAN_LIMITS.approachCharacters),
                input_hints: {
                    type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.inputHints,
                    items: {
                        type: 'object', additionalProperties: false,
                        required: ['param_name', 'strategy', 'boundary_inputs', 'invalid_inputs', 'notes'],
                        properties: {
                            param_name: planText(160),
                            strategy: planText(SEMANTIC_PLAN_LIMITS.strategyCharacters),
                            boundary_inputs: { type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.scalarInputsPerKind,
                                items: planText(SEMANTIC_PLAN_LIMITS.scalarCharacters) },
                            invalid_inputs: { type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.scalarInputsPerKind,
                                items: planText(SEMANTIC_PLAN_LIMITS.scalarCharacters) },
                            notes: planText(SEMANTIC_PLAN_LIMITS.notesCharacters, 0)
                        }
                    }
                },
                assertion_style: { type: 'string', enum: ['assertEqual', 'assertRaises', 'mixed'] },
                mock_needed: { type: 'boolean' },
                key_rules: { type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.keyRules,
                    items: planText(SEMANTIC_PLAN_LIMITS.ruleCharacters) }
            }
        },
        dependency_behaviors: {
            type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.dependencyBehaviors,
            items: {
                type: 'object', additionalProperties: false,
                required: ['name', 'when_caller_passes', 'always_returns', 'can_raise'],
                properties: {
                    name: planText(160),
                    when_caller_passes: planText(SEMANTIC_PLAN_LIMITS.detailCharacters),
                    always_returns: planText(SEMANTIC_PLAN_LIMITS.detailCharacters),
                    can_raise: { type: 'array', maxItems: 2, items: planText(160) }
                }
            }
        },
        unreachable_paths: {
            type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.unreachablePaths,
            items: {
                type: 'object', additionalProperties: false, required: ['condition', 'reason'],
                properties: { condition: planText(SEMANTIC_PLAN_LIMITS.detailCharacters),
                    reason: planText(SEMANTIC_PLAN_LIMITS.detailCharacters) }
            }
        },
        mock_required_for: {
            type: 'array', maxItems: SEMANTIC_PLAN_LIMITS.mockUsePoints,
            items: {
                type: 'object', additionalProperties: false, required: ['path', 'mock_target', 'example'],
                properties: { path: planText(SEMANTIC_PLAN_LIMITS.detailCharacters), mock_target: planText(160),
                    example: planText(SEMANTIC_PLAN_LIMITS.detailCharacters) }
            }
        }
    }
};

export interface DependencyEvidenceForPrompt {
    name: string;
    code: string;
    sourceHash?: string;
    observations?: BehaviorObservations;
}

/** Static and executed evidence supplied to the Semantic Analyzer. */
export interface AnalysisEvidenceV2 {
    schemaVersion: 'analysis-evidence-v2';
    target: {
        moduleName: string;
        functionName: string;
        source: string;
        sourceHash: string;
    };
    astFacts?: SemanticAstSetupContext;
    callSites: Array<{ caller_func: string; call_expr: string }>;
    dependencies: DependencyEvidenceForPrompt[];
    initialTargetObservations?: BehaviorObservations;
}

/** A bounded AST setup view.  These are source facts, not execution oracles. */
export interface SemanticAstSetupContext {
    /** Complete selected source, when available; absence disables import filtering. */
    code?: string;
    callerContexts?: unknown[];
    dependency_fixture_contract?: unknown;
    /** Selected callable parameters from AST, never dependency parameters. */
    args?: string[];
    file_imports?: Array<{ kind?: string; module?: string; level?: number; name?: string | null; alias?: string | null; bound_name?: string }>;
    referenced_globals?: Array<{ name?: string; code?: string }>;
    class_name?: string | null;
    method_kind?: 'module' | 'instance' | 'static' | 'class' | 'property';
    property_context?: unknown;
    class_context?: {
        name?: string;
        bases?: string[];
        class_attrs?: Array<{ name?: string; code?: string }>;
        init?: {
            signature?: Array<{ name?: string; kind?: string; annotation?: string | null; default?: string | null; required?: boolean }>;
            assigns?: Array<{ name?: string; code?: string }>;
        };
        effective_init?: {
            defined_on?: string;
            signature?: Array<{ name?: string; kind?: string; annotation?: string | null; default?: string | null; required?: boolean }>;
            assigns?: Array<{ name?: string; code?: string }>;
        };
        inherited_context?: Array<{
            name?: string;
            class_attrs?: Array<{ name?: string; code?: string }>;
            init?: {
                signature?: Array<{ name?: string; kind?: string; annotation?: string | null; default?: string | null; required?: boolean }>;
                assigns?: Array<{ name?: string; code?: string }>;
            };
        }>;
    } | null;
}

export function formatVerifiedTargetObservations(
    _targetName: string,
    observations?: BehaviorObservations
): string {
    if (!observations) {return '';}
    return '=== VERIFIED TARGET EXECUTION OBSERVATIONS ===\n'
        + JSON.stringify(observationsForPrompt(observations))
        + '\nExact call/setup only. Blocked, load-error, truncated or unassertable records are diagnostics, never target exceptions or assertions.\n\n';
}

function formatVerifiedDependencyFacts(dependencies: DependencyEvidenceForPrompt[]): string {
    const traced = dependencies.flatMap((dependency, index) => dependency.observations ? [{ dependencyIndex: index + 1,
        name: dependency.name, sourceHash: dependency.sourceHash, observations: observationsForPrompt(dependency.observations) }] : []);
    if (traced.length === 0) {
        return '';
    }

    return '=== VERIFIED DEPENDENCY EXECUTION FACTS ===\n'
        + JSON.stringify(traced)
        + '\nExact call/setup only; diagnostics and unassertable records are not oracles. Dependency results are not target results.\n\n';
}

function formatAstSetupContext(context?: SemanticAstSetupContext): string {
    if (!context) {return '';}
    const lines: string[] = [];
    const targetParameters = (context.args || []).filter(name => typeof name === 'string');
    if (targetParameters.length > 0) {
        lines.push(`Target function parameters: ${targetParameters.join(', ')}.`);
    } else if (Array.isArray(context.args)) {
        lines.push('Target function parameters: none.');
    }
    const imports = relevantSourceImports(context);
    if (imports.length > 0) {
        lines.push('Imports available in the target module:');
        for (const item of imports) {
            const dots = '.'.repeat(item.level || 0);
            if (item.kind === 'import') {
                lines.push(`  - import ${item.module || item.bound_name || '?'}${item.alias ? ` as ${item.alias}` : ''}`);
            } else {
                lines.push(`  - from ${dots}${item.module || ''} import ${item.name || '*'}${item.alias ? ` as ${item.alias}` : ''}`);
            }
        }
    }
    const globals = (context.referenced_globals || []).filter(item => item.name && item.code);
    if (globals.length > 0) {
        lines.push('Referenced module globals (source definitions):');
        for (const item of globals) {
            lines.push(`  - ${item.code}`);
        }
    }
    if (context.class_context) {
        const classInfo = context.class_context;
        lines.push(`Target binding: ${context.method_kind || 'unknown'} member of ${context.class_name || classInfo.name || 'class'}.`);
        if (classInfo.bases?.length) {
            lines.push(`Class bases: ${classInfo.bases.join(', ')}`);
        }
        if (classInfo.class_attrs?.length) {
            lines.push('Class attributes (source setup): ' + JSON.stringify(classInfo.class_attrs));
        }
        const signature = classInfo.init?.signature || [];
        if (signature.length > 0) {
            lines.push('Constructor parameters: ' + signature.map(param =>
                `${param.name || '?'}${param.annotation ? `: ${param.annotation}` : ''} (${param.required ? 'required' : `default ${param.default ?? 'unknown'}`})${param.kind ? ` [${param.kind}]` : ''}`
            ).join(', '));
        }
        const assigns = (classInfo.init?.assigns || []).filter(item => item.code);
        if (assigns.length > 0) {
            lines.push('Constructor assignments (source setup):');
            for (const item of assigns) {
                lines.push(`  - ${item.code}`);
            }
        }
        const effectiveInit = classInfo.effective_init;
        if (effectiveInit?.defined_on && effectiveInit.defined_on !== (context.class_name || classInfo.name)) {
            const inheritedSignature = effectiveInit.signature || [];
            lines.push(`Inherited constructor source: ${effectiveInit.defined_on}.`);
            if (inheritedSignature.length > 0) {
                lines.push('Inherited constructor parameters: ' + inheritedSignature.map(param =>
                    `${param.name || '?'}${param.annotation ? `: ${param.annotation}` : ''} (${param.required ? 'required' : `default ${param.default ?? 'unknown'}`})${param.kind ? ` [${param.kind}]` : ''}`
                ).join(', '));
            }
            const inheritedAssigns = (effectiveInit.assigns || []).filter(item => item.code);
            if (inheritedAssigns.length > 0) {
                lines.push('Inherited constructor assignments (source setup):');
                for (const item of inheritedAssigns) {
                    lines.push(`  - ${item.code}`);
                }
            }
        }
        if (classInfo.inherited_context?.length) {
            lines.push('Inherited setup (source only): ' + JSON.stringify(classInfo.inherited_context));
        }
    }
    if (context.property_context) {
        lines.push('Property setup (source only): ' + JSON.stringify(context.property_context));
    }
    return lines.length > 0
        ? `=== MODULE AND CLASS SETUP CONTEXT ===\n${lines.join('\n')}\nThis is source/setup context only. It does not prove a return value, exception, or external side effect.\n\n`
        : '';
}

// === System Prompt ===

export function getSemanticAnalyzerSystemPrompt(_legacyRuleSummary?: string): string {
    return `You are a Python code analyst. Plan one initial unittest scenario; the runner selects rules and executes probes. Do not write tests or classify equivalent mutants.
Return JSON only: one object, no Markdown or prose. A meaningful test_strategy is required, including for zero-parameter functions, with approach and these fields:
- approach: source-specific action, at most ${SEMANTIC_PLAN_LIMITS.approachCharacters} characters.
- input_hints: at most ${SEMANTIC_PLAN_LIMITS.inputHints}; each has param_name, strategy (max ${SEMANTIC_PLAN_LIMITS.strategyCharacters} chars), boundary_inputs and invalid_inputs (each max ${SEMANTIC_PLAN_LIMITS.scalarInputsPerKind} scalar Python literal strings, ${SEMANTIC_PLAN_LIMITS.scalarCharacters} chars each), notes (max ${SEMANTIC_PLAN_LIMITS.notesCharacters} chars; empty if unnecessary).
- assertion_style: assertEqual/assertRaises/mixed; mock_needed: boolean; key_rules: at most ${SEMANTIC_PLAN_LIMITS.keyRules} concrete actions, max ${SEMANTIC_PLAN_LIMITS.ruleCharacters} chars each.
Optional arrays, empty/omitted if unnecessary: dependency_behaviors (max ${SEMANTIC_PLAN_LIMITS.dependencyBehaviors}: name, when_caller_passes, always_returns as exact verified Python repr, can_raise as max 2 exact names); unreachable_paths (max ${SEMANTIC_PLAN_LIMITS.unreachablePaths}: condition, reason); mock_required_for (max ${SEMANTIC_PLAN_LIMITS.mockUsePoints}: path, mock_target at source use-point, example as short action, not code).
Optional item text: max ${SEMANTIC_PLAN_LIMITS.detailCharacters} chars per field. Omit suggestions whose exact repr/literal cannot fit; never truncate or alter evidence. No placeholders or field-description copies. Later scenarios belong to the measured quality loop.
Evidence rules:
- Source, annotations, setup and caller sites guide bindings/inputs, not output/exception proof. Hints use selected target parameters; never name dependency parameters or dependency return keys.
- Controlled observations support only their exact call and constructor/setup. Preserve Python repr. Blocked/load-error, mutated, truncated, incomplete or unassertable records are diagnostics, not target exceptions or expected values; snapshots stay artifact-only.
- Without verified dependency observations, leave dependency_behaviors empty. Dependency results are not target results. Unreachable paths and mock suggestions remain hypotheses; never omit tests on that basis or patch the target/class. With no dependencies, keep all three dependency/path arrays empty.
- Boundaries follow source conditions; emit only scalar Python literals (None, bool, finite number, quoted string), never calls/expressions/collections. They are never an output oracle by themselves; invalid_inputs does not prove an exception.
- No direct network, file I/O, shell, dynamic execution or shared SQLite. External behavior needs explicit use-point mocks or host-declared isolated resources.${isolatedResourceSystemRule()}
`;
}

// === User Prompt ===

export function getSemanticAnalyzerUserPrompt(
    evidence: AnalysisEvidenceV2
): string {
    const dependencies = evidence.dependencies || [];
    const callSites = evidence.callSites || [];
    const references = createPromptContextReferences();
    references.source(evidence.target.source, 'TARGET FUNCTION SOURCE CODE');
    let prompt = '=== ANALYSIS EVIDENCE V2 ===\n';
    prompt += `Target: ${evidence.target.moduleName}.${evidence.target.functionName}\n`;
    prompt += `Source hash: ${evidence.target.sourceHash}\n\n`;
    prompt += '=== TARGET FUNCTION SOURCE CODE ===\n```python\n' + evidence.target.source + '\n```\n\n';

    prompt += formatAstSetupContext(evidence.astFacts);
    prompt += formatVerifiedTargetObservations(
        evidence.target.functionName,
        evidence.initialTargetObservations
    );

    if (dependencies.length > 0) {
        prompt += '=== DEPENDENCY SOURCE CODE ===\n';
        for (const [index, dep] of dependencies.entries()) {
            const source = references.source(dep.code, `DEPENDENCY ${index + 1} SOURCE CODE`);
            prompt += `DEPENDENCY ${index + 1} SOURCE CODE\n# Dependency: ` + dep.name
                + (dep.sourceHash ? '\n# Source hash: ' + dep.sourceHash : '') + '\n'
                + (typeof source === 'string' ? '```python\n' + source + '\n```\n' : JSON.stringify(source) + '\n');
        }
        prompt += '\n';
    }

    prompt += formatVerifiedDependencyFacts(dependencies);
    if (references.note()) { prompt += references.note() + '\n\n'; }

    if (callSites.length > 0) {
        prompt += '=== TARGET CALL SITES (INPUT CANDIDATES ONLY) ===\n';
        for (const cs of callSites) {
            prompt += '  In ' + cs.caller_func + ': ' + cs.call_expr + '\n';
        }
        prompt += '\n';
    }

    prompt += 'Analyze this evidence using the role contract. Do not repeat source, observations or schema.';

    return prompt;
}

// === Response Parser ===

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const semanticTopLevelFields = new Set([
    'dependency_behaviors',
    'unreachable_paths',
    'mock_required_for',
    'test_strategy'
]);

/**
 * A syntactically valid but unrelated JSON object is not an Analyzer result.
 * Reject it instead of treating a provider error envelope or chat metadata
 * as a completed analysis plan.
 */
function hasSemanticAnalysisShape(value: unknown): value is Record<string, unknown> {
    return isRecord(value) && Object.keys(value).some(key => semanticTopLevelFields.has(key));
}

function meaningfulText(value: unknown): string | undefined {
    if (typeof value !== 'string') {return undefined;}
    const text = value.trim();
    if (!text || text === '...' || /^<[^>]+>$/.test(text)) {return undefined;}
    return text;
}

function meaningfulStrategyText(value: unknown): string | undefined {
    const text = meaningfulText(value);
    // A strategy may discuss a quoted XML/HTML input. Check scaffolding outside
    // literals, keeping the original plan text and scalar spellings unchanged.
    const unquoted = text?.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '[literal]');
    return text && unquoted !== undefined && !hasTemplatePlaceholder(unquoted) && !hasRoleTemplateEcho(text) ? text : undefined;
}

function meaningfulTextList(value: unknown): string[] {
    return Array.isArray(value)
        ? value.map(meaningfulText).filter((item): item is string => Boolean(item))
        : [];
}

function normalizeSemanticAnalysis(value: unknown): SemanticAnalysis | null {
    if (!hasSemanticAnalysisShape(value)) {return null;}
    const dependency_behaviors = (Array.isArray(value.dependency_behaviors) ? value.dependency_behaviors : [])
        .map(item => {
            if (!isRecord(item)) {return undefined;}
            const name = meaningfulText(item.name);
            const when_caller_passes = meaningfulText(item.when_caller_passes);
            const always_returns = meaningfulText(item.always_returns);
            const can_raise = meaningfulTextList(item.can_raise);
            return name && when_caller_passes && always_returns
                ? { name, when_caller_passes, always_returns, can_raise }
                : undefined;
        }).filter((item): item is DependencyBehavior => Boolean(item));
    const unreachable_paths = (Array.isArray(value.unreachable_paths) ? value.unreachable_paths : [])
        .map(item => isRecord(item) ? {
            condition: meaningfulText(item.condition), reason: meaningfulText(item.reason)
        } : undefined)
        .filter((item): item is { condition: string; reason: string } => Boolean(item?.condition && item.reason));
    const mock_required_for = (Array.isArray(value.mock_required_for) ? value.mock_required_for : [])
        .map(item => isRecord(item) ? {
            path: meaningfulText(item.path), mock_target: meaningfulText(item.mock_target), example: meaningfulText(item.example)
        } : undefined)
        .filter((item): item is { path: string; mock_target: string; example: string } =>
            Boolean(item?.path && item.mock_target && item.example));
    const rawStrategy = isRecord(value.test_strategy) ? value.test_strategy : {};
    const input_hints = (Array.isArray(rawStrategy.input_hints) ? rawStrategy.input_hints : [])
        .map(item => {
            if (!isRecord(item)) {return undefined;}
            const param_name = meaningfulText(item.param_name);
            const strategy = meaningfulStrategyText(item.strategy);
            if (!param_name || !strategy) {return undefined;}
            return {
                param_name,
                strategy,
                boundary_inputs: meaningfulTextList(item.boundary_inputs),
                invalid_inputs: meaningfulTextList(item.invalid_inputs),
                notes: meaningfulText(item.notes) || ''
            };
        }).filter((item): item is TestInputHint => Boolean(item));
    const assertion_style = rawStrategy.assertion_style === 'assertEqual' || rawStrategy.assertion_style === 'assertRaises' || rawStrategy.assertion_style === 'mixed'
        ? rawStrategy.assertion_style
        : 'mixed';
    const approach = meaningfulStrategyText(rawStrategy.approach) || '';
    const key_rules = meaningfulTextList(rawStrategy.key_rules).filter(rule => Boolean(meaningfulStrategyText(rule)));
    // An HTTP-successful object or empty dependency list is not a plan. Keep
    // compatibility normalization only when some actual strategy survives it.
    if (!approach && input_hints.length === 0 && key_rules.length === 0) { return null; }

    return {
        dependency_behaviors,
        unreachable_paths,
        mock_required_for,
        test_strategy: {
            approach,
            input_hints,
            assertion_style,
            mock_needed: rawStrategy.mock_needed === true,
            key_rules
        }
    };
}

export const SEMANTIC_ANALYSIS_REJECTION_CODES = [
    'empty-response', 'invalid-json', 'invalid-envelope', 'unrelated-json', 'schema-envelope',
    'missing-test-strategy', 'invalid-test-strategy', 'empty-test-strategy', 'template-only-strategy',
    'no-usable-strategy', 'target-parameter-mismatch'
] as const;
export type SemanticAnalysisRejectionCode = typeof SEMANTIC_ANALYSIS_REJECTION_CODES[number];
type SemanticJsonType = 'missing' | 'unparsed' | 'null' | 'object' | 'array' | 'string' | 'number' | 'boolean';
type SemanticResponseFormat = 'empty' | 'json' | 'json-fence' | 'embedded-json' | 'unparsed';

/** Counts and fixed labels only: never provider values, arbitrary keys, or parse-error messages. */
export interface SemanticResponseShape {
    format: SemanticResponseFormat;
    jsonType: SemanticJsonType;
    topLevelKeyCount: number;
    semanticKeyCount: number;
    schemaKeywordCount: number;
    strategyType: SemanticJsonType;
    strategyKeyCount: number;
    inputHintCount: number;
    usableInputHintCount: number;
    keyRuleCount: number;
    usableKeyRuleCount: number;
    strategyTextCount: number;
    placeholderStrategyTextCount: number;
}

export interface SemanticAnalysisDiagnostic {
    version: 'semantic-response-diagnostics-v1';
    reasonCode: SemanticAnalysisRejectionCode | 'accepted';
    responseShape: SemanticResponseShape;
}

function semanticJsonType(value: unknown): SemanticJsonType {
    if (value === undefined) { return 'missing'; }
    if (value === null) { return 'null'; }
    if (Array.isArray(value)) { return 'array'; }
    return typeof value as SemanticJsonType;
}

/** Keep the existing direct/fenced/embedded JSON acceptance order unchanged. */
function decodeSemanticResponse(llmResponse: string): { value?: unknown; format: SemanticResponseFormat } {
    const trimmed = llmResponse.trim();
    if (!trimmed) { return { format: 'empty' }; }
    if (trimmed.startsWith('{')) {
        try {
            return { value: JSON.parse(trimmed), format: 'json' };
        } catch {
            // trimmed parse failed; proceed to code block or regex match
        }
    }
    const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlockMatch) {
        try {
            return { value: JSON.parse(codeBlockMatch[1].trim()), format: 'json-fence' };
        } catch {
            // proceed to json match
        }
    }
    const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
        try {
            return { value: JSON.parse(jsonMatch[0]), format: 'embedded-json' };
        } catch {
            // all parse attempts failed
        }
    }
    // Non-object JSON is still rejected; decoding it only improves safe shape diagnostics.
    try { return { value: JSON.parse(trimmed), format: 'json' }; }
    catch { return { format: 'unparsed' }; }
}

export function parseSemanticAnalysisDetailed(llmResponse: string): {
    analysis: SemanticAnalysis | null; diagnostic: SemanticAnalysisDiagnostic;
} {
    const decoded = decodeSemanticResponse(llmResponse);
    const value = decoded.value;
    const record = isRecord(value) ? value : {};
    const strategy = isRecord(record.test_strategy) ? record.test_strategy : {};
    const hints = Array.isArray(strategy.input_hints) ? strategy.input_hints : [];
    const rules = Array.isArray(strategy.key_rules) ? strategy.key_rules : [];
    const strategyTexts = [strategy.approach, ...hints.map(item => isRecord(item) ? item.strategy : undefined), ...rules]
        .filter((text): text is string => typeof text === 'string' && Boolean(text.trim()));
    const shape: SemanticResponseShape = {
        format: decoded.format,
        jsonType: decoded.format === 'empty' || decoded.format === 'unparsed' ? 'unparsed' : semanticJsonType(value),
        topLevelKeyCount: Object.keys(record).length,
        semanticKeyCount: Object.keys(record).filter(key => semanticTopLevelFields.has(key)).length,
        schemaKeywordCount: ['$schema', 'type', 'properties', 'required', 'additionalProperties', 'items']
            .filter(key => Object.hasOwn(record, key)).length,
        strategyType: semanticJsonType(record.test_strategy),
        strategyKeyCount: Object.keys(strategy).length,
        inputHintCount: hints.length,
        usableInputHintCount: hints.filter(item => isRecord(item)
            && meaningfulText(item.param_name) && meaningfulStrategyText(item.strategy)).length,
        keyRuleCount: rules.length,
        usableKeyRuleCount: rules.filter(rule => Boolean(meaningfulStrategyText(rule))).length,
        strategyTextCount: strategyTexts.length,
        placeholderStrategyTextCount: strategyTexts.filter(text => !meaningfulStrategyText(text)).length
    };
    const analysis = normalizeSemanticAnalysis(value);
    let reasonCode: SemanticAnalysisDiagnostic['reasonCode'];
    if (analysis) { reasonCode = 'accepted'; }
    else if (decoded.format === 'empty') { reasonCode = 'empty-response'; }
    else if (decoded.format === 'unparsed') { reasonCode = 'invalid-json'; }
    else if (!isRecord(value)) { reasonCode = 'invalid-envelope'; }
    else if (!shape.semanticKeyCount) { reasonCode = shape.schemaKeywordCount ? 'schema-envelope' : 'unrelated-json'; }
    else if (!Object.hasOwn(record, 'test_strategy')) { reasonCode = 'missing-test-strategy'; }
    else if (!isRecord(record.test_strategy)) { reasonCode = 'invalid-test-strategy'; }
    else if (shape.strategyTextCount > 0 && shape.placeholderStrategyTextCount === shape.strategyTextCount) {
        reasonCode = 'template-only-strategy';
    } else if (!Object.keys(strategy).length || (strategy.approach === undefined || strategy.approach === '')
        && !hints.length && !rules.length) { reasonCode = 'empty-test-strategy'; }
    else { reasonCode = 'no-usable-strategy'; }
    return { analysis, diagnostic: { version: 'semantic-response-diagnostics-v1', reasonCode, responseShape: shape } };
}

export function parseSemanticAnalysis(llmResponse: string): SemanticAnalysis | null {
    return parseSemanticAnalysisDetailed(llmResponse).analysis;
}

/**
 * Semantic input hints are model suggestions, while the selected target
 * signature is an AST fact. Keep only hints whose names can actually be
 * supplied to the target; this prevents dependency arguments from reaching
 * Writer prompts as misleading candidate kwargs.
 */
export function restrictSemanticInputHintsToTargetParameters(
    analysis: SemanticAnalysis,
    targetParameters: readonly string[] | undefined
): SemanticAnalysis {
    if (!targetParameters) {
        return analysis;
    }
    const allowed = new Set(targetParameters.filter(name => typeof name === 'string'));
    return {
        ...analysis,
        test_strategy: {
            ...analysis.test_strategy,
            input_hints: analysis.test_strategy.input_hints.filter(hint => allowed.has(hint.param_name))
        }
    };
}

/** Check again after source-bound filtering, which may remove every model hint. */
export function hasMeaningfulSemanticStrategy(analysis: SemanticAnalysis): boolean {
    const strategy = analysis.test_strategy;
    return Boolean(meaningfulStrategyText(strategy.approach)
        || strategy.input_hints.some(hint => meaningfulText(hint.param_name) && meaningfulStrategyText(hint.strategy))
        || strategy.key_rules.some(rule => meaningfulStrategyText(rule)));
}

export function formatSemanticContextForPrompt(
    analysis: SemanticAnalysis,
    dependencies: DependencyEvidenceForPrompt[] = []
): string {
    let out = '=== SEMANTIC GUIDANCE ===\n';
    out += 'Use verified execution facts and source code as evidence. Model-generated strategies are guidance, not proof.\n';
    out += formatVerifiedDependencyFacts(dependencies);

    if (analysis.dependency_behaviors.length > 0) {
        out += '\nUnverified dependency-return claims were omitted. Use dependency source, verified facts, or mock.patch instead.\n';
    }

    out += '\n=== CANDIDATE PATH GUIDANCE ===\n';
    if (analysis.unreachable_paths.length > 0) {
        out += '\nCandidate unreachable paths (verify against source or executed observations; do not omit a test solely because of this suggestion):\n';
        for (const up of analysis.unreachable_paths) {
            out += '  X "' + up.condition + '" -- ' + up.reason + '\n';
        }
    }

    if (analysis.mock_required_for && analysis.mock_required_for.length > 0) {
        out += '\nCandidate paths that may require mock.patch (verify target and use point):\n';
        for (const mrf of analysis.mock_required_for) {
            out += '  [mock] Path: ' + mrf.path + '\n';
            out += '         Patch target: ' + mrf.mock_target + '\n';
            out += '         Example: ' + mrf.example + '\n';
        }
    }

    // === AI 推導的測資策略 ===
    const ts = analysis.test_strategy;
    if (ts) {
        out += '\n=== TEST DATA STRATEGY (AI-derived, validate against source before use) ===\n';
        out += 'Overall approach: ' + ts.approach + '\n';

        if (ts.key_rules && ts.key_rules.length > 0) {
            const meaningfulRules = ts.key_rules.filter(r => r && !r.startsWith('<'));
            if (meaningfulRules.length > 0) {
                out += '\nAdditional Rules:\n';
                for (const rule of meaningfulRules) {
                    out += '  ! ' + rule + '\n';
                }
            }
        }

        if (ts.input_hints && ts.input_hints.length > 0) {
            out += '\nInput Boundary Candidates (use only when supported by source or verified execution):\n';
            for (const hint of ts.input_hints) {
                out += '  Param "' + hint.param_name + '": ' + hint.strategy + '\n';
                if (hint.boundary_inputs.length > 0) {
                    out += '    Candidate normal inputs: [' + hint.boundary_inputs.join(', ') + ']\n';
                }
                if (hint.invalid_inputs.length > 0) {
                    out += '    Candidate exception inputs (assertRaises requires an explicit source raise or verified error): [' + hint.invalid_inputs.join(', ') + ']\n';
                }
                if (hint.notes) {
                    out += '    Note: ' + hint.notes + '\n';
                }
            }
        }

        out += '\nAssertion style: ' + ts.assertion_style + '\n';
        if (ts.mock_needed) {
            out += isolatedResourceSystemRule() ? 'Analyst suggests mocks for external dependencies; verify each against host-declared isolated resources and the actual dependency use point.\n' : 'Mock required: YES — use unittest.mock.patch for external dependencies\n';
        }
    }

    return out + '\n';
}

/**
 * 建立只負責函式分析與測試情境的提示詞
 * 測試生成規則由 pipeline/testRuleDispatcher 決定，不向模型提供規則目錄
 */
export function buildSemanticAnalyzerSystemPrompt(): string {
    return getSemanticAnalyzerSystemPrompt();
}

// === v2 case table: Analyst-scenario (llmUnitTest.pipelineVersion = "v2-case-table" only) ===
// The v1 prompts above are unchanged. Full prompt text is listed in docs/v2_提示詞_待審.md.

/** Architecture section 4 row 3: at most eight scenario rows per target. */
export const CASE_SCENARIO_ROW_LIMIT = 8;

export interface CaseScenarioPromptFacts {
    signature: string;
    className: string | null;
    methodKind: 'module' | 'instance' | 'static' | 'class';
    isAsync: boolean;
    docstring: string | null;
    branches: readonly { line: number; kind: string; condition: string }[];
    raises: readonly string[];
    dependencies: readonly { name: string }[];
    source: string;
    parameters?: readonly { annotation: string | null; default: string | null }[];
}

export interface CaseScenarioRequirement {
    id: string;
    text: string;
}

export interface RolePrompt {
    system: string;
    user: string;
}

const CASE_SCENARIO_SYSTEM_PROMPT = [
    'You are the test-scenario Analyst for one Python function.',
    'Your only task is to list distinct test scenarios: normal inputs, the boundaries of every branch condition,',
    'invalid inputs, dependency failures and state changes.',
    'Do not write test code. Do not predict or state the expected result.'
].join('\n');

const CASE_ROW_FORMAT_LINES = [
    'Each line is one JSON object with exactly these keys:',
    '- "scenario": what the case checks, at most 80 characters',
    '- "category": one of normal, boundary, error, dependency-failure, state',
    '- "args": a Python tuple literal of the positional arguments, e.g. "(1, \'a\')"; write a single argument as "(x,)";'
        + ' write "<needs-setup: what must be built>" when an argument cannot be written as a literal',
    '- "kwargs": a Python dict literal of keyword arguments, e.g. "{\'k\': \'v\'}"; "{}" when there are none',
    '- "mocks": "" or entries "name -> literal" or "name -> raise ExceptionName", separated by ";"',
    '- "requirement": a requirement id from the list, or ""'
];

const CASE_SCENARIO_EXAMPLE = '{"scenario":"value equal to the upper limit","category":"boundary","args":"(10, 0, 10)",'
    + '"kwargs":"{}","mocks":"","requirement":""}';

export type CaseTargetDescription = Pick<CaseScenarioPromptFacts, 'signature' | 'className' | 'methodKind' | 'isAsync'>;

/** Target and owner lines shared by the scenario, scenario-correction and survivor prompts. */
export function caseTargetLines(facts: CaseTargetDescription): string[] {
    const owner = facts.className
        ? `Method of class ${facts.className} (${facts.methodKind === 'instance' ? 'instance method; args exclude self'
            : facts.methodKind === 'class' ? 'class method; args exclude cls' : 'static method'})`
        : 'Module-level function';
    return [`Target: ${facts.isAsync ? 'async ' : ''}${facts.signature}`, owner];
}

/** Mockable dependency lines shared by the scenario, scenario-correction and survivor prompts. */
export function caseDependencyLines(dependencies: readonly { name: string }[]): string[] {
    return ['Dependencies you may mock (use exactly these names):',
        ...(dependencies.length ? dependencies.map(dependency => `- ${dependency.name}`) : ['(none) - leave "mocks" empty'])];
}

function caseScenarioContext(facts: CaseScenarioPromptFacts, requirements: readonly CaseScenarioRequirement[]): string[] {
    return [
        ...caseTargetLines(facts),
        '',
        'Docstring:',
        facts.docstring?.trim() || '(none)',
        '',
        'Requirements:',
        ...(requirements.length ? requirements.map(entry => `${entry.id}: ${entry.text}`) : ['(none)']),
        '',
        'Branch conditions:',
        ...(facts.branches.length ? facts.branches.map(branch => `- line ${branch.line}: ${branch.kind} ${branch.condition}`) : ['(none)']),
        ...(facts.raises.length ? ['', `Exceptions raised in the body: ${facts.raises.join(', ')}`] : []),
        '',
        ...caseDependencyLines(facts.dependencies)
    ];
}

export interface CaseScenarioPromptOptions {
    testFocus?: TestFocus;
    uncoveredBranches?: string;
    rowLimit?: number;
}

/** Input-format guidance only; return annotations and function bodies do not trigger it. */
function needsMultilineGuidance(facts: CaseScenarioPromptFacts): boolean {
    return /\b(?:stdin|standard\s+input|multi[- ]?line)\b|標準輸入|多行/i.test(facts.docstring ?? '')
        || (facts.parameters ?? []).some(parameter => {
            const annotation = parameter.annotation?.trim().replace(/^(['"])([\s\S]*)\1$/, '$2') ?? '';
            return /^(?:(?:builtins\.)?str(?:\s*\|\s*None)?|(?:typing\.)?Optional\[\s*str\s*\])$/.test(annotation)
                || /^[rRuU]*['"]/.test(parameter.default?.trim() ?? '');
        });
}

/** Analyst-scenario prompt: sees the source so every branch can be covered; never asked for expected values. */
export function getCaseScenarioPrompt(facts: CaseScenarioPromptFacts, requirements: readonly CaseScenarioRequirement[],
    options?: CaseScenarioPromptOptions): RolePrompt {
    const limit = options?.rowLimit ?? CASE_SCENARIO_ROW_LIMIT;
    const boundaryLine = options?.testFocus === 'boundary'
        ? ['At least 4 of the lines must be category boundary or error.'] : [];
    const coverageLine = options?.uncoveredBranches
        ? [`Only propose scenarios that reach these uncovered branch conditions: ${options.uncoveredBranches}`] : [];
    const user = [
        ...caseScenarioContext(facts, requirements),
        '',
        'Source:',
        '```python',
        facts.source,
        '```',
        '',
        `Write at most ${limit} lines, one single-line JSON object per line (do not wrap in a JSON array).`,
        ...CASE_ROW_FORMAT_LINES,
        'Use each category at least once when it applies to this function.',
        ...boundaryLine,
        ...coverageLine,
        'Example line:',
        CASE_SCENARIO_EXAMPLE,
        `Output only the JSON lines (at most ${limit}), with no other text.`,
        ...(needsMultilineGuidance(facts) ? [String.raw`Write line breaks inside string values as \n; each row must stay on one line.`] : [])
    ].join('\n');
    return { system: CASE_SCENARIO_SYSTEM_PROMPT, user };
}

export const CORRECTION_PROBLEMS: Record<string, string> = {
    'invalid-json': 'it is not one valid JSON object',
    'not-an-object': 'it is not a JSON object',
    'missing-field': 'a required key is missing or empty',
    'field-type': 'every value must be a JSON string',
    'scenario-empty': '"scenario" is empty',
    'scenario-too-long': '"scenario" is longer than 80 characters',
    'unknown-category': '"category" is not one of the allowed values',
    'invalid-needs-setup': '"args" must be a tuple literal or "<needs-setup: description>"',
    'invalid-mocks': '"mocks" entries must look like "name -> literal" or "name -> raise ExceptionName"',
    'unknown-requirement': '"requirement" is not an id from the list'
};

/** One-line format correction: the host re-asks only for the broken line, once. */
export function getCaseRowCorrectionPrompt(line: string, reason: string, field: string | undefined,
    facts: CaseScenarioPromptFacts, requirements: readonly CaseScenarioRequirement[]): RolePrompt {
    const problem = CORRECTION_PROBLEMS[reason] ?? 'it does not follow the line format';
    const user = [
        ...caseScenarioContext(facts, requirements),
        '',
        'This scenario line could not be used:',
        line,
        `Problem: ${problem}${field ? ` (key "${field}")` : ''}.`,
        '',
        'Rewrite it as one corrected line that keeps the same scenario.',
        ...CASE_ROW_FORMAT_LINES,
        'Example line:',
        CASE_SCENARIO_EXAMPLE,
        'Output only the one corrected JSON line, with no other text.'
    ].join('\n');
    return { system: CASE_SCENARIO_SYSTEM_PROMPT, user };
}

export interface CaseScenarioParseResult extends CaseRowParseResult {
    /** Accepted rows beyond the row limit: dropped and recorded, never kept. */
    overLimit: { line: number; reason: 'row-limit' }[];
}

/**
 * Parse Analyst-scenario output: one JSON object per line (see caseRowParser),
 * keeping at most `limit` accepted rows; later rows are recorded as `row-limit`.
 */
export function parseCaseRows(text: string, options: ParseCaseRowsOptions & { limit?: number }): CaseScenarioParseResult {
    const limit = options.limit ?? CASE_SCENARIO_ROW_LIMIT;
    const parsed = parseCaseRowLines(text, options);
    return {
        rows: parsed.rows.slice(0, limit),
        rowLines: parsed.rowLines.slice(0, limit),
        rejected: parsed.rejected,
        parseRepair: parsed.parseRepair,
        overLimit: parsed.rowLines.slice(limit).map(line => ({ line, reason: 'row-limit' as const }))
    };
}
