/**
 * spec_mismatch.json / spec_mismatch.md and test_spec_mismatch.py (architecture 4 rows 8 and 13).
 * Spec-mismatch rows never enter the formal test file; their spec values are written to
 * test_spec_mismatch.py, which is expected to fail today and is not mutation-tested.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseRow, needsSetup } from './caseTable';
import { buildCaseTableTestFile, buildRowTestMethod, RowTestContext } from './rowToTest';
import { RowCallCheckRecord } from './runRowStage';
import { formatStaticFindingsMarkdown, StaticBugFinding } from './staticBugChecks';
import type { PatternFindingsReport } from './bugPatterns';
import type { RequirementEntry } from './requirements';
import type { SpecFirstReport } from './specFirst';

export const SPEC_MISMATCH_TEST_FILE = 'test_spec_mismatch.py';
export const CALL_CHECKS_FILE = 'call_checks.json';
const BUILTIN_EXCEPTIONS = new Set(['ArithmeticError', 'AssertionError', 'AttributeError', 'Exception', 'FileNotFoundError', 'ImportError',
    'IndexError', 'KeyError', 'LookupError', 'NotImplementedError', 'OSError', 'OverflowError', 'PermissionError', 'RecursionError',
    'RuntimeError', 'StopIteration', 'TimeoutError', 'TypeError', 'UnicodeError', 'ValueError', 'ZeroDivisionError']);

export interface SpecMismatchSummary {
    specMismatchCount: number;
    needsReviewCount: number;
    testFile: string | null;
}

function input(row: CaseRow): string {
    return needsSetup(row.call) ? `<needs-setup: ${row.call.needsSetup}>` : `${row.call.args} ${row.call.kwargs}`;
}

export function writeSpecMismatchArtifacts(directory: string, target: string, rows: readonly CaseRow[], context: RowTestContext,
    setups: ReadonlyMap<string, string>,
    extras?: { callChecks?: readonly RowCallCheckRecord[]; staticFindings?: readonly StaticBugFinding[]; patternFindings?: PatternFindingsReport; requirements?: readonly RequirementEntry[]; specFirst?: SpecFirstReport }): SpecMismatchSummary {
    const mismatches = rows.filter(row => row.oracleStatus === 'spec-mismatch');
    const review = rows.filter(row => row.oracleStatus === 'needs-review');
    const ambiguous = rows.filter(row => row.specFirst?.status === 'spec-ambiguous');
    const reqList = extras?.requirements ?? [];
    const findReqSource = (basis: string | undefined, reqId?: string): string | undefined => {
        if (reqId) {
            const byId = reqList.find(r => r.id === reqId && r.sourceFile);
            if (byId?.sourceFile) { return byId.sourceFile; }
        }
        if (!basis) { return undefined; }
        const norm = basis.trim().toLowerCase();
        if (!norm) { return undefined; }
        const matched = reqList.find(r => r.sourceFile && r.text.toLowerCase().includes(norm));
        return matched?.sourceFile;
    };
    const entry = (row: CaseRow) => ({ id: row.id, scenario: row.scenario, category: row.category, input: input(row),
        requirementId: row.requirementId ?? null, oracleSource: row.oracleSource ?? null,
        basisSourceFile: findReqSource(row.predictions?.[0]?.basis, row.requirementId) ?? null,
        ...(row.commentBased ? { commentBased: true } : {}),
        specExpected: row.oracleStatus === 'spec-mismatch' || row.downgradeReason ? row.expected ?? null : null,
        ...(row.downgradeReason ? { downgradeReason: row.downgradeReason } : {}),
        predictions: row.predictions ?? [], actual: row.actual ?? null, oracleStatus: row.oracleStatus,
        ...(row.specFirst ? { specFirst: row.specFirst } : {}) });
    fs.writeFileSync(path.join(directory, 'spec_mismatch.json'), JSON.stringify({ version: 'spec-mismatch-v1', target,
        specMismatch: mismatches.map(entry), needsReview: review.map(entry),
        ...(extras?.specFirst ? { specFirst: extras.specFirst, specAmbiguous: ambiguous.map(entry) } : {}) }, null, 2) + '\n', 'utf8');
    const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const table = (list: CaseRow[], specColumn: boolean) => list.length ? [
        `| Row | Scenario | Source | Input | ${specColumn ? 'Spec expects' : 'Predicted'} | Basis | Actual |`, '| --- | --- | --- | --- | --- | --- | --- |',
        ...list.map(row => {
            const predicted = specColumn || row.downgradeReason ? row.expected : row.predictions?.[0];
            const expectedText = predicted ? `${predicted.kind} ${cell(predicted.value)}`
                : (row.oracleSource === 'relation' && row.predictions?.[0]?.value ? cell(row.predictions[0].value) : '-');
            const sourceText = (row.oracleSource ?? (row.origin === 'docstring-example' ? 'docstring-example' : 'spec-oracle'))
                + (row.commentBased ? ' [comment-based / 註解依據]' : '')
                + (row.downgradeReason ? ` [downgrade: ${row.downgradeReason}]` : '');
            const basisText = row.predictions?.[0]?.basis ?? '-';
            const basisFile = findReqSource(row.predictions?.[0]?.basis, row.requirementId);
            const basisLabel = `${cell(basisText)}${basisFile ? ` [${cell(basisFile)}]` : ''}`;
            return `| ${row.id} | ${cell(row.scenario)} | ${cell(sourceText)} | \`${cell(input(row))}\` | ${expectedText} | `
                + `${basisLabel}${row.predictions?.length && row.predictions.every(item => item.basisVerified) ? '' : ' (unverified)'} | `
                + `${row.actual ? `${row.actual.kind} ${cell(row.actual.value)}` : '-'} |`;
        })] : ['(none)'];
    const mdParts = [
        `# Spec mismatch: ${target}`, '',
        'Rows where every prediction agreed, the quoted basis exists in the specification, and the real result differs.',
        'These rows are not in the formal tests; their spec values are in test_spec_mismatch.py.', '',
        ...table(mismatches, true), '', '## Needs manual review', '',
        'Evidence requires manual confirmation; the formal test uses the observed value. Downgrade labels identify dependency-failure or representation-only decisions.', '',
        ...table(review, false), ''
    ];
    if (extras?.specFirst) {
        mdParts.push('## Specification-first references / 規格先行參考', '',
            `Applied: ${extras.specFirst.applied}; skipped: ${extras.specFirst.skippedReason ?? '-'}; valid samples: ${extras.specFirst.validSamples}/${extras.specFirst.samples}.`, '',
            ...extras.specFirst.rules.map(rule => `- Sample ${rule.sample} / ${cell(rule.id)}: ${cell(rule.text)} — quote (${rule.basisSource}): ${cell(rule.quote)}`), '',
            '### 規格不明 / Specification ambiguity', '',
            '規格對此輸入沒有明確答案；各參考版結果如下。這些列仍依原流程判斷，並加入待確認清單。', '',
            '| Row | Reference outcomes |', '| --- | --- |',
            ...ambiguous.map(row => `| ${row.id} | ${row.specFirst!.results.map(result => `#${result.sample}: ${result.status} ${cell(result.value ?? result.reason ?? '')}`).join('; ')} |`), '');
    }
    if (extras?.callChecks) {
        fs.writeFileSync(path.join(directory, CALL_CHECKS_FILE), JSON.stringify({
            version: 'call-checks-v1', target, rows: [...extras.callChecks]
        }, null, 2) + '\n', 'utf8');
        const hints: string[] = [];
        for (const rec of extras.callChecks) {
            if (rec.repeatCall) {
                hints.push(`- \`${rec.rowId}\` repeat-call: first \`${rec.repeatCall.first.kind} ${rec.repeatCall.first.value}\` vs second \`${rec.repeatCall.second.kind} ${rec.repeatCall.second.value}\``);
            }
            if (rec.argumentMutation?.length) {
                for (const m of rec.argumentMutation) {
                    hints.push(`- \`${rec.rowId}\` argument-mutation (\`${m.param}\`): \`${cell(m.before)}\` -> \`${cell(m.after)}\``);
                }
            }
            if (rec.mockCalls?.length) {
                for (const mc of rec.mockCalls) {
                    if (mc.count === 0) {
                        hints.push(`- \`${rec.rowId}\` mock \`${mc.dependency}\` was never called (count=0)`);
                    }
                }
            }
        }
        mdParts.push('## 呼叫行為提示', '', ...(hints.length ? hints : ['(none)']), '');
    }
    if (extras?.staticFindings) {
        mdParts.push(formatStaticFindingsMarkdown(extras.staticFindings));
    }
    if (extras?.patternFindings) {
        const supported = extras.patternFindings.findings.filter(finding => finding.decision === 'alternative-supported'
            && (finding.edit || (finding.source === 'mutant-pairwise' && finding.before !== undefined && finding.after !== undefined)));
        mdParts.push('## 建議修正 / Suggested changes', '',
            ...supported.flatMap(finding => [`### ${finding.rowId} · ${finding.patternId} · line ${finding.line}`, '',
                `Before: ${cell(finding.before ?? '')}`, `After: ${cell(finding.after ?? '')}`, '',
                ...(finding.equivalentCandidates?.length ? ['#### 其他等效修正（在已測輸入上結果相同）', '',
                    '以下候選僅在這一列已測輸入得到相同結果，不代表所有輸入皆等價；請依需求選擇。', '',
                    ...finding.equivalentCandidates.flatMap(candidate => [
                        `- ${cell(candidate.id)} · ${cell(candidate.patternId)} · line ${candidate.line}`,
                        `  Before: ${cell(candidate.before)}`, `  After: ${cell(candidate.after)}`]), ''] : []),
                ...finding.votes.map((vote, index) => `- Vote ${index + 1} (${vote.choice}): ${cell(vote.basis)}${vote.basisVerified ? '' : ' (unverified)'}`), '']),
            ...(supported.length ? [] : ['(none)']), '', 'See pattern_findings.json for all comparisons and the remaining budget.', '');
        if (extras.patternFindings.routing === 'suspicious-first') {
            mdParts.push('## 規格二選一 / Specification comparisons', '',
                `Groups: ${extras.patternFindings.usedGroups}/${extras.patternFindings.budget}; unjudged: ${extras.patternFindings.unjudgedGroups}.`, '',
                ...extras.patternFindings.findings.flatMap(finding => [`### ${finding.rowId} · ${finding.source} · ${finding.decision}`, '',
                    `Observed: ${cell(finding.originalActual.kind + ' ' + finding.originalActual.value)}`,
                    `Alternative: ${cell(finding.candidateActual.kind + ' ' + finding.candidateActual.value)}`,
                    `Votes: observed ${finding.observedVotes}, alternative ${finding.alternativeVotes}.`,
                    ...finding.votes.map((vote, index) => `- Vote ${index + 1}: ${vote.choice}; ${cell(vote.basis)}${vote.basisVerified ? '' : ' (unverified)'}`), '']));
        }
    }
    fs.writeFileSync(path.join(directory, 'spec_mismatch.md'), mdParts.join('\n'), 'utf8');
    let testFile: string | null = null;
    const methods = mismatches.filter(row => row.expected && (!needsSetup(row.call) || setups.has(row.id)) && (context.methodKind !== 'instance' || setups.has(row.id)))
        .map(row => buildRowTestMethod(row, context, { kind: row.expected!.kind, value: row.expected!.value,
            exceptionReference: row.expected!.kind === 'raise' && BUILTIN_EXCEPTIONS.has(row.expected!.value)
                ? { kind: 'builtin', path: row.expected!.value } : null }, setups.get(row.id)));
    if (methods.length) {
        testFile = path.join(directory, SPEC_MISMATCH_TEST_FILE);
        fs.writeFileSync(testFile, buildCaseTableTestFile(context, methods), 'utf8');
    }
    return { specMismatchCount: mismatches.length,
        needsReviewCount: new Set([...review, ...ambiguous].map(row => row.id)).size, testFile };
}
