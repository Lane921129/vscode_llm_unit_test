import { localize } from '../i18n/core';
import { formatModelRequestTiming } from './modelRequestTimingPresentation';
import { formatPromptCapacity } from './promptCapacityPresentation';
export type OutcomeTier = 'quality-passed' | 'usable' | 'failed' | 'environment-blocked' | 'tool-blocked';

export interface OutcomeEvidence {
    terminalStatus?: unknown;
    failureCategory?: unknown;
    evidenceValid?: unknown;
    qualityAssessment?: { fullyPassed?: unknown; toolsSatisfied?: unknown };
    validationMode?: unknown;
    executionVerified?: unknown;
    workflowVersion?: unknown;
    failureCount?: unknown;
    failureLimit?: unknown;
    stopReason?: unknown;
    effectiveSettings?: unknown;
    acceptedTest?: unknown;
    acceptedCodeHash?: unknown;
    execution?: unknown;
    scenarios?: unknown;
    coverage?: {
        targetExecuted?: unknown;
        assessment?: { targetExecuted?: unknown };
    } | null;
    mutationStatus?: unknown;
    mutationScore?: unknown;
    retainedScore?: unknown;
    mutation?: { status?: unknown; scoreAvailable?: unknown; baselinePassed?: unknown; counts?: unknown } | null;
}
export interface OutcomePresentation { state: string; label: string; kind: 'passed' | 'executed' | 'failed' | 'pending' | 'skipped' }

const USABLE_ELIGIBLE_STATUSES = new Set([
    'usable',
    'retained-after-failure',
    'review-blocked',
    'round-limit',
    'stagnated',
    'quality-incomplete',
    'execution-passed-review-incomplete'
]);

/**
 * Checks whether an outcome represents a usable retained test baseline:
 * 1) At least one test method executed and passed in the isolated environment,
 * 2) The test genuinely called the real target (targetExecuted === true),
 * 3) Mutation measurement completed and produced a numeric mutation score.
 */
/** mutation-score-v2 (PR #30): a run that is "partial" only because of timeouts is a complete measurement. */
function timeoutOnlyMeasurement(value: OutcomeEvidence): boolean {
    const counts = value.mutation?.counts as Record<string, unknown> | undefined;
    const count = (field: string) => Number.isSafeInteger(counts?.[field]) && Number(counts?.[field]) >= 0;
    return (value.mutationStatus === 'partial' || value.mutation?.status === 'partial') && value.mutation?.baselinePassed === true
        && Boolean(counts) && ['killed', 'survived', 'timeout', 'error', 'notRun', 'selected'].every(count)
        && Number(counts!.timeout) > 0 && counts!.error === 0 && counts!.notRun === 0 && counts!.available === counts!.selected
        && typeof value.mutationScore === 'number' && Number.isFinite(value.mutationScore);
}

export function isUsableOutcomeEvidence(value: OutcomeEvidence): boolean {
    if (value.evidenceValid === false) { return false; }
    if (value.failureCategory === 'environment' || value.failureCategory === 'tool') { return false; }
    const status = typeof value.terminalStatus === 'string' ? value.terminalStatus : '';
    if (!USABLE_ELIGIBLE_STATUSES.has(status)) { return false; }
    const hasDetailFields = value.execution !== undefined || value.scenarios !== undefined
        || value.coverage !== undefined || value.mutationStatus !== undefined
        || value.mutationScore !== undefined || value.retainedScore !== undefined || value.mutation !== undefined;
    if (!hasDetailFields) {
        return status === 'usable';
    }
    const executedInIsolation = (typeof value.execution === 'string' && value.execution.trim().length > 0)
        || (Array.isArray(value.scenarios) && value.scenarios.length > 0)
        || (typeof value.acceptedTest === 'string' && value.acceptedTest.trim().length > 0)
        || value.executionVerified === true;
    const targetExecuted = value.coverage?.targetExecuted === true
        || value.coverage?.assessment?.targetExecuted === true;
    const mutationCompleted = value.mutationStatus === 'complete'
        || value.mutation?.status === 'complete'
        || timeoutOnlyMeasurement(value)
        || (value.mutationStatus === undefined && value.mutation === undefined && typeof value.retainedScore === 'number');
    const hasNumericMutationScore = (typeof value.mutationScore === 'number' && Number.isFinite(value.mutationScore))
        || (typeof value.retainedScore === 'number' && Number.isFinite(value.retainedScore));
    return executedInIsolation && targetExecuted && mutationCompleted && hasNumericMutationScore;
}

/** Classifies target outcome into PR #3 tiers: quality-passed, usable, failed, environment-blocked, tool-blocked. */
export function classifyOutcomeTier(value: OutcomeEvidence): OutcomeTier {
    if (value.evidenceValid === false) { return 'failed'; }
    if (value.failureCategory === 'environment' || value.terminalStatus === 'environment-blocked') {
        return 'environment-blocked';
    }
    if (value.failureCategory === 'tool' || value.terminalStatus === 'tool-blocked') {
        return 'tool-blocked';
    }
    const state = typeof value.terminalStatus === 'string' ? value.terminalStatus : 'incomplete';
    if ((state === 'passed' || state === 'quality-passed')
        && value.validationMode !== 'execution'
        && (value.qualityAssessment?.fullyPassed === true || (state === 'quality-passed' && value.qualityAssessment === undefined))) {
        return 'quality-passed';
    }
    if (isUsableOutcomeEvidence(value)) {
        return 'usable';
    }
    return 'failed';
}

/** Scores and intermediate stage successes never certify the final outcome. */
export function presentOutcome(value: OutcomeEvidence): OutcomePresentation {
    const state = typeof value.terminalStatus === 'string' ? value.terminalStatus : 'incomplete';
    if (value.evidenceValid === false) { return { state, label: localize("未通過：來源已變更，舊證據失效"), kind: 'failed' }; }
    if (value.failureCategory === 'environment' || state === 'environment-blocked') {
        return { state, label: localize("未通過：匯入／環境受阻"), kind: 'failed' };
    }
    if (value.failureCategory === 'tool' || state === 'tool-blocked') {
        return { state, label: localize('未通過：驗證工具受阻'), kind: 'failed' };
    }
    if ((state === 'passed' || state === 'quality-passed') && value.validationMode !== 'execution' && value.qualityAssessment?.fullyPassed === true) {
        return { state, label: localize("完整通過"), kind: 'passed' };
    }
    if (state === 'execution-passed' && value.validationMode === 'execution' && value.executionVerified === true) {
        return { state, label: localize("執行驗證通過；未執行突變，完整品質尚未驗證"), kind: 'executed' };
    }
    const labels: Record<string, [string, OutcomePresentation['kind']]> = {
        running: [localize("執行中，尚未判定"), 'pending'],
        failed: [localize("未通過：執行或驗證失敗"), 'failed'],
        usable: [localize("未通過：後續失敗，已保留先前測試"), 'executed'],
        'retained-after-failure': [localize("未通過：後續失敗，已保留先前測試"), 'failed'],
        'execution-passed-review-incomplete': [localize("未完成：執行達標，審查未完成"), 'pending'],
        'review-blocked': [localize("未通過：最新候選審查未批准"), 'pending'],
        'quality-incomplete': [localize("未通過：品質要求未完成"), 'pending'],
        'round-limit': [localize("未通過：已達輪次上限"), 'pending'],
        stagnated: [localize("未通過：連續多輪未改善"), 'pending'],
        'no-mutation-candidates': [localize("未評分：沒有突變候選"), 'skipped'],
        'dummy-skipped': [localize("已略過：Dummy，未計入通過"), 'skipped'],
        'stub-smoke-generated': [localize("僅產生 Smoke Test，未計入通過"), 'skipped'],
        'stub-skipped': [localize("已略過：無法建立測試初始化"), 'skipped'],
        cancelled: [localize("已中止，未計入通過"), 'pending'],
        'policy-not-run': [localize('因批次停止政策未執行'), 'skipped'],
        'source-changed': [localize("未通過：來源已變更"), 'failed']
    };
    const [label, kind] = labels[state] || [localize("未完成：缺少完整通過證據"), 'pending'];
    return { state, label, kind };
}

/** Retain the historical demo display without applying it to the AI review gate. */
export function presentSummaryOutcome(value: OutcomeEvidence): OutcomePresentation {
    const outcome = presentOutcome(value);
    if (value.workflowVersion !== 'ai-reviewed-loop-v1'
        && outcome.state === 'execution-passed-review-incomplete' && outcome.kind === 'pending') {
        return { ...outcome, label: value.validationMode !== 'execution' && value.qualityAssessment?.toolsSatisfied === true
            ? localize("測試執行與量測達標") : localize("未完成：缺少完整通過證據") };
    }
    return outcome;
}

export function withOutcomeHeader(body: string, evidence: OutcomeEvidence): string {
    const outcome = presentOutcome(evidence);
    return localize("## 最終結果：{0}\n\n", outcome.label)
        + (Number.isSafeInteger(evidence.failureCount) && Number.isSafeInteger(evidence.failureLimit)
            ? `failureCount: ${evidence.failureCount}; failureLimit: ${evidence.failureLimit}; stopReason: ${String(evidence.stopReason || 'none')}\n\n`
                + `effectiveSettings: ${JSON.stringify(evidence.effectiveSettings)}\n\n` : '')
        + (evidence.validationMode === 'execution'
            ? localize("> **突變測試未執行：本次選擇「僅執行驗證」。** 需要突變測試時，請將「驗證目標」切換成「完整品質驗證（含突變）」並重新執行；不能把本次結果直接改標為完整通過。\n\n") : '')
        + localize("> 下方 passed／OK 僅描述個別階段或一次測試執行；覆蓋率與突變分數不是整體通過判定。\n\n")
        + body;
}

export function stageLabel(status: string): string {
    return status === 'passed' ? localize("此階段通過（非最終結果）") : status;
}

/** Human progress messages never turn intermediate acceptance into certification. */
export function describeStageEvent(stage: string, status: string, detail: unknown, mode: 'full' | 'execution' = 'full'): string {
    const candidateDetail = detail && typeof detail === 'object' && !Array.isArray(detail)
        ? detail as Record<string, unknown> : {};
    if (stage === 'writer-seed-input') {
        if (status === 'grounded') { return localize('種子輸入已對應選定受控案例；仍須執行與審查，尚非通過。'); }
        if (status === 'unknown') { return localize('種子輸入無法由靜態事實核實；繼續執行與審查，不推定通過。'); }
        const reasons: Record<string, string> = {
            'writer-seed-method-count': localize('種子需一個測試方法'),
            'writer-seed-call-count': localize('種子需一個可定位的目標呼叫'),
            'writer-seed-input-mismatch': localize('輸入未對應選定受控案例'),
            'writer-seed-identity-mismatch': localize('來源、執行與目標身分不一致')
        };
        const reason = typeof candidateDetail.reasonCode === 'string' ? reasons[candidateDetail.reasonCode] : undefined;
        if (status === 'rejected' && reason) { return localize('種子輸入契約未通過：{0}；交 Writer 修訂。', reason); }
    }
    if ((stage === 'candidate-artifact' || stage === 'structure') && status === 'rejected'
        && (candidateDetail.withheldReason === 'not-extracted-python'
            || candidateDetail.reasonCode === 'response-not-extracted-python')) {
        return localize('回覆未能抽取為 Python 測試候選；尚未進入 import 或測試方法檢查，交 Writer 修正回覆格式。');
    }
    if (stage === 'model-runtime' && status === 'allocation-differs') {
        const metrics = detail && typeof detail === 'object' && !Array.isArray(detail)
            ? detail as Record<string, unknown> : {};
        if (['contextWindow', 'lastObservedRuntimeContextTokens'].every(key => Number.isSafeInteger(metrics[key])
            && Number(metrics[key]) > 0)) {
            return localize('本次請求容量 {0} 與最近觀測的已載入容量 {1} 不同，Ollama 可能重載模型；已保留你的容量選擇，這不是實際輸入 token 數。',
                metrics.contextWindow, metrics.lastObservedRuntimeContextTokens);
        }
    }
    if (stage === 'model-runtime' && ['context-grown', 'context-growth-requested'].includes(status)) {
        const metrics = detail && typeof detail === 'object' && !Array.isArray(detail)
            ? detail as Record<string, unknown> : {};
        if (['previousContextWindow', 'contextWindow', 'modelContextLimit'].every(key =>
            Number.isSafeInteger(metrics[key]) && Number(metrics[key]) > 0)) {
            return status === 'context-grown'
                ? localize('本次容量由 {0} 增加至 {1}（上限 {2}）；新容量角色已驗證，已儲存選擇保留。',
                    metrics.previousContextWindow, metrics.contextWindow, metrics.modelContextLimit)
                : localize('完整提示超額，準備將本次容量由 {0} 增加至 {1}（上限 {2}），先重驗角色。',
                    metrics.previousContextWindow, metrics.contextWindow, metrics.modelContextLimit);
        }
    }
    if (stage === 'model-request' && status === 'timing') {
        const timing = formatModelRequestTiming(detail);
        if (timing) { return timing; }
    }
    if (stage === 'model-request' && status === 'budget-exceeded') {
        const metrics = detail && typeof detail === 'object' && !Array.isArray(detail)
            ? detail as Record<string, unknown> : {};
        const capacity = formatPromptCapacity(metrics.capacity, true);
        if (capacity) { return capacity; }
        const keys = ['estimatedInputTokens', 'inputBudget', 'reservedInputTokens', 'contextWindow'] as const;
        if (keys.every(key => Number.isSafeInteger(metrics[key]) && Number(metrics[key]) >= 0)
            && Number.isSafeInteger(Number(metrics.estimatedInputTokens) + Number(metrics.reservedInputTokens))) {
            const roles = ['writer', 'writer-revision', 'reviewer', 'bug-fixer', 'analyst-planning', 'analyst-quality'];
            const role = typeof metrics.role === 'string' && roles.includes(metrics.role)
                ? metrics.role : localize('模型角色');
            const excess = Math.max(0, Number(metrics.estimatedInputTokens) + Number(metrics.reservedInputTokens) - Number(metrics.inputBudget));
            return localize('提示超出預算：{0}，估計輸入 {1} + 補正預留 {2}，上限 {3}，超出 {4} tokens（Context {5}）；未送出模型請求',
                role, metrics.estimatedInputTokens, metrics.reservedInputTokens, metrics.inputBudget, excess, metrics.contextWindow);
        }
        return localize('提示超出輸入預算；完整證據已保留，未送出模型請求');
    }
    if (stage === 'model-capacity' && status === 'assessed') {
        const capacity = formatPromptCapacity(detail);
        if (capacity) { return capacity; }
    }
    const value = detail as { reason?: unknown; diagnostics?: unknown; role?: unknown; focus?: unknown; globalProgress?: unknown } | undefined;
    if (stage === 'quality-experiment' && value?.focus) {
        if (status === 'resolved') { return localize('實測確認指定品質缺口已解決；整體品質仍須另外判定'); }
        if (status === 'unavailable') { return localize('指定品質缺口缺少可比較量測，不能判定已解決'); }
        if (status === 'unchanged') {
            return localize('指定補測缺口尚未解決；保留觀測交 AI 修訂')
                + (value.globalProgress === 'improved' ? localize('；其他量測有改善，但未算此缺口已解決') : '');
        }
    }
    const reason = typeof value?.reason === 'string' ? value.reason.replace(/[\r\n]+/g, ' ').slice(0, 400) : '';
    const diagnostics = Array.isArray(value?.diagnostics)
        ? value.diagnostics.filter(item => typeof item === 'string' && /^[a-z0-9-]+$/.test(item)).join(', ') : '';
    const labels: Record<string, string> = {
        'model-runtime:context-growth-blocked': localize('容量無法增加：上限未知、已到頂或完整提示仍無法容納；證據保留，未送出正式請求。'),
        'model-runtime:qualification-failed': localize('容量增加後的角色資格未通過；未沿用舊容量認證。'),
        'context-qualification:requested': localize('正在重新驗證新容量的角色能力；尚未執行正式測試。'),
        'context-qualification:completed': localize('新容量角色探針已回覆；仍須檢查資格契約。'),
        'mutation-engine:selected': localize("已選定突變引擎，等待量測"),
        'mutation-engine:failed': localize("突變引擎預檢失敗：{0}；已停止，未更換引擎", reason || localize("請查看報告中的拒絕原因")),
        'mutation:started': localize("正在隔離執行突變；完成後才能判定分數"),
        'numeric-skill:planned': localize("正在以數值計算技能核對失敗測資"),
        'numeric-skill:verified': localize("計算與同輸入隔離觀測一致；證據交 AI 修訂，工具不改寫測試"),
        'numeric-skill:unverified': localize("計算缺少一致的同輸入觀測；保留原測資與修復流程"),
        'numeric-skill:unsupported': localize("此案例超出數值技能支援範圍；保留原修復流程"),
        'numeric-skill:unavailable': localize("數值技能未完成；保留原修復流程"),
        'writer-seed:started': localize("先獨立執行模型的最小測試；工具不附加測試"),
        'writer-seed:accepted': localize("模型測試已獨立通過並保存；等待 Reviewer 審查批准"),
        'quality-experiment:observed': localize("已取得補測觀測；交 AI 撰寫測試，再執行與審查"),
        'quality-experiment-baseline:passed': localize("工具案例已獨立通過；此紀錄不代表 AI 測試已獲批准"),
        'quality-evidence:writer-required': localize("觀測已備妥；由 Writer 補寫測試，工具不合併測試"),
        'quality-experiment:improved': localize("實測確認品質缺口減少"),
        'quality-experiment:unchanged': localize('指定補測缺口尚未解決；保留觀測交 AI 修訂'),
        'quality-experiment:resolved': localize('實測確認指定品質缺口已解決；整體品質仍須另外判定'),
        'quality-experiment:unavailable': localize('指定品質缺口缺少可比較量測，不能判定已解決'),
        'quality-experiment:deferred': localize('指定補測缺口尚未解決；若有其他實測缺口則優先處理，突變分母不變'),
        'passing-tests:preservation-rejected': localize('修訂未通過既有案例保護檢查；已拒絕修訂，保留原測試'),
        'quality-novelty:duplicate': localize("沒有新的測試情境；停止重複量測並保留基線"),
        'reviewer:repair-requested': localize("審查契約無效；在原時限內僅要求一次修正"),
        'reviewer:approved': localize("Reviewer 已批准此版測試；可進入突變量測，尚非完整通過"),
        'reviewer:rejected': localize("Reviewer 提出待處理問題；交 Writer 修訂後重新執行與審查"),
        'candidate-artifact:rejected': localize("已記錄拒絕原因；可保存的測試候選附於失敗報告"),
        'candidate-methods:inventoried': localize('已盤點候選 AST 測試方法；數量不代表測試通過'),
        'candidate-methods:unavailable': localize('候選 AST 方法盤點未完成；方法數標示未知，不當成零'),
        'structure:passed': localize("測試結構、目標呼叫與斷言證據檢查通過；尚未判定完整品質"),
        'structure:rejected': localize("測試候選未通過檢查：{0}；交 Writer 修訂，修訂額度用盡則停止本候選", reason || localize("請查看報告中的拒絕原因")),
        'scenarios:observed': localize("已記錄本次實際執行的測試情境"),
        'coverage:measured': localize("已取得覆蓋率量測；是否達標另行判定"),
        'validation:passed': mode === 'execution' ? localize("本次隔離測試執行通過；本模式不執行品質審查與突變")
            : localize("本次隔離測試執行通過；審查與突變品質尚須判定"),
        'validation:accepted': mode === 'execution' ? localize("保留可執行候選；本模式不執行突變，不代表完整品質通過")
            : localize("保留可執行候選；須取得此版審查批准才可量測突變，不代表完整通過"),
        'executable-baseline:checkpointed': localize("已保存可執行測試及目前審查狀態；突變可能尚未量測"),
        'executable-baseline:restored': localize('已恢復保留測資與執行證據；後續修訂沿用此基線，未產生新量測'),
        'model-request:requested': localize("已送出模型請求"),
        'model-request:completed': localize("模型已回覆；內容仍須驗證"),
        'reviewer:invalid-response': localize("審查回覆未通過契約檢查{0}；不採用該建議", diagnostics ? `（${diagnostics}）` : ''),
        'reviewer:unavailable': localize("審查未完成；保留已通過執行的測試，本候選不進入突變"),
        'reviewer:suspended': localize("連續審查失敗，停止額外請求；審查仍標為未完成")
    };
    return labels[`${stage}:${status}`] || stageLabel(status);
}
