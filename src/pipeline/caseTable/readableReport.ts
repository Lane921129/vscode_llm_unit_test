/**
 * PR #31 readable reports (Markdown only): the single-function final_report.md sections and the shared labels,
 * plain-language reasons and glossary used by the batch 報告.md. No JSON, verdict or test file is changed here.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CaseOutcome, CaseRow, deriveExpectedSource, needsSetup, RowExpectedSource } from './caseTable';
import { OracleMode } from './caseTableSettings';
import { redactReportText } from '../artifactSafety';

export function oracleModeLabel(mode: OracleMode): string {
    return mode === 'teacher'
        ? '老師版（預期輸出由看不到程式碼的 LLM 依規格算出）'
        : '混合版（可疑列分流＋候選修正差分）';
}

export const EXPECTED_SOURCE_LABELS: Record<RowExpectedSource, string> = {
    'spec-reference': '規格（參考實作）',
    'docstring-example': '規格（docstring 範例）',
    'pairwise': '規格（二選一裁判）',
    'observed': '實際結果（未經規格確認）'
};

export const SPEC_FIRST_SKIP_LABELS: Record<string, string> = {
    'no-spec': '沒有規格',
    'has-dependencies': '需要 mock／外部依賴',
    'instance-method': '實例方法',
    'async-function': 'async 函式',
    'no-valid-samples': '沒有有效的參考實作',
    'no-valid-rules': '沒有有效的規格規則'
};

/** Plain Chinese for the expected-value source of a row (PR #34 expectedSource first). */
export function expectedSourceLabel(row: Pick<CaseRow, 'origin' | 'status' | 'expectedSource' | 'oracleStatus' | 'oracleSource' | 'specFirst' | 'expected'>): string {
    const src = row.expectedSource ?? deriveExpectedSource(row);
    if (src) {
        return EXPECTED_SOURCE_LABELS[src];
    }
    return oracleLabel(row);
}

/** Plain Chinese for the expected-value source of a row. */
export function oracleLabel(row: Pick<CaseRow, 'oracleStatus' | 'oracleSource'>): string {
    const user = row.oracleSource === 'user' ? '（使用者確認）' : '';
    switch (row.oracleStatus) {
        case 'spec-matched': return '規格確認' + user;
        case 'observed-unconfirmed': return '實際結果（未經規格確認）';
        case 'spec-mismatch': return '規格不符' + user;
        case 'needs-review': return '待確認';
        case 'prediction-unstable': return '待確認（規格預測不一致）';
        default: return '—';
    }
}

const ROW_REASONS: Record<string, string> = {
    'survivor-row-indistinguishable': '無法用這列區分存活的突變體',
    'unknown-dependency': '用到未知的外部依賴',
    'args-not-literal': '參數不是可以直接寫出的值',
    'setup-unavailable': '無法建立前置設定',
    'setup-request-failed': '前置設定的模型請求失敗',
    'target-not-called': '測試沒有真的呼叫受測函式',
    'test-failed': '測試沒有通過',
    'capture-timeout': '執行超過時限'
};
export const rowReasonText = (reason: string | undefined) => reason ? ROW_REASONS[reason] ?? `原因碼 ${reason}` : '';

/** Plain Chinese for a row's final status. */
export function rowStatusLabel(row: Pick<CaseRow, 'status' | 'reason' | 'oracleStatus'>): string {
    switch (row.status) {
        case 'test-passed': return '已交出測試';
        case 'test-failed': return `測試未通過${row.reason && row.reason !== 'test-failed' ? `（${rowReasonText(row.reason)}）` : ''}`;
        case 'captured': return row.oracleStatus === 'spec-mismatch' ? '規格不符，未放進正式測試（另存 test_spec_mismatch.py）'
            : '已執行，未放進正式測試';
        case 'capture-failed': return `無法執行：${rowReasonText(row.reason) || '原因未記錄'}`;
        case 'invalid': return `格式不正確：${rowReasonText(row.reason) || '原因未記錄'}`;
        default: return '未執行';
    }
}

export const DOWNGRADE_TEXT: Record<string, string> = {
    'dependency-failure': '這列模擬依賴失敗，但規格沒有提到被模擬拋出的例外，不能斷定是 bug，改為待確認',
    'representation-only': '規格與實際結果只差在寫法（例如 1 與 1.0），不能斷定是 bug，改為待確認'
};

/** Target-level failure reason codes: plain explanation and what to do. */
export const FAILURE_REASONS: Record<string, { text: string; advice: string }> = {
    'no-valid-case-rows': { text: '模型沒有產生任何格式正確的測資列', advice: '查看 case_table_rejections.json 的拒絕原因；可換模型或重跑' },
    'runner-timeout': { text: '執行超過時限', advice: '檢查受測函式是否有無窮迴圈或很慢的輸入；必要時調高時限' },
    'runner-crashed': { text: '執行測試的程序意外結束', advice: '查看 final_report.md 的錯誤訊息與 runner 診斷' },
    'mutation-unmeasured': { text: '突變測試沒有量到結果（基準測試沒通過或執行器失敗）', advice: '查看突變執行的診斷；確認測試在原始程式上可重複通過' },
    'no-passing-row-tests': { text: '沒有任何一列的測試通過', advice: '查看各列的實際結果與失敗原因' },
    'merged-test-failed': { text: '各列單獨通過，但合併成一個測試檔後失敗', advice: '檢查測試之間是否互相影響（共用狀態、檔案或環境變數）' },
    'v2-pipeline-error': { text: '流程發生未分類的錯誤', advice: '查看 final_report.md 的錯誤類別、階段與例外內容' },
    'python-tool-timeout': { text: '輔助的 Python 工具執行超過時限', advice: '查看 tool_timings.jsonl 是哪個工具，必要時重跑' },
    'python-tool-failed': { text: '輔助的 Python 工具執行失敗', advice: '查看 final_report.md 的例外內容' },
    'requirements-file-unreadable': { text: '設定的需求檔讀不到', advice: '確認需求檔路徑' },
    'requirements-file-invalid': { text: '需求檔格式不正確', advice: '修正需求檔格式' },
    'target-deadline': { text: '超過單一函式的總時限', advice: '減少測資數或調高函式時限' }
};
export const failureText = (code: string) => FAILURE_REASONS[code]?.text ?? `原因碼 ${code}（尚無白話說明）`;

/** Glossary for terms that appear in the reports. */
export const GLOSSARY: [string, string][] = [
    ['usable', '交出了在原始程式上全部通過、而且真的呼叫受測函式的測試檔'],
    ['quality-passed', '除了可用之外，覆蓋率、突變分數與審查也都達到品質門檻'],
    ['規格確認（spec-matched）', '預期值由規格（docstring、需求檔或註解）推得，而且與實際結果一致'],
    ['實際結果（未經規格確認）（observed-unconfirmed）', '預期值直接採用程式目前的實際輸出；這列能防止回歸，但不能證明程式是對的'],
    ['規格不符（spec-mismatch）', '規格要求的結果與實際結果不同，可能是 bug；這些列不放進正式測試檔'],
    ['待確認（needs-review）', '證據不足以斷定對錯，需要人看'],
    ['突變分數', '把程式故意改壞（突變體）後，測試能抓到的比例；mutation-score-v2 把逾時算抓到，error 與沒跑的不計'],
    ['no-scorable-mutants', '沒有可以計分的突變體，突變測試不適用'],
    ['二選一投票（pairwise）', '把原程式與一個可能的修正版的輸出並列，請模型依規格選哪一個對；每票附引用的規格原文'],
    ['inconclusive', '投票沒有得出結論，這列維持原狀'],
    ['pattern-fix', '依常見 bug 模式產生的候選修正，用來找出輸出會不同的輸入'],
    ['審查員意見', 'Reviewer 角色看過測資表後的意見，沒有經過規格裁判確認，不計入 bug 數']
];

export function renderGlossary(): string[] {
    return ['## 名詞說明', '', ...GLOSSARY.map(([term, text]) => `- **${term}**：${text}`), ''];
}

/** `f(1, 2)` from a row's literal args/kwargs; setup rows keep their description. */
export function callText(target: string, row: Pick<CaseRow, 'call'>): string {
    if (needsSetup(row.call)) { return `（需要前置設定：${row.call.needsSetup}）`; }
    const name = target.split('.').pop() || target;
    let inner = row.call.args.trim();
    if (inner.startsWith('(') && inner.endsWith(')')) { inner = inner.slice(1, -1).trim().replace(/,$/, '').trim(); }
    const kwargs = row.call.kwargs.trim();
    const parts = [inner, kwargs && kwargs !== '{}' ? keywordText(kwargs) : ''].filter(Boolean);
    return `${name}(${parts.join(', ')})`;
}

/** `{'high': 10}` -> `high=10`; anything that is not a flat dict of identifier keys stays `**{...}`. */
function keywordText(kwargs: string): string {
    if (!kwargs.startsWith('{') || !kwargs.endsWith('}')) { return `**${kwargs}`; }
    const items: string[] = [];
    let depth = 0, quote = '', current = '';
    for (const char of kwargs.slice(1, -1)) {
        if (quote) { if (char === quote) { quote = ''; } current += char; continue; }
        if (char === '"' || char === "'") { quote = char; } else if ('([{'.includes(char)) { depth++; } else if (')]}'.includes(char)) { depth--; }
        if (char === ',' && depth === 0) { items.push(current); current = ''; } else { current += char; }
    }
    if (current.trim()) { items.push(current); }
    const pairs = items.map(item => /^\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1\s*:\s*([\s\S]+?)\s*$/.exec(item));
    return pairs.length && pairs.every(Boolean) ? pairs.map(match => `${match![2]}=${match![3]}`).join(', ') : `**${kwargs}`;
}

export function outcomeText(outcome: CaseOutcome | undefined | null): string {
    if (!outcome) { return '—'; }
    return outcome.kind === 'raise' ? `拋出 ${outcome.value}` : outcome.value;
}

/** Markdown cell: one line, escaped pipes and backticks inside code. */
export const cell = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
export const code = (value: string) => '`' + value.replace(/[\r\n]+/g, ' ').replace(/`/g, "'").replace(/\|/g, '\\|') + '`';

export const percent = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value * 10) / 10}%` : null;
export const seconds = (ms: number) => ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} 分鐘` : `${(ms / 1000).toFixed(1)} 秒`;

export interface ReadableTiming { modelMs: number; toolMs: number; totalMs?: number }

/** Model time from role events (completed/error requests) and program time from tool_timings.jsonl. */
export function readTiming(directory: string, roleEvents?: readonly { stage: string; status: string; detail: Record<string, unknown> }[]): ReadableTiming {
    const lines = (name: string) => {
        try { return fs.readFileSync(path.join(directory, name), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); }
        catch { return []; }
    };
    const events = roleEvents ?? lines('role_events.jsonl');
    const modelMs = events.filter(event => event?.stage === 'model-request' && ['completed', 'error'].includes(event.status))
        .reduce((total, event) => total + (Number.isFinite(Number(event.detail?.elapsedMs)) ? Number(event.detail.elapsedMs) : 0), 0);
    const toolMs = lines('tool_timings.jsonl').filter(item => item?.status !== 'requested' && item?.phase !== 'requested')
        .reduce((total, item) => total + (Number.isFinite(Number(item.elapsedMs)) ? Number(item.elapsedMs) : 0), 0);
    return { modelMs, toolMs };
}

export interface ReadableHeadInput {
    target: string;
    rows: readonly CaseRow[];
    terminal: string;
    reasonCode: string;
    coveragePercent: number | null;
    mutationScore: number | null;
    mutationNotApplicable: boolean;
    timing: ReadableTiming;
    requestsByStep: Record<string, number>;
    modelRequests: number;
    oracleMode?: OracleMode;
}

/** 結論 (one to three sentences), 測資, 時間與請求數. */
export function renderReadableHead(input: ReadableHeadInput): string[] {
    const passed = input.rows.filter(row => row.status === 'test-passed').length;
    const mismatches = input.rows.filter(row => row.oracleStatus === 'spec-mismatch');
    const review = input.rows.filter(row => row.oracleStatus === 'needs-review' || row.oracleStatus === 'prediction-unstable');
    const timeouts = input.rows.filter(row => row.status === 'capture-failed' && row.reason === 'capture-timeout');
    const delivered = input.terminal === 'usable' || input.terminal === 'quality-passed';
    const coverage = percent(input.coveragePercent);
    const mutation = input.mutationNotApplicable ? '突變測試不適用（沒有可計分的突變體）' : percent(input.mutationScore) ? `突變分數 ${percent(input.mutationScore)}` : '突變分數未量到';
    const sentences = delivered
        ? [`交出 ${passed} 個測試，${coverage ? `覆蓋率 ${coverage}` : '覆蓋率未量到'}，${mutation}${input.terminal === 'quality-passed' ? '，達到品質門檻' : ''}。`]
        : [`沒有交出可用的測試：${failureText(input.reasonCode)}。`];
    if (mismatches.length) {
        const first = mismatches[0];
        sentences.push(`發現 ${mismatches.length} 個可能的 bug：輸入 ${code(callText(input.target, first))} 時規格要求 ${code(outcomeText(first.expected))}，`
            + `實際是 ${code(outcomeText(first.actual))}${mismatches.length > 1 ? `（其餘見下表）` : ''}。`);
    } else if (delivered) {
        sentences.push('沒有發現與規格不符的結果。');
    }
    if (review.length) { sentences.push(`另有 ${review.length} 列待確認。`); }
    if (timeouts.length) { sentences.push(`另有 ${timeouts.length} 列執行逾時（已排除於正式測試）。`); }
    const steps = Object.entries(input.requestsByStep).filter(([, count]) => count > 0);
    return [
        `# ${input.target} 測試報告`, '',
        '## 結論', '',
        ...(input.oracleMode ? [`流程：${oracleModeLabel(input.oracleMode)}。`, ''] : []),
        sentences.join(''), '',
        '## 測資', '',
        '| 列 | 情境 | 輸入 | 預期結果 | 預期的來源 | 結果 |', '| --- | --- | --- | --- | --- | --- |',
        ...input.rows.map(row => `| ${row.id} | ${cell(row.scenario)} | ${code(callText(input.target, row))} | `
            + `${row.expected ? code(outcomeText(row.expected)) : row.actual ? code(outcomeText(row.actual)) : '—'} | ${expectedSourceLabel(row)} | ${cell(rowStatusLabel(row))} |`),
        '',
        '## 時間與請求數', '',
        `- 模型時間 ${seconds(input.timing.modelMs)}；程式執行時間 ${seconds(input.timing.toolMs)}`
            + `${input.timing.totalMs !== undefined ? `；總時間 ${seconds(input.timing.totalMs)}` : ''}。`,
        `- 模型請求共 ${input.modelRequests} 次${steps.length ? `：${steps.map(([step, count]) => `${step} ${count}`).join('、')}` : ''}。`,
        ''
    ].map(line => redactReportText(line));
}

/** 附錄 links to the detailed evidence files that exist, then 名詞說明. Appended after every other section. */
export function renderReadableTail(directory: string): string[] {
    const links: [string, string][] = [
        ['spec_mismatch.md', '規格不符與待確認的細節'],
        ['pattern_findings.json', '二選一投票細節與候選差分（pattern-fix）'],
        ['call_checks.json', '關係檢查（重複呼叫、參數是否被修改）'],
        ['case_table.json', '完整測資表'],
        ['review.json', '審查員意見'],
        ['case_table_rejections.json', '被拒絕的模型回覆'],
        ['v2_result.json', '機器可讀的結果']
    ];
    const present = links.filter(([file]) => fs.existsSync(path.join(directory, file)));
    return ['', '## 附錄', '', ...present.map(([file, text]) => `- [${file}](${file})：${text}`), '', ...renderGlossary()];
}

export function appendReadableTail(directory: string, knownSecrets: readonly string[] = []): void {
    const file = path.join(directory, 'final_report.md');
    const previous = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    fs.writeFileSync(file, redactReportText(previous + renderReadableTail(directory).join('\n'), knownSecrets), 'utf8');
}
