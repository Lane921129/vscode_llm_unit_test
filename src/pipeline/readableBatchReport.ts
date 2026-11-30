/**
 * PR #31: the batch 報告.md (Traditional Chinese) and the v2 rows of batch_summary.md. Markdown only:
 * every value is read from existing result files; no JSON, verdict or test file is written or changed.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseRow, deriveExpectedSource, RowExpectedSource } from './caseTable/caseTable';
import { OracleMode } from './caseTable/caseTableSettings';
import { callText, cell, code, DOWNGRADE_TEXT, EXPECTED_SOURCE_LABELS, FAILURE_REASONS, failureText, oracleModeLabel, outcomeText, percent, readTiming,
    renderGlossary, seconds, SPEC_FIRST_SKIP_LABELS } from './caseTable/readableReport';
import { classifyOutcomeTier } from './resultPresentation';
import type { TargetReportSummary } from './targetReport';
import { redactReportText } from './artifactSafety';

export const READABLE_BATCH_REPORT = '報告.md';

function readJson(file: string): any {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; }
}
function readLines(file: string): any[] {
    try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch { return []; }
}

interface BugItem { target: string; row: string; input: string; specExpected: string; actual: string; quotes: string[]; votes: string; fix?: string }
interface ReviewItem { target: string; row?: string; kind: string; text: string }
interface TargetFacts {
    file: string; target: string; link: string | null; method: 'v2' | 'v1' | 'missing';
    delivered: boolean; terminal: string; reasonCode: string | null;
    tests: number | null; coverage: number | null; mutation: number | null; mutationNotApplicable: boolean;
    bugs: BugItem[]; review: ReviewItem[]; requests: number | null; modelMs: number; toolMs: number; elapsedMs: number | null;
    oracleMode?: OracleMode;
    expectedSources: Record<RowExpectedSource, number>;
    specFirstSkippedReason?: string | null;
}

function emptyExpectedSources(): Record<RowExpectedSource, number> {
    return { 'spec-reference': 0, 'docstring-example': 0, 'pairwise': 0, 'observed': 0 };
}

/** Event timestamps when they differ; otherwise an estimate from the target budget each tool call saw
 * (role events of a v2 target are written together at the end and share one timestamp). */
function elapsedOf(events: any[], directory: string): number | null {
    const times = events.map(event => Date.parse(event?.time)).filter(Number.isFinite);
    if (times.length > 1 && Math.max(...times) > Math.min(...times)) { return Math.max(...times) - Math.min(...times); }
    const timings = readLines(path.join(directory, 'tool_timings.jsonl'))
        .filter(item => item?.limitedByTarget === true && Number.isFinite(item.timeoutMs) && Number.isFinite(item.elapsedMs));
    if (!timings.length) { return null; }
    const first = timings[0].timeoutMs;
    return Math.max(...timings.map(item => first - item.timeoutMs + item.elapsedMs));
}

/** One possible bug per spec-mismatch row, with the quoted spec, the votes and a suggested fix when one was voted for. */
function bugsOf(target: string, rows: CaseRow[], findings: any[]): BugItem[] {
    return rows.filter(row => row.oracleStatus === 'spec-mismatch').map(row => {
        const supported = findings.filter(item => item?.rowId === row.id && item.decision === 'alternative-supported');
        const voteQuotes = supported.flatMap(item => (item.votes ?? []).filter((vote: any) => vote.basisVerified && vote.supports === 'alternative')
            .map((vote: any) => String(vote.basis)));
        const predictions = row.predictions ?? [];
        const docstringExample = row.oracleSource === 'docstring-example';
        const quotes = docstringExample
            ? [`docstring 範例：${callText(target, row)} → ${outcomeText(row.expected)}`]
            : [...new Set([...predictions.filter(item => item.basisVerified).map(item => item.basis), ...voteQuotes])];
        const allVotes = supported.flatMap(item => item.votes ?? []);
        const votes = docstringExample && !supported.length ? 'docstring 範例直接給出預期值（不需投票）' : supported.length
            ? `二選一投票 ${allVotes.length} 票中 ${allVotes.filter((vote: any) => vote.supports === 'alternative').length} 票支持規格`
            : predictions.length
                ? `規格預測 ${predictions.length} 次中 ${predictions.filter(item => row.expected && item.kind === row.expected.kind && item.value === row.expected.value).length} 次支持規格`
                : '—';
        const fix = supported.find(item => typeof item.after === 'string');
        return { target, row: row.id, input: callText(target, row), specExpected: outcomeText(row.expected), actual: outcomeText(row.actual),
            quotes, votes, ...(fix ? { fix: `第 ${fix.line} 行：${fix.before ? `${code(String(fix.before).trim())} → ` : '加入 '}${code(String(fix.after).trim())}` } : {}) };
    });
}

function caseTableFacts(directory: string, file: string, target: string, link: string | null): TargetFacts | undefined {
    const result = readJson(path.join(directory, 'v2_result.json'));
    if (!result || typeof result !== 'object') { return undefined; }
    const rows: CaseRow[] = Array.isArray(readJson(path.join(directory, 'case_table.json'))?.rows) ? readJson(path.join(directory, 'case_table.json')).rows : [];
    const findings = readJson(path.join(directory, 'pattern_findings.json'))?.findings;
    const events = readLines(path.join(directory, 'role_events.jsonl'));
    const timing = readTiming(directory, events);
    const review: ReviewItem[] = [
        ...rows.filter(row => row.oracleStatus === 'needs-review' || row.oracleStatus === 'prediction-unstable').map(row => ({
            target, row: row.id, kind: row.downgradeReason ? '降級' : row.oracleStatus === 'prediction-unstable' ? '規格預測不一致' : 'needs-review',
            text: `${code(callText(target, row))}：${row.downgradeReason ? DOWNGRADE_TEXT[row.downgradeReason] ?? row.downgradeReason
                : row.oracleStatus === 'prediction-unstable' ? '幾次規格預測的答案不一致，先採用實際結果' : '規格依據無法核對，先採用實際結果'}` })),
        ...rows.filter(row => row.status === 'capture-failed' && row.reason === 'capture-timeout').map(row => ({
            target, row: row.id, kind: '執行逾時',
            text: `${code(callText(target, row))}：這個輸入在時限內跑不完（已排除於正式測試）` })),
        ...(Array.isArray(readJson(path.join(directory, 'review.json'))?.flags) ? readJson(path.join(directory, 'review.json')).flags : [])
            .map((flag: any) => ({ target, row: typeof flag?.id === 'string' ? flag.id : undefined, kind: '審查員意見',
                text: `${String(flag?.reason ?? '').trim()}（審查員意見，未經規格裁判確認，不計入 bug 數）` }))
    ];
    const expectedSources = emptyExpectedSources();
    for (const row of rows) {
        const src = row.expectedSource ?? deriveExpectedSource(row);
        if (src) { expectedSources[src] += 1; }
    }
    const specFirstInfo = result.specFirst ?? readJson(path.join(directory, 'spec_first.json'));
    const specFirstSkippedReason = specFirstInfo && specFirstInfo.applied === false && typeof specFirstInfo.skippedReason === 'string'
        ? specFirstInfo.skippedReason : null;
    const oracleMode: OracleMode | undefined = result.oracleMode === 'teacher' || result.oracleMode === 'hybrid' ? result.oracleMode : undefined;
    const terminal = String(result.terminal ?? 'failed');
    return { file, target, link, method: 'v2', delivered: terminal === 'usable' || terminal === 'quality-passed', terminal,
        reasonCode: typeof result.reasonCode === 'string' ? result.reasonCode : null,
        tests: Number.isSafeInteger(result.rows?.testPassed) ? result.rows.testPassed : null,
        coverage: result.coverage?.available === true && typeof result.coverage.linePercent === 'number' ? result.coverage.linePercent : null,
        mutation: typeof result.mutation?.score === 'number' ? result.mutation.score : null,
        mutationNotApplicable: result.mutation?.reasonCode === 'no-scorable-mutants',
        bugs: bugsOf(target, rows, Array.isArray(findings) ? findings : []), review,
        requests: Number.isSafeInteger(result.modelRequests) ? result.modelRequests : null,
        modelMs: timing.modelMs, toolMs: timing.toolMs, elapsedMs: elapsedOf(events, directory),
        ...(oracleMode ? { oracleMode } : {}), expectedSources, specFirstSkippedReason };
}

function legacyFacts(directory: string, file: string, target: string, link: string | null, terminalStatus: string): TargetFacts {
    const runDirectory = fs.existsSync(path.join(directory, 'loop', '_run', 'function_knowledge.json')) ? path.join(directory, 'loop', '_run') : directory;
    const knowledge = readJson(path.join(runDirectory, 'function_knowledge.json'));
    const events = readLines(path.join(runDirectory, 'role_events.jsonl'));
    const timing = readTiming(runDirectory, events);
    if (!knowledge) {
        return { file, target, link, method: 'missing', delivered: false, terminal: terminalStatus, reasonCode: terminalStatus, tests: null, coverage: null,
            mutation: null, mutationNotApplicable: false, bugs: [], review: [], requests: null, modelMs: 0, toolMs: 0, elapsedMs: null,
            expectedSources: emptyExpectedSources() };
    }
    const tier = classifyOutcomeTier(knowledge);
    const assessment = knowledge.coverage?.assessment;
    const coverage = assessment?.available === true && Array.isArray(assessment.executableTargetLines) && assessment.executableTargetLines.length
        && Array.isArray(assessment.missingTargetLines)
        ? 100 * (assessment.executableTargetLines.length - assessment.missingTargetLines.length) / assessment.executableTargetLines.length : null;
    return { file, target, link, method: 'v1', delivered: tier === 'quality-passed' || tier === 'usable', terminal: String(knowledge.terminalStatus ?? terminalStatus),
        reasonCode: tier === 'quality-passed' || tier === 'usable' ? null : String(knowledge.stopReason && knowledge.stopReason !== 'none' ? knowledge.stopReason : knowledge.terminalStatus ?? terminalStatus),
        tests: null, coverage, mutation: typeof knowledge.mutationScore === 'number' ? knowledge.mutationScore : null,
        mutationNotApplicable: knowledge.terminalStatus === 'no-mutation-candidates', bugs: [], review: [],
        requests: events.filter(event => event?.stage === 'model-request' && event.status === 'requested').length,
        modelMs: timing.modelMs, toolMs: timing.toolMs, elapsedMs: elapsedOf(events, runDirectory),
        expectedSources: emptyExpectedSources() };
}

/** batch_summary.md row for a v2 target, read from v2_result.json (the v1 summary has no v2 evidence and showed N/A). */
export function summarizeCaseTableTarget(directory: string, target: string): TargetReportSummary | undefined {
    const facts = caseTableFacts(directory, '', target, null);
    if (!facts) { return undefined; }
    return { included: true,
        outcome: facts.terminal === 'quality-passed' ? '品質通過' : facts.delivered ? '可用（交出測試）' : '失敗',
        reason: facts.delivered ? facts.bugs.length ? `可能有 ${facts.bugs.length} 個 bug（規格不符）` : '無' : failureText(facts.reasonCode ?? 'v2-pipeline-error'),
        coverage: percent(facts.coverage) ?? 'N/A（未量到）',
        mutation: facts.mutationNotApplicable ? '不適用（沒有可計分的突變體）' : percent(facts.mutation) ?? 'N/A（未量到）' };
}

function collect(batchDirectory: string): { manifest: any; facts: TargetFacts[] } {
    const manifest = readJson(path.join(batchDirectory, 'batch_manifest.json')) ?? {};
    const facts = (Array.isArray(manifest.targets) ? manifest.targets : []).map((item: any) => {
        const file = String(item?.file ?? ''), target = String(item?.target ?? '');
        const report = typeof item?.reportDirectory === 'string' && item.reportDirectory ? item.reportDirectory : null;
        const directory = report ? path.join(batchDirectory, report) : null;
        const link = report && fs.existsSync(path.join(batchDirectory, report, 'final_report.md')) ? `${report.replace(/\\/g, '/')}/final_report.md` : null;
        return (directory && caseTableFacts(directory, file, target, link))
            ?? legacyFacts(directory ?? batchDirectory, file, target, link, String(item?.terminalStatus ?? item?.state ?? 'pending'));
    });
    return { manifest, facts };
}

/** 報告.md: 總結, one line per function, possible bugs, items to confirm, failure reasons, glossary. */
export function renderReadableBatchReport(batchDirectory: string, knownSecrets: readonly string[] = []): string {
    const { manifest, facts } = collect(batchDirectory);
    const average = (values: number[]) => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
    const scoredPool = facts.filter(item => !item.mutationNotApplicable);
    const allAverage = average(scoredPool.map(item => item.delivered && item.mutation !== null ? item.mutation : 0));
    const scored = facts.filter(item => item.mutation !== null);
    const coverages = facts.filter(item => item.coverage !== null).map(item => item.coverage!);
    const bugFunctions = facts.filter(item => item.bugs.length);
    const bugRows = facts.reduce((total, item) => total + item.bugs.length, 0);
    const pending = facts.flatMap(item => item.review);
    const requests = facts.reduce((total, item) => total + (item.requests ?? 0), 0);
    const modelMs = facts.reduce((total, item) => total + item.modelMs, 0);
    const toolMs = facts.reduce((total, item) => total + item.toolMs, 0);
    const started = Date.parse(manifest.startedAt), finished = Date.parse(manifest.finishedAt);
    const conclusion = (item: TargetFacts) => item.delivered ? item.bugs.length ? '可能有 bug' : '交出測試'
        : item.method === 'missing' ? '未完成' : item.bugs.length ? '失敗（另有可能的 bug）' : '失敗';
    const failures = new Map<string, TargetFacts[]>();
    for (const item of facts.filter(entry => !entry.delivered)) {
        const key = item.reasonCode ?? item.terminal;
        failures.set(key, [...(failures.get(key) ?? []), item]);
    }
    const name = (item: TargetFacts) => `${code(path.posix.basename(item.file.replace(/\\/g, '/')))} :: ${code(item.target)}`;
    const modes = [...new Set(facts.map(item => item.oracleMode).filter((m): m is OracleMode => Boolean(m)))];
    const modeLine = modes.length === 1
        ? `- 流程：${oracleModeLabel(modes[0])}。`
        : modes.length > 1
            ? `- 流程：${modes.map(m => `${oracleModeLabel(m)} ${facts.filter(item => item.oracleMode === m).length} 題`).join('；')}。`
            : null;
    const totalSources = emptyExpectedSources();
    for (const item of facts) {
        for (const key of Object.keys(totalSources) as RowExpectedSource[]) {
            totalSources[key] += item.expectedSources[key];
        }
    }
    const totalSourceRows = Object.values(totalSources).reduce((a, b) => a + b, 0);
    const sourceLine = totalSourceRows > 0
        ? `- 預期值來源：${(['spec-reference', 'docstring-example', 'pairwise', 'observed'] as const)
            .map(key => `${EXPECTED_SOURCE_LABELS[key]} ${totalSources[key]} 列`).join('、')}。`
        : null;
    const skippedReasons = new Map<string, number>();
    for (const item of facts) {
        if (item.specFirstSkippedReason) {
            skippedReasons.set(item.specFirstSkippedReason, (skippedReasons.get(item.specFirstSkippedReason) ?? 0) + 1);
        }
    }
    const skippedTotal = [...skippedReasons.values()].reduce((a, b) => a + b, 0);
    const skippedLine = skippedTotal > 0
        ? `- 規格先行不適用：${skippedTotal} 個函式（${[...skippedReasons.entries()]
            .map(([reason, count]) => `${SPEC_FIRST_SKIP_LABELS[reason] ?? reason} ${count} 題`).join('、')}）。`
        : null;
    return [
        '# 批次報告', '',
        '## 總結', '',
        ...(modeLine ? [modeLine] : []),
        `- 函式數：${facts.length}；交出可用測試：${facts.filter(item => item.delivered).length}。`,
        `- 可能的 bug：${bugFunctions.length} 個函式、共 ${bugRows} 列（規格不符）；待確認：${pending.length} 項（審查員意見不計入 bug 數）。`,
        ...(sourceLine ? [sourceLine] : []),
        ...(skippedLine ? [skippedLine] : []),
        `- 平均突變分數：${percent(allAverage) ?? '—'}（所有函式平均，失敗算 0；沒有可計分突變體而排除 ${facts.length - scoredPool.length} 題）；`
            + `只算有分數的函式：${percent(average(scored.map(item => item.mutation!))) ?? '—'}（${scored.length} 題）。`,
        `- 平均覆蓋率：${percent(average(coverages)) ?? '—'}（有量到的 ${coverages.length} 題）。`,
        `- 時間：${Number.isFinite(started) && Number.isFinite(finished) ? `總時間 ${seconds(finished - started)}；` : ''}模型時間 ${seconds(modelMs)}；程式執行時間 ${seconds(toolMs)}。`,
        `- 模型請求：共 ${requests} 次；平均每個函式 ${facts.length ? (requests / facts.length).toFixed(1) : '0'} 次。`, '',
        '## 每個函式', '',
        '| 檔案 | 函式 | 結論 | 測試數 | 覆蓋率 | 突變分數 | 可能的 bug | 請求數 | 耗時 | 連結 |',
        '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
        ...facts.map(item => `| ${cell(item.file)} | ${cell(item.target)} | ${conclusion(item)} | ${item.tests ?? '—'} | ${percent(item.coverage) ?? '—'} | `
            + `${item.mutationNotApplicable ? '不適用' : percent(item.mutation) ?? '—'} | ${item.bugs.length} | ${item.requests ?? '—'} | `
            + `${item.elapsedMs !== null ? `約 ${seconds(item.elapsedMs)}` : '—'} | ${item.link ? `[報告](${encodeURI(item.link)})` : '—'} |`),
        '',
        '## 可能的 bug', '',
        ...(bugRows ? facts.flatMap(item => item.bugs.map(bug => [
            `### ${name(item)} ${bug.row}`, '',
            `- 輸入：${code(bug.input)}`,
            `- 規格要求：${code(bug.specExpected)}；實際結果：${code(bug.actual)}`,
            ...(bug.quotes.length ? bug.quotes.map(quote => `- 規格原文：「${cell(quote)}」`) : ['- 規格原文：（沒有可核對的引文）']),
            `- 投票：${bug.votes}`,
            ...(bug.fix ? [`- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：${bug.fix}`] : []), ''].join('\n'))) : ['（沒有發現規格不符的結果）', '']),
        '## 待確認', '',
        ...(pending.length ? pending.map(entry => `- ${code(entry.target)}${entry.row ? ` ${entry.row}` : ''}（${entry.kind}）：${cell(entry.text)}`) : ['（沒有待確認的項目）']),
        '',
        '## 失敗原因', '',
        ...(failures.size ? [...failures.entries()].flatMap(([key, items]) => [
            `### ${failureText(key)}（${code(key)}，${items.length} 題）`, '',
            ...(FAILURE_REASONS[key] ? [`- 建議：${FAILURE_REASONS[key].advice}`] : []),
            ...items.map(item => `- ${name(item)}`), '']) : ['（沒有失敗的函式）', '']),
        ...renderGlossary()
    ].map(line => redactReportText(line, knownSecrets)).join('\n') + '\n';
}

export function writeReadableBatchReport(batchDirectory: string, knownSecrets: readonly string[] = []): void {
    fs.writeFileSync(path.join(batchDirectory, READABLE_BATCH_REPORT), renderReadableBatchReport(batchDirectory, knownSecrets), 'utf8');
}
