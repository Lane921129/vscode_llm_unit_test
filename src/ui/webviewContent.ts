import { localize } from '../i18n/core';
import { resolveTestFocus } from '../pipeline/testFocus';
import { MAX_EXECUTION_TIMEOUT_SECONDS } from '../pipeline/executionTimingSettings';
import { planAnalysisTargetBudget } from '../pipeline/targetBudget';

export function getWebviewContent(t: (key: string, ...args: any[]) => string, currentLang: string = 'auto', currentStrategy: string = 'auto', ollamaBaseUrl: string = 'http://127.0.0.1:11434', validationMode: string = 'full', mutationEngine: string = 'builtin', mutationWorkers: number = 2, requireRoleQualification: boolean = false,
    pipeline: { version: string; specOracle: string; qualityAnalyst?: string; caseTableReview?: string; edgeVariants?: string;
        extendedVariants?: string; callChecks?: string; staticChecks?: string; bugPatterns?: string; oracleRouting?: string; commentSpec?: string; requirementsFile: string } = { version: 'v1', specOracle: 'auto', qualityAnalyst: 'auto', requirementsFile: '' },
    thinkingMode: string = 'provider-default') {
    const attribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const isV2 = pipeline.version === 'v2-case-table';
    const selectedFocus = resolveTestFocus(currentStrategy);
    const selectedEngine = ['builtin', 'mutatest', 'mutmut', 'auto'].includes(mutationEngine) ? mutationEngine : 'builtin';
    const selectedWorkers = Number.isInteger(mutationWorkers) && mutationWorkers >= 1 && mutationWorkers <= 4 ? mutationWorkers : 2;
    const checkSettings = (['extendedVariants', 'callChecks', 'staticChecks', 'bugPatterns', 'commentSpec'] as const).map(key =>
        `<label for="pipeline-${key}">${t('ui.' + key)}</label><select id="pipeline-${key}">`
        + `<option value="auto" ${pipeline[key] === 'off' ? '' : 'selected'}>${t('ui.edgeVariantsAuto')}</option>`
        + `<option value="off" ${pipeline[key] === 'off' ? 'selected' : ''}>${t('ui.edgeVariantsOff')}</option></select>`).join('');
    return `
<!DOCTYPE html>
<html lang="${t('ui.documentLanguage')}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${t('ui.title')}</title>
    <style>
        body { font-family: var(--vscode-font-family); padding: 10px; color: var(--vscode-foreground); }
        h3 { border-bottom: 1px solid var(--vscode-editorGroup-border); padding-bottom: 5px; }
        
        details {
            margin-bottom: 10px;
            border: 1px solid var(--vscode-editorGroup-border);
            border-radius: 4px;
            background-color: var(--vscode-editor-background);
        }
        summary {
            padding: 8px;
            cursor: pointer;
            font-weight: bold;
            background-color: var(--vscode-sideBarSectionHeader-background);
            user-select: none;
            outline: none;
        }
        summary:hover {
            background-color: var(--vscode-list-hoverBackground);
        }
        .content {
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 5px;
        }

        label { margin-top: 5px; font-weight: 500; font-size: 13px; }
        input, select, textarea {
            width: 100%;
            padding: 5px;
            margin-top: 3px;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            box-sizing: border-box;
            border-radius: 2px;
        }
        button {
            margin-top: 10px;
            padding: 6px;
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            cursor: pointer;
            border-radius: 2px;
        }
        button:hover { background: var(--vscode-button-hoverBackground); }
        
        .flex-row {
            display: flex;
            gap: 5px;
            align-items: center;
            width: 100%;
        }
        
        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 5px;
            font-size: 13px;
        }
        th, td {
            border: 1px solid var(--vscode-editorGroup-border);
            padding: 5px;
            text-align: left;
        }
        th {
            background-color: var(--vscode-sideBarSectionHeader-background);
        }
        .score-badge {
            background: #238636;
            color: white;
            padding: 2px 6px;
            border-radius: 10px;
            font-size: 11px;
            font-weight: bold;
        }

        .result-card {
            background: var(--vscode-editor-background);
            border: 1px solid var(--vscode-editorGroup-border);
            border-radius: 4px;
            padding: 7px 9px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            box-sizing: border-box;
            transition: background 0.15s ease;
        }
        .result-card:hover {
            background: var(--vscode-list-hoverBackground);
        }
        .result-header {
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 6px;
        }
        .result-title {
            display: flex;
            align-items: flex-start;
            gap: 6px;
            font-weight: 600;
            font-size: 12px;
            min-width: 0;
            width: 100%;
        }
        .result-title .row-sel {
            flex: 0 0 auto;
        }
        .result-label {
            min-width: 0;
            overflow-wrap: anywhere;
            word-break: normal;
            line-height: 1.45;
        }
        .result-label > span {
            display: block;
        }
        .result-metrics {
            min-width: 0;
            margin-left: 22px;
        }
        .result-badges {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
            justify-content: flex-start;
            max-width: 100%;
        }
        .result-status {
            font-size: 11px;
            color: var(--vscode-descriptionForeground);
            margin-left: 22px;
            line-height: 1.35;
            word-break: break-word;
        }
        details.file-group summary {
            background: var(--vscode-sideBarSectionHeader-background);
            border-radius: 4px;
            padding: 7px 10px;
            font-size: 12px;
            cursor: pointer;
            user-select: none;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 6px;
        }
        details.file-group summary:hover {
            background: var(--vscode-list-hoverBackground);
        }
        .file-group-title {
            min-width: 0;
            overflow-wrap: anywhere;
            word-break: normal;
        }
        .file-group-title small {
            display: inline-block;
        }
        .dashboard-view-toolbar {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            align-items: center;
            margin-bottom: 8px;
        }
        .dashboard-view-toolbar button {
            white-space: nowrap;
        }
        details.file-group .group-content {
            padding: 6px 4px 4px 10px;
            display: flex;
            flex-direction: column;
            gap: 5px;
        }

        #log-area {
            height: 300px;
            resize: vertical;
            font-family: 'Consolas', monospace;
            font-size: 12px;
            white-space: pre-wrap;
        }
    </style>
</head>
<body>
    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--vscode-editorGroup-border); padding-bottom: 5px; margin-bottom: 10px;">
        <h3 style="border: none; margin: 0; padding: 0;">${t('ui.title')}</h3>
        <select id="lang-select" style="width: auto; padding: 2px 5px; margin: 0; font-size: 11px;">
            <option value="auto" ${currentLang === 'auto' ? 'selected' : ''}>Auto (VS Code)</option>
            <option value="zh-tw" ${currentLang === 'zh-tw' ? 'selected' : ''}>繁體中文</option>
            <option value="en" ${currentLang === 'en' ? 'selected' : ''}>English</option>
        </select>
    </div>
    
    <details id="section-env" open style="margin-bottom:10px;">
        <summary>${t('ui.sectionEnv')}</summary>
        <div class="content">
            <label style="margin-top:0;">${t('ui.env')}</label>
            <select id="env-type">
                <option value="cloud">${t('ui.envCloud')}</option>
                <option value="local">${t('ui.envLocal')}</option>
                <option value="custom">${t('ui.envCustom')}</option>
            </select>
            
            <div id="cloud-ui">
                <label>${t('ui.savedCloud')}</label>
                <div class="flex-row">
                    <select id="api-key-select"><option value="">${t('ui.selectSetting')}</option></select>
                </div>

                <label style="margin-top:5px;">${t('ui.keyName')}</label>
                <input type="text" id="new-key-name" placeholder="${t('ui.keyNameHint')}">
                <label>API Model</label>
                <input type="text" id="new-key-model" placeholder="${t('ui.modelHint')}">
                <label>${t('ui.apiKey')}</label>
                <div class="flex-row">
                    <input type="password" id="new-key-value" placeholder="Google AI Studio API Key">
                    <button id="btn-save-key" style="margin-top:0; width:60px; flex-shrink:0;">Save</button>
                    <button id="btn-del-key" style="margin-top:0; width:40px; flex-shrink:0; background:#a82a2a;">Del</button>
                    <button id="btn-test-cloud" style="margin-top:0; width:40px; flex-shrink:0; background:#007acc;">${t('ui.testConnection')}</button>
                </div>
            </div>

            <div id="local-ui" style="display:none;">
                <label>${t('ui.ollamaUrl')}</label>
                <div class="flex-row">
                    <input type="text" id="ollama-url" value="${attribute(ollamaBaseUrl)}" placeholder="http://127.0.0.1:11434">
                    <button id="btn-save-ollama-url" style="width:50px; flex-shrink:0;">${t('ui.saveConfig')}</button>
                </div>

                <label style="margin-top:5px;">${t('ui.modelName')}</label>
                <div class="flex-row">
                    <select id="model-select" style="flex:1;"><option value="">-- Loading --</option></select>
                    <button id="btn-test-local" style="margin-top:0; width:40px; flex-shrink:0; background:#007acc;">${t('ui.testConnection')}</button>
                </div>
                <button id="btn-refresh-models" style="width:100%;">🔄 Refresh Models</button>

                <label for="runtime-context-tokens">${t('ui.runtimeContextLabel')}</label>
                <div class="flex-row">
                    <input id="runtime-context-tokens" type="number" value="0" min="0" step="1" disabled>
                    <button id="btn-save-runtime-context" style="margin-top:0; flex-shrink:0;" disabled>${t('ui.runtimeContextSave')}</button>
                </div>
                <p>${t('ui.runtimeContextHint')}</p>
                <p id="runtime-context-status" role="status" aria-live="polite" style="white-space:pre-line;"></p>

                <label for="thinking-mode">${t('ui.thinkingMode')}</label>
                <select id="thinking-mode">
                    <option value="provider-default" ${thinkingMode === 'disabled' ? '' : 'selected'}>${t('ui.thinkingProviderDefault')}</option>
                    <option value="disabled" ${thinkingMode === 'disabled' ? 'selected' : ''}>${t('ui.thinkingDisabled')}</option>
                </select>
            </div>

            <div id="custom-ui" style="display:none;">
                <label>${t('ui.customApi')}</label>
                <select id="custom-api-select"><option value="">-- Select --</option></select>
                
                <label style="margin-top:5px;">${t('ui.label')}</label>
                <input type="text" id="custom-name" placeholder="Label">
                
                <label>API Base URL</label>
                <input type="text" id="custom-url" placeholder="https://api.openai.com/v1/chat/completions">
                
                <label>${t('ui.modelName')}</label>
                <input type="text" id="custom-model" placeholder="gpt-4o">
                
                <label>${t('ui.apiKey')}</label>
                <input type="password" id="custom-key" placeholder="Bearer Token">
                
                <div class="flex-row">
                    <button id="btn-save-custom" style="flex:1;">💾 Save</button>
                    <button id="btn-test-custom" style="flex:0.8; background:#007acc;">🔗 ${t('ui.testConnection')}</button>
                    <button id="btn-del-custom" style="flex:0.8; background:#a82a2a;">🗑️ Del</button>
                </div>
            </div>

            <div id="role-qualification-summary" role="status" style="display:none; margin-top:6px; font-size:11px; padding:4px 8px; border-radius:4px; background:var(--vscode-editor-inactiveSelectionBackground); border:1px solid var(--vscode-editorGroup-border);"></div>
        </div>
    </details>

    <details id="section-test-data" open style="margin-bottom:10px;">
        <summary>${t('ui.sectionTestData')}</summary>
        <div class="content">
            <label style="margin-top:0;">📂 ${t('ui.projectPath')}</label>
            <div class="flex-row">
                <input type="text" id="project-path" readonly placeholder="${t('ui.projectPath')}">
                <button id="btn-browse-proj" style="width:40px; flex-shrink:0;">...</button>
            </div>

            <div id="single-target-controls" style="margin-top:6px;">
                <label>${t('ui.file')}</label>
                <select id="file-select"><option value="">${t('ui.allFiles')}</option></select>

                <label style="margin-top:8px;">${t('ui.function')}</label>
                <select id="func-select" disabled><option value="">all</option></select>

                <div id="func-checkbox-controls" style="display:flex; gap:6px; margin-top:6px; align-items:center;">
                    <button type="button" id="btn-func-select-all" style="flex:1; margin:0; padding:4px 6px; font-size:11px;" disabled>${t('ui.checkAllFunctionsInFile')}</button>
                    <button type="button" id="btn-func-deselect-all" style="flex:1; margin:0; padding:4px 6px; font-size:11px;" disabled>${t('ui.uncheckAll')}</button>
                    <span id="func-selected-counter" style="font-size:11px; opacity:0.85; white-space:nowrap;"></span>
                    <button type="button" id="btn-add-targets" style="flex:1.2; margin:0; padding:4px 6px; font-size:11px;" disabled>${t('ui.addTargets')}</button>
                </div>
                <div id="func-checkbox-list" style="max-height:140px; overflow-y:auto; margin-top:6px; border:1px solid var(--vscode-editorGroup-border); border-radius:4px; padding:4px 6px; display:none;"></div>
            </div>

            <div id="target-list-section" style="margin-top:10px; border-top:1px solid var(--vscode-editorGroup-border); padding-top:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <p id="target-list-count" style="margin:0; font-weight:600; color:var(--vscode-foreground);">${t('ui.targetListCount', 0)}</p>
                    <button type="button" id="btn-clear-targets" style="width:auto; margin:0; padding:3px 8px; font-size:11px;" disabled>${t('ui.clearTargets')}</button>
                </div>
                <div id="target-list-container" style="max-height:160px; overflow-y:auto; margin-top:6px; display:flex; flex-direction:column; gap:4px;"></div>
                <p id="target-list-status" role="status" aria-live="polite" style="margin-top:4px;"></p>
                <div class="flex-row" style="margin-top:6px; gap:6px;">
                    <button type="button" id="btn-import-targets" style="flex:1; margin:0; padding:4px 8px; font-size:11px;">${t('ui.importTargets')}</button>
                    <button type="button" id="btn-export-targets" style="flex:1; margin:0; padding:4px 8px; font-size:11px;" disabled>${t('ui.exportTargets')}</button>
                </div>
            </div>

            <div style="margin-top:10px; border-top:1px solid var(--vscode-editorGroup-border); padding-top:8px;">
                <label style="margin-top:0;">📂 ${t('ui.outputDir')}</label>
                <div class="flex-row">
                    <input type="text" id="output-path" readonly placeholder="Default">
                    <button id="btn-browse-out" style="width:40px; flex-shrink:0;">...</button>
                </div>
            </div>
        </div>
    </details>

    <details id="section-test-method" open style="margin-bottom:10px;">
        <summary>${t('ui.sectionTestMethod')}</summary>
        <div class="content">
            <div class="flex-row" style="align-items:center; justify-content:space-between;">
                <label for="pipeline-version" style="margin:0;">${t('ui.pipelineVersion')}</label>
                <button type="button" id="btn-pipeline-help" title="${attribute(t('ui.pipelineHelpTitle'))}" style="margin:0; width:22px; height:22px; padding:0; line-height:20px; text-align:center; font-weight:bold; border-radius:50%; flex-shrink:0;">?</button>
            </div>
            <select id="pipeline-version">
                <option value="v1" ${isV2 ? '' : 'selected'}>${t('ui.pipelineV1')}</option>
                <option value="v2-case-table" ${isV2 ? 'selected' : ''}>${t('ui.pipelineV2')}</option>
            </select>
            <p id="pipeline-version-summary" style="margin:2px 0 6px 0; font-size:11px; opacity:0.85;"></p>
            <div id="pipeline-help-panel" style="display:none; margin:4px 0 8px 0; padding:8px; border:1px solid var(--vscode-editorGroup-border); border-radius:4px; background:var(--vscode-editor-inactiveSelectionBackground); font-size:12px; line-height:1.4;">
                <div style="margin-bottom:6px;"><strong>${t('ui.pipelineV1')}</strong><br>${t('ui.pipelineV1Summary')}</div>
                <div style="margin-bottom:6px;"><strong>${t('ui.pipelineV2')}</strong><br>${t('ui.pipelineV2Summary')}</div>
                <div><strong>💡 ${t('ui.pipelineSuggestion')}</strong></div>
            </div>

            <div id="v2-settings" style="display:${isV2 ? 'block' : 'none'};">
                <label for="spec-oracle">${t('ui.specOracle')}</label>
                <select id="spec-oracle">
                    <option value="auto" ${pipeline.specOracle === 'off' ? '' : 'selected'}>${t('ui.specOracleAuto')}</option>
                    <option value="off" ${pipeline.specOracle === 'off' ? 'selected' : ''}>${t('ui.specOracleOff')}</option>
                </select>
                <label for="quality-analyst" style="margin-top:8px;">${t('ui.qualityAnalyst')}</label>
                <select id="quality-analyst">
                    <option value="auto" ${pipeline.qualityAnalyst === 'off' ? '' : 'selected'}>${t('ui.qualityAnalystAuto')}</option>
                    <option value="off" ${pipeline.qualityAnalyst === 'off' ? 'selected' : ''}>${t('ui.qualityAnalystOff')}</option>
                </select>
            </div>

            <label for="validation-mode" style="margin-top:8px;">${t('ui.validationScope')}</label>
            <select id="validation-mode">
                <option value="full" ${validationMode === 'full' ? 'selected' : ''}>${t('ui.fullValidation')}</option>
                <option value="execution" ${validationMode === 'execution' ? 'selected' : ''}>${t('ui.executionValidation')}</option>
            </select>
            <p id="validation-scope" role="status" aria-live="polite" style="margin:2px 0 6px 0;"></p>

            <button type="button" id="btn-apply-demo-settings" style="margin-top:8px; width:100%; font-size:12px; background:var(--vscode-button-secondaryBackground, #3a3d41); color:var(--vscode-button-secondaryForeground, #ffffff);">⚙️ ${t('ui.applyDemoSettings')}</button>
        </div>
    </details>

    <details id="section-basic-settings" open style="margin-bottom:10px;">
        <summary>${t('ui.sectionBasicSettings')}</summary>
        <div class="content">
            <label for="prompt-strategy">🧠 ${t('ui.testFocus')}</label>
            <select id="prompt-strategy" style="margin-bottom: 4px;">
                <option value="full" ${selectedFocus === 'full' ? 'selected' : ''}>${t('ui.focusFull')}</option>
                <option value="boundary" ${selectedFocus === 'boundary' ? 'selected' : ''}>${t('ui.focusBoundary')}</option>
                <option value="coverage" ${selectedFocus === 'coverage' ? 'selected' : ''}>${t('ui.focusCoverage')}</option>
                <option value="mutation" ${selectedFocus === 'mutation' ? 'selected' : ''}>${t('ui.focusMutation')}</option>
            </select>
            <p id="focus-mutation-hint" style="display:none; color:var(--vscode-editorWarning-foreground, #cca700); font-size:11px; margin:2px 0 4px 0;">${t('ui.focusMutationQualityAnalystOff')}</p>
            <p>${t('ui.focusGuide')}</p>

            <div style="border-top:1px solid var(--vscode-editorGroup-border); margin-top:8px; padding-top:8px;">
                <label style="margin-top:0;">${t('ui.maxLoops')}${t('ui.fullModeSuffix')}</label>
                <input type="number" id="max-loop" value="5" min="1">
                <label>${localize('單一目標最多失敗次數（第一次失敗算 1 次）')}</label>
                <input type="number" id="failure-limit" value="5" min="1" step="1">
                <label>${localize('品質無改善上限（0 關閉）')}</label>
                <input type="number" id="quality-no-improvement-limit" value="3" min="0" step="1">
                <label>${localize('批次失敗目標上限（0 不中止整批）')}</label>
                <input type="number" id="batch-failure-limit" value="0" min="0" step="1">
                <p id="target-request-budget" role="status"></p>
            </div>

            <label for="mutation-workers" style="margin-top:8px;">${t('ui.mutationWorkers')}${t('ui.fullModeSuffix')}</label>
            <input type="number" id="mutation-workers" value="${selectedWorkers}" min="1" max="4" step="1">

            <label style="margin-top:8px;">${t('ui.mutpyTimeout')}${t('ui.fullModeSuffix')}</label>
            <input type="number" id="mutpy-timeout" value="60" min="1" style="width:100%;">

            <label for="timeout-sec" style="margin-top:8px;">${localize('單次 API 等待上限（秒）')}</label>
            <input type="number" id="timeout-sec" value="60" min="1" max="${MAX_EXECUTION_TIMEOUT_SECONDS}" step="1" style="width:100%;">
            <label for="target-timeout-sec" style="margin-top:8px;">${localize('每個函式總時間上限（秒）')}</label>
            <input type="number" id="target-timeout-sec" value="600" min="0.001" max="${MAX_EXECUTION_TIMEOUT_SECONDS}" step="0.001" style="width:100%;">
            <p id="execution-timing-status" role="status" aria-live="polite"></p>
            <p>${localize('總時間包含預檢、模型等待、重試、測試與突變；每個函式開始後固定期限，重試不會重新計時。開始測試時保存設定；最多 86400 秒（24 小時）。')}</p>
        </div>
    </details>

    <details id="advanced-settings-details" style="margin-bottom:12px;">
        <summary>${t('ui.advancedSettings')}</summary>
        <div class="content">
            <label for="mutation-engine">${t('ui.mutationEngine')}${t('ui.fullModeSuffix')}</label>
            <select id="mutation-engine">
                <option value="auto" ${selectedEngine === 'auto' ? 'selected' : ''}>${t('ui.mutationAuto')}</option>
                <option value="builtin" ${selectedEngine === 'builtin' ? 'selected' : ''}>${t('ui.mutationBuiltin')}</option>
                <option value="mutatest" ${selectedEngine === 'mutatest' ? 'selected' : ''}>${t('ui.mutationMutatest')}</option>
                <option value="mutmut" ${selectedEngine === 'mutmut' ? 'selected' : ''}>${t('ui.mutationMutmut')}</option>
            </select>
            <p>${t('ui.mutationEngineHint')}</p>

            <div id="v2-review-settings" style="display:${isV2 ? 'block' : 'none'};">
                <label for="case-table-review">${t('ui.caseTableReview')}</label>
                <select id="case-table-review">
                    <option value="auto" ${pipeline.caseTableReview === 'off' ? '' : 'selected'}>${t('ui.caseTableReviewAuto')}</option>
                    <option value="off" ${pipeline.caseTableReview === 'off' ? 'selected' : ''}>${t('ui.caseTableReviewOff')}</option>
                </select>
                <label for="oracle-routing">${t('ui.oracleRouting')}</label>
                <select id="oracle-routing">
                    <option value="suspicious-first" ${pipeline.oracleRouting === 'all-rows' ? '' : 'selected'}>${t('ui.oracleRoutingSuspicious')}</option>
                    <option value="all-rows" ${pipeline.oracleRouting === 'all-rows' ? 'selected' : ''}>${t('ui.oracleRoutingAll')}</option>
                </select>
                <label for="edge-variants">${t('ui.edgeVariants')}</label>
                <select id="edge-variants">
                    <option value="auto" ${pipeline.edgeVariants === 'off' ? '' : 'selected'}>${t('ui.edgeVariantsAuto')}</option>
                    <option value="off" ${pipeline.edgeVariants === 'off' ? 'selected' : ''}>${t('ui.edgeVariantsOff')}</option>
                </select>
                ${checkSettings}
            </div>

            <div id="v2-advanced-requirements" style="border-top:1px solid var(--vscode-editorGroup-border); margin-top:8px; padding-top:8px;">
                <label for="requirements-file">${t('ui.requirementsFile')}</label>
                <div style="display:flex; gap:4px; margin-bottom:8px;">
                    <input id="requirements-file" type="text" readonly placeholder="${attribute(t('ui.requirementsFileNone'))}" value="${attribute(pipeline.requirementsFile)}" style="flex:1;">
                    <button id="requirements-file-pick" type="button">${t('ui.chooseRequirementsFile')}</button>
                    <button id="requirements-file-clear" type="button" title="${attribute(t('ui.clearRequirementsFile'))}">✕</button>
                </div>
            </div>

            <div style="border-top:1px solid var(--vscode-editorGroup-border); margin-top:8px; padding-top:8px;">
                <div class="flex-row">
                    <button id="btn-prepare-env" style="flex:1;">${t('ui.prepareProjectEnvironment')}</button>
                    <button id="btn-prepare-env-scope">${t('ui.prepareEnvironment')}</button>
                </div>
                <button id="btn-import-setup">${t('ui.importSetup')}</button>
                <button id="btn-resource-setup">${t('ui.resourceSetup')}</button>
                <label for="python-environment-status">${t('ui.pythonEnvironment')}</label>
                <textarea id="python-environment-status" readonly rows="3" placeholder="${t('ui.prepareEnvironmentHint')}"></textarea>
                
                <button id="btn-batch-scope" style="margin-top:8px;">${t('ui.chooseBatchSources')}</button>
                <p id="batch-scope-status" role="status">${t('ui.batchScopeGuide')}</p>
                <div id="batch-scope-targets-panel" style="display:none; margin-top:6px; border:1px solid var(--vscode-editorGroup-border); border-radius:4px; padding:6px;">
                    <p id="batch-scope-targets-hint" style="margin:0 0 6px 0;">${t('ui.batchScopeTargetsHint')}</p>
                    <div style="display:flex; gap:6px; margin-bottom:6px;">
                        <button type="button" id="btn-batch-func-select-all" style="flex:1; margin:0; padding:4px 8px; font-size:11px;">${t('ui.selectAll')}</button>
                        <button type="button" id="btn-batch-func-deselect-all" style="flex:1; margin:0; padding:4px 8px; font-size:11px;">${t('ui.deselectAll')}</button>
                        <button type="button" id="btn-exit-batch-scope" style="flex:1.4; margin:0; padding:4px 8px; font-size:11px;">${t('ui.exitBatchScopeMode')}</button>
                    </div>
                    <div id="batch-scope-targets-list" style="max-height:160px; overflow-y:auto;"></div>
                </div>
            </div>
        </div>
    </details>

    <div class="sidebar-section" id="section-actions" style="margin-bottom:12px; margin-top:10px;">
        <div class="flex-row" style="justify-content:space-between; gap:10px;">
            <button id="btn-run" style="flex:1;">${t('ui.runBtn')}</button>
            <button id="btn-abort" style="flex:1; background:#a82a2a; color:white; display:none;">${t('ui.abortBtn')}</button>
        </div>
        <p id="run-block-reason" role="status" aria-live="polite" style="display:none; margin-top:6px; color:var(--vscode-editorWarning-foreground);"></p>
    </div>

    <details id="confirmation-queue-details" style="margin-bottom:12px;">
        <summary>${t('ui.confirmationQueueTitle')} (<span id="confirmation-open-count">0</span>)</summary>
        <div class="content">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span id="confirmation-queue-status" style="font-size:11px; opacity:0.8;">${t('ui.confirmationQueueEmpty')}</span>
                <button type="button" id="btn-refresh-confirmations" style="margin:0; padding:2px 8px; font-size:11px;">${t('ui.confirmationRefresh')}</button>
            </div>
            <div id="confirmation-queue-list"></div>
        </div>
    </details>

    <details id="coverage-dashboard-details" open style="margin-bottom:12px;">
        <summary>${t('ui.coverageDashboard')}</summary>
        <div class="content">
            <!-- 顯示模式切換工具列 -->
            <div class="dashboard-view-toolbar">
                <div style="display:inline-flex; border:1px solid var(--vscode-editorGroup-border); border-radius:4px; overflow:hidden;">
                    <button type="button" id="btn-mode-flat" style="margin:0; padding:4px 10px; font-size:11px; background:var(--vscode-button-background); color:var(--vscode-button-foreground); border:none; cursor:pointer;" onclick="setViewMode('flat')">${t('ui.flatView')}</button>
                    <button type="button" id="btn-mode-grouped" style="margin:0; padding:4px 10px; font-size:11px; background:transparent; color:var(--vscode-foreground); border:none; cursor:pointer;" onclick="setViewMode('grouped')">${t('ui.groupedView')}</button>
                </div>
                <div id="grouped-tools" style="display:none; flex-wrap:wrap; gap:4px;">
                    <button type="button" style="margin:0; padding:3px 7px; font-size:10px;" onclick="setAllGroupsOpen(true)">${t('ui.expandAll')}</button>
                    <button type="button" style="margin:0; padding:3px 7px; font-size:10px;" onclick="setAllGroupsOpen(false)">${t('ui.collapseAll')}</button>
                </div>
            </div>

            <!-- 指標與符號說明列 (Legend) -->
            <div style="font-size:11px; opacity:0.85; display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:var(--vscode-editor-inactiveSelectionBackground); padding:4px 8px; border-radius:3px; margin-bottom:6px;" title="${t('ui.metricHint')}">
                <span title="${t('ui.mutationHint')}">🧬 <strong>${t('ui.mutationScore')}</strong>: ${t('ui.killRate')}</span>
                <span style="opacity:0.3;">|</span>
                <span title="${t('ui.coverageHint')}">📊 <strong>${t('ui.lineCoverage')}</strong>: ${t('ui.linesExecuted')}</span>
            </div>

            <!-- ${t('ui.selectAll')}與控制列 -->
            <div style="display:flex; flex-wrap:wrap; gap:4px; justify-content:space-between; align-items:center; padding:4px 2px; margin-bottom:4px; font-size:12px; border-bottom:1px solid var(--vscode-editorGroup-border);">
                <div style="display:flex; align-items:center; gap:8px;">
                    <label style="display:inline-flex; align-items:center; gap:6px; margin:0; cursor:pointer; font-weight:normal;">
                        <input type="checkbox" id="select-all" style="margin:0; width:auto;"> ${t('ui.selectAll')}
                    </label>
                    <button type="button" id="btn-delete-selected-top" style="margin:0; width:auto; padding:3px 7px; font-size:11px; background:#a82a2a; color:white;">${t('ui.batchDeleteSelected')}</button>
                </div>
                <span id="results-count" style="font-size:11px; opacity:0.75;">${t('ui.resultCount', 0)}</span>
            </div>

            <!-- 響應式卡片容器 (平鋪 / 分組共用) -->
            <div id="dashboard-container" style="display:flex; flex-direction:column; gap:6px; min-height:40px;">
                <div id="empty-state" style="padding:15px; text-align:center; opacity:0.5; font-size:12px;">${t('ui.noCoverageData')}</div>
            </div>
            
            <button id="btn-delete-selected" style="margin-top:8px; background:#a82a2a; color:white;">${t('ui.batchDeleteSelected')}</button>
        </div>
    </details>

    <details id="system-logs-details">
        <summary>${t('ui.systemLogs')}</summary>
        <div class="content">
            <textarea id="log-area" readonly placeholder="Logs..."></textarea>
            <button id="btn-clear-log" style="margin-top:5px;">Clear Logs</button>
        </div>
    </details>

    <script>
        const vscode = acquireVsCodeApi();

        window.addEventListener('error', (event) => {
            console.error('Webview runtime error:', event.error || event.message);
            vscode.postMessage({ command: 'appendLog', text: '[Webview Error] ' + (event.message || event.error) });
        });
        window.addEventListener('unhandledrejection', (event) => {
            console.error('Webview unhandled rejection:', event.reason);
            vscode.postMessage({ command: 'appendLog', text: '[Webview Unhandled Rejection] ' + event.reason });
        });

        let currentKeys = {};
        let currentCustomKeys = {};
        let customSettingsLoaded = false;
        let customFormEdited = false;
        let lastTestedProjectPath = '';
        const savedUiState = (typeof vscode.getState === 'function' ? vscode.getState() : null) || {};
        function saveUiState(patch = {}) {
            const advancedDetails = document.getElementById('advanced-settings-details');
            const thinkingEl = document.getElementById('thinking-mode');
            Object.assign(savedUiState, {
                envType: document.getElementById('env-type').value,
                modelName: document.getElementById('model-select').value || savedUiState.modelName || '',
                cloudKeyName: document.getElementById('api-key-select').value || savedUiState.cloudKeyName || '',
                customKeyName: document.getElementById('custom-api-select').value || savedUiState.customKeyName || '',
                advancedSettingsOpen: advancedDetails ? advancedDetails.open : false,
                thinkingMode: thinkingEl ? thinkingEl.value : (savedUiState.thinkingMode || 'provider-default')
            }, patch);
            if (typeof vscode.setState === 'function') vscode.setState(savedUiState);
        }
        function applyEnvTypeUi(val) {
            document.getElementById('local-ui').style.display = val === 'local' ? 'block' : 'none';
            document.getElementById('cloud-ui').style.display = val === 'cloud' ? 'block' : 'none';
            document.getElementById('custom-ui').style.display = val === 'custom' ? 'block' : 'none';
            saveUiState({ envType: val });
        }
        // Restore the details choice before envType: applyEnvTypeUi saves the live details.open.
        const advancedDetails = document.getElementById('advanced-settings-details');
        if (advancedDetails && typeof savedUiState.advancedSettingsOpen === 'boolean') {
            advancedDetails.open = savedUiState.advancedSettingsOpen;
        }
        if (savedUiState.envType && ['cloud', 'local', 'custom'].includes(savedUiState.envType)) {
            document.getElementById('env-type').value = savedUiState.envType;
            applyEnvTypeUi(savedUiState.envType);
        }
        if (advancedDetails) {
            advancedDetails.addEventListener('toggle', () => {
                saveUiState({ advancedSettingsOpen: advancedDetails.open });
            });
        }
        const resultsMap = new Map();
        const groupOpenState = new Map();
        let defaultGroupsOpen = true;
        let currentViewMode = 'flat';
        let environmentBusy = false;
        let analysisRunning = false;
        let runtimeContextRevision = 0;
        let runtimeContextEndpointKey;
        let timingSettingsTouched = false;
        const timingMessages = ${JSON.stringify({ effective: localize('當前單次最多 {0} 秒（API {1} 秒、整目標 {2} 秒）；前序工作與排隊會減少實際剩餘時間。'), invalid: localize('API 上限須為 1 至 86400 的整數秒；整目標上限須為 0.001 至 86400 秒，精確至毫秒。請檢查時間單位。') }).replace(/</g, '\\u003c')};

        let stopPolicyTouched = false;
        let requestBudgetOverrides = {};
        const plannedRequestBudgets = ${JSON.stringify(Array.from({ length: 10 }, (_, index) => planAnalysisTargetBudget(index + 1)))};
        function updateTargetRequestBudget() {
            const loops = Math.min(10, Math.max(1, Number(document.getElementById('max-loop').value) || 5));
            const budget = { ...plannedRequestBudgets[Math.floor(loops) - 1], ...requestBudgetOverrides };
            document.getElementById('target-request-budget').textContent =
                ${JSON.stringify(localize('目標請求預算：模型 {0} 次；HTTP {1} 次；候選 {2} 次；估計輸入 {3} tokens。'))}
                    .replace('{0}', budget.logicalRequests).replace('{1}', budget.transportAttempts)
                    .replace('{2}', budget.candidateAttempts).replace('{3}', budget.estimatedInputTokens);
        }
        document.getElementById('max-loop').addEventListener('input', updateTargetRequestBudget);
        updateTargetRequestBudget();
        const stopFields = ['failure-limit', 'quality-no-improvement-limit', 'batch-failure-limit'];
        for (const id of stopFields) document.getElementById(id).addEventListener('input', () => { stopPolicyTouched = true; });
        function stopPolicySettings() {
            const values = stopFields.map(id => Number(document.getElementById(id).value));
            if (!values.every((value, index) => Number.isSafeInteger(value) && value >= (index === 0 ? 1 : 0))) return undefined;
            return { failureLimit: values[0], qualityNoImprovementLimit: values[1], batchFailureLimit: values[2] };
        }
        function executionTimingSettings() {
            const timeoutSeconds = Number(document.getElementById('timeout-sec').value);
            const targetTimeoutSeconds = Number(document.getElementById('target-timeout-sec').value);
            const milliseconds = targetTimeoutSeconds * 1000;
            if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > ${MAX_EXECUTION_TIMEOUT_SECONDS}
                || !Number.isFinite(targetTimeoutSeconds) || targetTimeoutSeconds <= 0 || targetTimeoutSeconds > ${MAX_EXECUTION_TIMEOUT_SECONDS}
                || Math.round(milliseconds) < 1 || Math.abs(milliseconds - Math.round(milliseconds)) > 0.000001) return undefined;
            return { timeoutSeconds, targetTimeoutSeconds };
        }
        function updateExecutionTimingStatus() {
            const settings = executionTimingSettings();
            document.getElementById('execution-timing-status').textContent = settings
                ? timingMessages.effective.replace('{0}', String(Math.min(settings.timeoutSeconds, settings.targetTimeoutSeconds)))
                    .replace('{1}', String(settings.timeoutSeconds)).replace('{2}', String(settings.targetTimeoutSeconds))
                : timingMessages.invalid;
        }
        for (const id of ['timeout-sec', 'target-timeout-sec']) {
            document.getElementById(id).addEventListener('input', () => { timingSettingsTouched = true; updateExecutionTimingStatus(); });
        }
        updateExecutionTimingStatus();

        const i18n = ${JSON.stringify(Object.fromEntries(["pendingOutcome","runningStatus","failedStatus","measurementPrefix","measurementSuffix","coveragePrefix","coverageSuffix","openReport","targetFile","targetFunction","other","resultCount","functionCount","testing","failed","fullScopeHint","executionScopeHint","selectProject","currentPython","noCoverageData","runBtn","abortBtn","allFiles","selectSetting","batchScopeGuide","runtimeContextSavedValue","runtimeContextAllocated","runtimeContextRecent","runtimeContextDefault","runtimeContextLimit","runtimeContextRequest","runtimeContextGlobal","runtimeContextUnknown","runtimeContextUnavailable","runtimeContextInvalid","runtimeContextOverride","selectAll","deselectAll","addTargets","targetListTitle","targetListCount","targetListEmpty","clearTargets","removeTarget","exportTargets","importTargets","batchScopeTargetsHint","exitBatchScopeMode","caseTableRows","caseTableSpecMismatch","caseTableTitle","checkAllFunctionsInFile","uncheckAll","selectedFunctionsCount","advancedSettings","roleQualificationTitle","roleQualificationPassed","roleQualificationFailed","sectionEnv","sectionTestData","sectionTestMethod","sectionBasicSettings","pipelineV1Summary","pipelineV2Summary","pipelineSuggestion","pipelineHelpTitle","applyDemoSettings","demoConfirmMessage","specMismatchBadge","specMismatchTableTitle","needsReviewTableTitle","colInput","colSpecExpected","colActual","colBasis","focusMutationQualityAnalystOff","runBlockedImportIssue","runNeedsScope","runNoCheckedFunctions"].map(key => [key, t('ui.' + key)]))).replace(/</g, '\\u003c')};
        const message = (key, value) => i18n[key].replace('{0}', String(value));

        const fileRelativeNameByPath = new Map();
        let currentFileRelative = '';
        let currentFileFunctions = [];
        const checkedFileFunctions = new Set();
        let batchScopeMode = false;
        let batchScopeCandidates = [];
        let targetList = [];
        // A loaded list with no usable target or with missing entries blocks Start until the list is fixed or cleared.
        let targetListImportIssue = null;

        function runBlockText() {
            if (!targetListImportIssue) return '';
            return i18n.runBlockedImportIssue.replace('{0}', String(targetListImportIssue.valid)).replace('{1}', String(targetListImportIssue.missing));
        }

        function renderRunBlockReason() {
            const reasonEl = document.getElementById('run-block-reason');
            const runBtn = document.getElementById('btn-run');
            const text = runBlockText();
            if (reasonEl) {
                reasonEl.textContent = text;
                reasonEl.style.display = text ? 'block' : 'none';
            }
            if (runBtn) runBtn.title = text;
        }

        function showRunHint(text) {
            const reasonEl = document.getElementById('run-block-reason');
            if (reasonEl) {
                reasonEl.textContent = text;
                reasonEl.style.display = 'block';
            }
            vscode.postMessage({ command: 'appendLog', text });
        }

        function clearTargetListImportIssue() {
            targetListImportIssue = null;
            renderRunBlockReason();
        }

        function updateFuncSelectedCounter() {
            const counterEl = document.getElementById('func-selected-counter');
            if (!counterEl) return;
            if (currentFileFunctions.length === 0) {
                counterEl.textContent = '';
                return;
            }
            const n = checkedFileFunctions.size;
            const m = currentFileFunctions.length;
            const tmpl = i18n.selectedFunctionsCount || '已選 {0}／{1}';
            counterEl.textContent = tmpl.replace('{0}', String(n)).replace('{1}', String(m));
        }

        function compareCaseInsensitive(left, right) {
            const a = String(left).toLowerCase();
            const b = String(right).toLowerCase();
            if (a !== b) return a < b ? -1 : 1;
            return left < right ? -1 : left > right ? 1 : 0;
        }

        function compareTargetItems(left, right) {
            const a = String(left.target).toLowerCase();
            const b = String(right.target).toLowerCase();
            if (a !== b) return a < b ? -1 : 1;
            const fileCmp = compareCaseInsensitive(String(left.file).replace(/\\\\/g, '/'), String(right.file).replace(/\\\\/g, '/'));
            if (fileCmp !== 0) return fileCmp;
            return left.target < right.target ? -1 : left.target > right.target ? 1 : 0;
        }

        function targetIdentityKey(file, target) {
            return String(file).replace(/\\\\/g, '/').toLowerCase() + '\\0' + String(target);
        }

        function resolveRelativeFile(filePath, explicitRelative) {
            if (explicitRelative) return String(explicitRelative).replace(/\\\\/g, '/');
            if (fileRelativeNameByPath.has(filePath)) return fileRelativeNameByPath.get(filePath);
            const projEl = document.getElementById('project-path');
            const proj = (projEl ? projEl.value : '').replace(/\\\\/g, '/').replace(/\\/+$/, '');
            const norm = String(filePath || '').replace(/\\\\/g, '/');
            if (proj && norm.toLowerCase().startsWith((proj + '/').toLowerCase())) {
                return norm.slice(proj.length + 1);
            }
            const slash = norm.lastIndexOf('/');
            return slash >= 0 ? norm.slice(slash + 1) : norm;
        }

        function persistTargetList() {
            const projEl = document.getElementById('project-path');
            const projectRoot = projEl ? projEl.value : '';
            vscode.postMessage({
                command: 'saveTargetList',
                projectRoot,
                targets: targetList.map(item => ({ file: item.file, target: item.target }))
            });
        }

        function updateTargetSelectionControlStates() {
            const frozen = analysisRunning || environmentBusy;
            const hasFuncs = currentFileFunctions.length > 0;
            for (const id of ['btn-func-select-all', 'btn-func-deselect-all', 'btn-add-targets']) {
                const btn = document.getElementById(id);
                if (btn) btn.disabled = frozen || !hasFuncs;
            }
            for (const id of ['btn-batch-func-select-all', 'btn-batch-func-deselect-all', 'btn-exit-batch-scope', 'btn-import-targets']) {
                const btn = document.getElementById(id);
                if (btn) btn.disabled = frozen;
            }
            const exportBtn = document.getElementById('btn-export-targets');
            if (exportBtn) exportBtn.disabled = frozen || targetList.length === 0;
            const statusEl = document.getElementById('target-list-status');
            const hasStatus = !!(statusEl && String(statusEl.textContent || '').trim());
            const clearBtn = document.getElementById('btn-clear-targets');
            if (clearBtn) clearBtn.disabled = frozen || !(targetList.length > 0 || batchScopeCandidates.length > 0
                || checkedFileFunctions.size > 0 || hasStatus || targetListImportIssue);
        }

        function renderFunctionCheckboxes() {
            updateTargetSelectionControlStates();
            updateFuncSelectedCounter();
            const container = document.getElementById('func-checkbox-list');
            if (!container) return;
            container.style.display = currentFileFunctions.length > 0 ? 'block' : 'none';
            container.innerHTML = '';
            if (typeof document.createElement !== 'function') return;
            for (const fn of currentFileFunctions) {
                const row = document.createElement('label');
                row.className = 'func-checkbox-row';
                row.style.display = 'flex';
                row.style.alignItems = 'center';
                row.style.gap = '6px';
                row.style.margin = '2px 0';
                row.style.fontWeight = 'normal';
                row.style.cursor = 'pointer';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.className = 'func-check';
                cb.value = fn;
                cb.checked = checkedFileFunctions.has(fn);
                cb.disabled = analysisRunning || environmentBusy;
                cb.style.width = 'auto';
                cb.style.margin = '0';
                cb.onchange = () => {
                    if (cb.checked) checkedFileFunctions.add(fn);
                    else checkedFileFunctions.delete(fn);
                    updateFuncSelectedCounter();
                    updateTargetSelectionControlStates();
                };
                const span = document.createElement('span');
                span.textContent = fn + '()';
                row.appendChild(cb);
                row.appendChild(span);
                container.appendChild(row);
            }
        }

        function renderBatchScopeCandidates() {
            const singleControls = document.getElementById('single-target-controls');
            const batchPanel = document.getElementById('batch-scope-targets-panel');
            if (singleControls) singleControls.style.display = batchScopeMode ? 'none' : 'block';
            if (batchPanel) batchPanel.style.display = batchScopeMode ? 'block' : 'none';
            const listEl = document.getElementById('batch-scope-targets-list');
            if (!listEl) return;
            listEl.innerHTML = '';
            if (!batchScopeMode || typeof document.createElement !== 'function') return;
            for (const candidate of batchScopeCandidates) {
                const row = document.createElement('label');
                row.className = 'batch-func-checkbox-row';
                row.style.display = 'flex';
                row.style.alignItems = 'center';
                row.style.gap = '6px';
                row.style.margin = '2px 0';
                row.style.fontWeight = 'normal';
                row.style.cursor = 'pointer';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.className = 'batch-func-check';
                cb.value = candidate.file + '::' + candidate.target;
                cb.checked = !!candidate.selected;
                cb.disabled = analysisRunning || environmentBusy;
                cb.style.width = 'auto';
                cb.style.margin = '0';
                cb.onchange = () => {
                    candidate.selected = cb.checked;
                    clearTargetListImportIssue();
                    targetList = batchScopeCandidates
                        .filter(item => item.selected)
                        .map(item => ({ file: item.file, target: item.target }));
                    renderTargetList();
                    persistTargetList();
                };
                const span = document.createElement('span');
                span.textContent = candidate.file + ' :: ' + candidate.target + '()';
                row.appendChild(cb);
                row.appendChild(span);
                listEl.appendChild(row);
            }
        }

        function removeTargetAt(index) {
            if (analysisRunning || environmentBusy || index < 0 || index >= targetList.length) return;
            const removed = targetList[index];
            targetList.splice(index, 1);
            clearTargetListImportIssue();
            if (batchScopeMode && removed) {
                const key = targetIdentityKey(removed.file, removed.target);
                for (const candidate of batchScopeCandidates) {
                    if (targetIdentityKey(candidate.file, candidate.target) === key) {
                        candidate.selected = false;
                    }
                }
                renderBatchScopeCandidates();
            }
            renderTargetList();
            persistTargetList();
        }

        function renderTargetList() {
            const countEl = document.getElementById('target-list-count');
            if (countEl) countEl.textContent = message('targetListCount', targetList.length);
            updateTargetSelectionControlStates();
            const container = document.getElementById('target-list-container');
            if (!container) return;
            container.innerHTML = '';
            if (targetList.length === 0) {
                container.innerHTML = '<div style="opacity:0.65; font-size:11px;">' + escapeHtml(i18n.targetListEmpty) + '</div>';
                return;
            }
            if (typeof document.createElement !== 'function') return;
            targetList.forEach((item, index) => {
                const row = document.createElement('div');
                row.className = 'target-list-item';
                row.dataset.file = item.file;
                row.dataset.target = item.target;
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.alignItems = 'center';
                row.style.gap = '6px';
                row.style.padding = '3px 6px';
                row.style.background = 'var(--vscode-editor-inactiveSelectionBackground)';
                row.style.borderRadius = '3px';
                row.style.fontSize = '11px';

                const label = document.createElement('span');
                label.className = 'target-list-label';
                label.textContent = item.file + ' :: ' + item.target + '()';

                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'btn-remove-target';
                removeBtn.textContent = '✕';
                removeBtn.title = i18n.removeTarget;
                removeBtn.disabled = analysisRunning || environmentBusy;
                removeBtn.style.width = 'auto';
                removeBtn.style.margin = '0';
                removeBtn.style.padding = '1px 6px';
                removeBtn.style.fontSize = '10px';
                removeBtn.onclick = () => removeTargetAt(index);

                row.appendChild(label);
                row.appendChild(removeBtn);
                container.appendChild(row);
            });
        }
        renderTargetList();

        vscode.postMessage({ command: 'getInitialData' });

        function setViewMode(mode) {
            currentViewMode = mode;
            const btnFlat = document.getElementById('btn-mode-flat');
            const btnGrouped = document.getElementById('btn-mode-grouped');
            const groupedTools = document.getElementById('grouped-tools');

            if (mode === 'flat') {
                btnFlat.style.background = 'var(--vscode-button-background)';
                btnFlat.style.color = 'var(--vscode-button-foreground)';
                btnGrouped.style.background = 'transparent';
                btnGrouped.style.color = 'var(--vscode-foreground)';
                if (groupedTools) groupedTools.style.display = 'none';
            } else {
                btnGrouped.style.background = 'var(--vscode-button-background)';
                btnGrouped.style.color = 'var(--vscode-button-foreground)';
                btnFlat.style.background = 'transparent';
                btnFlat.style.color = 'var(--vscode-foreground)';
                if (groupedTools) groupedTools.style.display = 'flex';
            }
            renderDashboard();
        }

        function setAllGroupsOpen(open) {
            defaultGroupsOpen = open;
            groupOpenState.forEach((_value, fileName) => groupOpenState.set(fileName, open));
            document.querySelectorAll('#dashboard-container details.file-group').forEach(details => {
                details.open = open;
                groupOpenState.set(details.dataset.fileKey, open);
            });
        }

        function escapeHtml(text) {
            return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        }

        function toggleSpecMismatch(itemId, event) {
            if (event) {
                if (typeof event.stopPropagation === 'function') event.stopPropagation();
                if (typeof event.preventDefault === 'function') event.preventDefault();
            }
            const panel = document.getElementById('spec-mismatch-panel-' + itemId);
            if (panel) {
                panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
            }
        }
        // Inline handlers need the global name; the renderer must also load where no window exists.
        if (typeof window !== 'undefined') { window.toggleSpecMismatch = toggleSpecMismatch; }

        function getCaseTableBadge(caseTable, itemId) {
            if (!caseTable || typeof caseTable !== 'object') return '';
            const usable = Number(caseTable.usableRows), total = Number(caseTable.totalRows), mismatch = Number(caseTable.specMismatch);
            if (![usable, total, mismatch].every(Number.isFinite)) return '';
            const tier = caseTable.tier === 'quality-passed' ? 'quality-passed' : caseTable.tier === 'usable' ? 'usable' : 'failed';
            const color = tier === 'quality-passed' ? '#16803c' : tier === 'usable' ? '#1677a6' : '#c75050';
            let html = '<span class="case-table-badge" title="' + escapeHtml(i18n.caseTableTitle) + '" style="background:' + color
                + '; color:#fff; padding:2px 6px; border-radius:4px; font-size:10px; white-space:nowrap;">'
                + escapeHtml('v2 ' + tier + ' · ' + usable + '/' + total + ' ' + i18n.caseTableRows) + '</span>';
            if (mismatch > 0) {
                const label = message('specMismatchBadge', mismatch);
                html += ' <span class="spec-mismatch-badge" role="button" tabindex="0" data-item-id="' + escapeHtml(itemId) + '" onclick="toggleSpecMismatch(this.dataset.itemId, event)" onkeydown="if(event.key===&quot;Enter&quot;||event.key===&quot; &quot;){toggleSpecMismatch(this.dataset.itemId, event);}" title="' + escapeHtml(i18n.specMismatchTableTitle) + '" style="background:#e36209; color:#fff; padding:2px 6px; border-radius:4px; font-size:10px; cursor:pointer; font-weight:600; white-space:nowrap;">⚠️ ' + escapeHtml(label) + '</span>';
            } else {
                html += ' <span class="case-table-badge" style="background:transparent; opacity:0.85; font-size:10px; padding:2px 4px; white-space:nowrap;">· ' + escapeHtml(i18n.caseTableSpecMismatch + ' 0') + '</span>';
            }
            return html;
        }

        function getScoreBadge(score, coverage, outcome, caseTable, itemId) {
            const colors = { passed: '#2ea043', executed: '#1677a6', failed: '#c75050', pending: '#9a6700', skipped: '#666' };
            const state = outcome || { label: i18n.pendingOutcome, kind: 'pending' };
            const outcomeBadge = '<span style="background:' + (colors[state.kind] || colors.pending) + '; color:#fff; padding:2px 7px; border-radius:4px;">' + escapeHtml(state.label) + '</span>';
            const scoreColor = '#555';
            const scoreLabel = score === '測試中' ? i18n.testing : score === '失敗' ? i18n.failed : score;

            const scoreTitle = score === '測試中' ? i18n.runningStatus
                : score === '失敗' ? i18n.failedStatus
                : i18n.measurementPrefix + score + i18n.measurementSuffix;
            const scoreBadge = '<span class="score-badge" style="background:' + scoreColor + '; color:#fff; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:600; white-space:nowrap;" title="' + escapeHtml(scoreTitle) + '">🧬 ' + escapeHtml(scoreLabel) + '</span>';

            const covTitle = i18n.coveragePrefix + (coverage || 'N/A') + i18n.coverageSuffix;
            const covBadge = coverage
                ? '<span style="background:#1565c0; color:#fff; padding:2px 6px; border-radius:4px; font-size:10px; font-weight:500; white-space:nowrap;" title="' + escapeHtml(covTitle) + '">📊 ' + escapeHtml(coverage) + '</span>'
                : '';
            return '<div class="result-badges">' + outcomeBadge + scoreBadge + covBadge + getCaseTableBadge(caseTable, itemId) + '</div>';
        }

        function toggleItemCheck(id, checked) {
            const item = resultsMap.get(id);
            if (item) item.checked = checked;
        }

        function createResultCard(item, showFileName = true) {
            const card = document.createElement('div');
            card.className = 'result-card';
            const canOpenReport = !!item.reportPath;
            if (canOpenReport) {
                card.tabIndex = 0;
                card.title = i18n.openReport;
                card.style.cursor = 'pointer';
                const openReport = () => vscode.postMessage({ command: 'openTestResult', reportPath: item.reportPath });
                card.onclick = event => {
                    if (event.target instanceof HTMLInputElement) return;
                    openReport();
                };
                card.onkeydown = event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openReport();
                    }
                };
            }

            const header = document.createElement('div');
            header.className = 'result-header';

            const titleBox = document.createElement('div');
            titleBox.className = 'result-title';

            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.style.width = 'auto';
            cb.style.margin = '0';
            cb.className = 'row-sel';
            cb.checked = !!item.checked;
            cb.onclick = event => event.stopPropagation();
            cb.onchange = () => toggleItemCheck(item.id, cb.checked);
            titleBox.appendChild(cb);

            const label = document.createElement('span');
            label.className = 'result-label';
            if (showFileName) {
                label.innerHTML = '<span title="' + escapeHtml(i18n.targetFile) + escapeHtml(item.file) + '" style="color:var(--vscode-symbolIcon-fileForeground, #519aba);">📄 ' + escapeHtml(item.file) + '</span>' +
                                  (item.func ? '<span title="' + escapeHtml(i18n.targetFunction) + escapeHtml(item.func) + '()" style="color:var(--vscode-symbolIcon-functionForeground, #dcdcaa); font-weight:bold;">🔹 ' + escapeHtml(item.func) + '()</span>' : '');
            } else {
                label.innerHTML = '<span title="' + escapeHtml(i18n.targetFunction) + escapeHtml(item.func || item.fileName) + '()" style="color:var(--vscode-symbolIcon-functionForeground, #dcdcaa); font-weight:bold;">🔹 ' + escapeHtml(item.func || item.fileName) + '()</span>';
            }
            titleBox.appendChild(label);
            header.appendChild(titleBox);

            const badgesDiv = document.createElement('div');
            badgesDiv.className = 'result-metrics';
            badgesDiv.innerHTML = getScoreBadge(item.score, item.coverage, item.outcome, item.caseTable, item.id);
            header.appendChild(badgesDiv);
            card.appendChild(header);

            if (item.reason) {
                const statusDiv = document.createElement('div');
                statusDiv.className = 'result-status';
                statusDiv.textContent = item.reason;
                card.appendChild(statusDiv);
            }

            if (item.caseTable && item.caseTable.specMismatch > 0 && item.caseTable.specMismatchDetails) {
                const details = item.caseTable.specMismatchDetails;
                const panel = document.createElement('div');
                panel.id = 'spec-mismatch-panel-' + item.id;
                panel.className = 'spec-mismatch-panel';
                panel.style.display = 'none';
                panel.style.marginTop = '6px';
                panel.style.padding = '6px';
                panel.style.border = '1px solid var(--vscode-editorGroup-border)';
                panel.style.borderRadius = '4px';
                panel.style.background = 'var(--vscode-editor-inactiveSelectionBackground)';
                panel.style.fontSize = '11px';
                panel.onclick = event => { if (event && event.stopPropagation) event.stopPropagation(); };

                let inner = '';
                if (details.mismatches && details.mismatches.length > 0) {
                    inner += '<div style="font-weight:bold; margin-bottom:4px; color:var(--vscode-editorWarning-foreground, #cca700);">' + escapeHtml(i18n.specMismatchTableTitle) + ' (' + details.mismatches.length + ')</div>';
                    inner += '<table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:6px;"><thead><tr>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colInput) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colSpecExpected) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colActual) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colBasis) + '</th>'
                        + '</tr></thead><tbody>';
                    for (const m of details.mismatches) {
                        inner += '<tr>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(m.input) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(m.expected) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(m.actual) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(m.basis) + '</td>'
                            + '</tr>';
                    }
                    inner += '</tbody></table>';
                }
                if (details.needsReview && details.needsReview.length > 0) {
                    inner += '<div style="font-weight:bold; margin-bottom:4px; opacity:0.9;">' + escapeHtml(i18n.needsReviewTableTitle) + ' (' + details.needsReview.length + ')</div>';
                    inner += '<table style="width:100%; border-collapse:collapse; font-size:11px;"><thead><tr>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colInput) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colSpecExpected) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colActual) + '</th>'
                        + '<th style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(i18n.colBasis) + '</th>'
                        + '</tr></thead><tbody>';
                    for (const nr of details.needsReview) {
                        inner += '<tr>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(nr.input) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(nr.predicted) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border); font-family:monospace;">' + escapeHtml(nr.actual) + '</td>'
                            + '<td style="padding:3px 5px; border:1px solid var(--vscode-editorGroup-border);">' + escapeHtml(nr.basis) + '</td>'
                            + '</tr>';
                    }
                    inner += '</tbody></table>';
                }
                panel.innerHTML = inner;
                card.appendChild(panel);
            }

            return card;
        }

        function renderDashboard() {
            const countSpan = document.getElementById('results-count');
            if (countSpan) countSpan.textContent = message('resultCount', resultsMap.size);

            const container = document.getElementById('dashboard-container');
            if (!container) return;

            if (resultsMap.size === 0) {
                container.innerHTML = '<div style="padding:15px; text-align:center; opacity:0.5; font-size:12px;">' + i18n.noCoverageData + '</div>';
                return;
            }

            // Read live details before rebuilding: toggle events may still be queued.
            document.querySelectorAll('#dashboard-container details.file-group').forEach(details => {
                groupOpenState.set(details.dataset.fileKey, details.open);
            });
            container.innerHTML = '';

            if (currentViewMode === 'flat') {
                resultsMap.forEach(item => {
                    container.appendChild(createResultCard(item, true));
                });
            } else {
                // 檔案分組模式
                const groups = new Map();
                resultsMap.forEach(item => {
                    const f = item.file || i18n.other;
                    if (!groups.has(f)) groups.set(f, []);
                    groups.get(f).push(item);
                });

                groups.forEach((items, fileName) => {
                    const details = document.createElement('details');
                    details.className = 'file-group';
                    details.dataset.fileKey = fileName;
                    details.open = groupOpenState.has(fileName) ? groupOpenState.get(fileName) : defaultGroupsOpen;
                    details.addEventListener('toggle', () => {
                        if (details.isConnected) groupOpenState.set(fileName, details.open);
                    });
                    details.style.marginBottom = '6px';
                    details.style.border = '1px solid var(--vscode-editorGroup-border)';
                    details.style.borderRadius = '4px';

                    const summary = document.createElement('summary');
                    summary.innerHTML = '<span class="file-group-title" style="font-weight:600;"><span style="color:var(--vscode-symbolIcon-fileForeground, #519aba);">📁</span> ' + escapeHtml(fileName) + ' <small style="opacity:0.75; font-weight:normal;">(' + escapeHtml(message('functionCount', items.length)) + ')</small></span>';
                    details.appendChild(summary);

                    const groupContent = document.createElement('div');
                    groupContent.className = 'group-content';

                    items.forEach(item => {
                        groupContent.appendChild(createResultCard(item, false));
                    });

                    details.appendChild(groupContent);
                    container.appendChild(details);
                });
            }
        }

        document.getElementById('select-all').addEventListener('change', (e) => {
            const isChecked = e.target.checked;
            resultsMap.forEach(item => item.checked = isChecked);
            renderDashboard();
        });

        function deleteSelectedResults() {
            const toDelete = [];
            resultsMap.forEach((item, id) => {
                if (item.checked) toDelete.push(id);
            });
            toDelete.forEach(id => resultsMap.delete(id));
            document.getElementById('select-all').checked = false;
            renderDashboard();
        }
        document.getElementById('btn-delete-selected').addEventListener('click', deleteSelectedResults);
        document.getElementById('btn-delete-selected-top').addEventListener('click', deleteSelectedResults);


        window.addEventListener('message', event => {
            const msg = event.data;
            switch (msg.command) {
                case 'modelProbeResult': {
                    const summary = document.getElementById('role-qualification-summary');
                    if (!summary) break;
                    const rq = msg.profile?.roleQualification;
                    if (rq) {
                        summary.style.display = 'block';
                        const roles = [
                            { id: 'writer', name: 'Writer' },
                            { id: 'reviewer', name: 'Reviewer' },
                            { id: 'bugFixer', name: 'Bug Fixer' }
                        ];
                        const parts = roles.map(r => {
                            const status = rq[r.id];
                            const ok = status?.state === 'verified';
                            const stateText = ok ? (i18n.roleQualificationPassed || 'Passed') : (i18n.roleQualificationFailed || 'Failed');
                            const color = ok ? '#2ea043' : '#c75050';
                            return '<span style="color:' + color + ';">' + r.name + ': ' + stateText + '</span>';
                        });
                        summary.innerHTML = '<div style="font-weight:600; margin-bottom:2px;">' + (i18n.roleQualificationTitle || 'Role Qualification:') + '</div><div style="display:flex; gap:10px; flex-wrap:wrap;">' + parts.join('') + '</div>';
                    }
                    break;
                }
                case 'setRequirementsFile':
                    document.getElementById('requirements-file').value = typeof msg.path === 'string' ? msg.path : '';
                    break;
                case 'setConfirmationQueue':
                    renderConfirmationQueue(msg.queue || { items: [] }, msg.queueDirectory || '');
                    break;
                case 'stopPolicySettings':
                    if (!analysisRunning && !stopPolicyTouched) {
                        document.getElementById('failure-limit').value = msg.settings.failureLimit;
                        document.getElementById('quality-no-improvement-limit').value = msg.settings.qualityNoImprovementLimit;
                        document.getElementById('batch-failure-limit').value = msg.settings.batchFailureLimit;
                        requestBudgetOverrides = msg.budget;
                        updateTargetRequestBudget();
                    }
                    break;
                case 'executionTimingSettings':
                    if (analysisRunning || timingSettingsTouched) break;
                    document.getElementById('timeout-sec').value = msg.timeoutSeconds;
                    document.getElementById('target-timeout-sec').value = msg.targetTimeoutSeconds;
                    updateExecutionTimingStatus();
                    break;
                case 'setModels': {
                    const select = document.getElementById('model-select');
                    const previous = select.value || savedUiState.modelName || '';
                    select.innerHTML = '<option value="">-- Select Model --</option>' + msg.models.map(m => \`<option value="\${m}">\${m}</option>\`).join('');
                    if (msg.models.includes(previous)) select.value = previous;
                    else if (msg.models.length > 0) select.value = msg.models[0];
                    saveUiState({ modelName: select.value });
                    requestLocalRuntimeContext();
                    break;
                }
                case 'ollamaUrlSaved': requestLocalRuntimeContext(); break;
                case 'modelRuntimeContext': {
                    if (msg.modelName !== document.getElementById('model-select').value
                        || (msg.revision !== undefined ? msg.revision !== runtimeContextRevision
                            : msg.endpointKey !== runtimeContextEndpointKey)) break;
                    runtimeContextEndpointKey = msg.endpointKey;
                    document.getElementById('runtime-context-tokens').value = msg.configuredTokens > 0
                        ? msg.configuredTokens : msg.savedSource === 'user-choice' ? msg.savedTokens : 0;
                    const tokens = value => Number.isSafeInteger(value) && value > 0 ? value.toLocaleString() : i18n.runtimeContextUnknown;
                    document.getElementById('runtime-context-status').textContent = [
                        i18n.runtimeContextSavedValue + tokens(msg.savedTokens),
                        (msg.allocationCurrent ? i18n.runtimeContextAllocated : i18n.runtimeContextRecent) + tokens(msg.allocatedTokens),
                        ...(msg.defaultTokens ? [i18n.runtimeContextDefault + tokens(msg.defaultTokens)] : []),
                        i18n.runtimeContextLimit + tokens(msg.modelLimit),
                        i18n.runtimeContextRequest + tokens(msg.requestTokens),
                        ...(msg.configuredTokens > 0 ? [i18n.runtimeContextGlobal] : []),
                        ...(msg.reasonCode ? [i18n.runtimeContextUnavailable] : []),
                        ...(msg.requestTokens > 0 && (!msg.modelLimit || msg.requestTokens > msg.modelLimit)
                            ? [i18n.runtimeContextOverride] : [])
                    ].join('\\n');
                    updateLocalContextControls();
                    break;
                }
                case 'setApiKeys': {
                    currentKeys = msg.keys;
                    const select = document.getElementById('api-key-select');
                    const previous = select.value || savedUiState.cloudKeyName || '';
                    const keys = Object.keys(msg.keys);
                    select.innerHTML = '<option value="">-- Select Setting --</option>' + keys.map(k => \`<option value="\${k}">\${k} (\${currentKeys[k].model})</option>\`).join('');
                    if (keys.includes(previous)) select.value = previous;
                    else if (keys.length > 0) select.value = keys[0];
                    saveUiState({ cloudKeyName: select.value });
                    break;
                }
                case 'apiKeySaved':
                    document.getElementById('new-key-name').value = '';
                    document.getElementById('new-key-model').value = '';
                    document.getElementById('new-key-value').value = '';
                    document.getElementById('api-key-select').value = msg.keyName || '';
                    saveUiState({ cloudKeyName: msg.keyName || '' });
                    break;
                case 'setFiles': {
                    if (msg.projectPath !== document.getElementById('project-path').value) break;
                    fileRelativeNameByPath.clear();
                    const sortedFiles = [...(msg.files || [])].sort((left, right) => compareCaseInsensitive(left.name, right.name));
                    for (const f of sortedFiles) {
                        fileRelativeNameByPath.set(f.path, String(f.name).replace(/\\\\/g, '/'));
                    }
                    document.getElementById('file-select').innerHTML = '<option value="">' + escapeHtml(i18n.allFiles) + '</option>' + sortedFiles.map(f => \`<option value="\${escapeHtml(f.path)}">\${escapeHtml(f.name)}</option>\`).join('');
                    document.getElementById('file-select').value = '';
                    resetFunctionSelection();
                    break;
                }
                case 'setFunctions': {
                    if (!msg.filePath || msg.filePath !== document.getElementById('file-select').value) break;
                    const sortedFuncs = [...(msg.funcs || [])].sort(compareCaseInsensitive);
                    currentFileRelative = resolveRelativeFile(msg.filePath, msg.relativeFile);
                    currentFileFunctions = sortedFuncs;
                    checkedFileFunctions.clear();
                    for (const fn of sortedFuncs) checkedFileFunctions.add(fn);
                    document.getElementById('func-select').innerHTML = '<option value="">all</option>' + sortedFuncs.map(f => \`<option value="\${escapeHtml(f)}">\${escapeHtml(f)}()</option>\`).join('');
                    document.getElementById('func-select').disabled = false;
                    renderFunctionCheckboxes();
                    break;
                }
                case 'setProjectPath':
                    document.getElementById('project-path').value = msg.path;
                    document.getElementById('batch-scope-status').textContent = i18n.batchScopeGuide;
                    document.getElementById('file-select').innerHTML = '<option value="">' + escapeHtml(i18n.allFiles) + '</option>';
                    document.getElementById('file-select').value = '';
                    batchScopeMode = false;
                    batchScopeCandidates = [];
                    targetList = [];
                    clearTargetListImportIssue();
                    renderBatchScopeCandidates();
                    resetFunctionSelection();
                    renderTargetList();
                    break;
                case 'setOutputPath': document.getElementById('output-path').value = msg.path; break;
                case 'appendLog': const log = document.getElementById('log-area'); log.value += (log.value ? '\\n' : '') + msg.text; log.scrollTop = log.scrollHeight; break;
                case 'updateCoverage': {
                    const fileName = msg.fileName || '';
                    let file = msg.file || '';
                    let func = msg.func || '';
                    if (!file) {
                        const match = fileName.match(/^([a-zA-Z]:[\\/][^:]+|[^:]+):(.*)$/);
                        if (match) {
                            file = match[1];
                            func = match[2];
                        } else {
                            file = fileName;
                        }
                    }
                    resultsMap.set(fileName, {
                        id: fileName,
                        file: file,
                        func: func,
                        fileName: fileName,
                        score: msg.score,
                        coverage: msg.coverage,
                        reason: msg.reason,
                        outcome: msg.score === '測試中' ? undefined : resultsMap.get(fileName)?.outcome,
                        reportPath: msg.reportPath !== undefined ? msg.reportPath : resultsMap.get(fileName)?.reportPath || '',
                        checked: resultsMap.get(fileName)?.checked || false
                    });
                    renderDashboard();
                    break;
                }
                case 'updateOutcome': {
                    const old = resultsMap.get(msg.fileName) || { id: msg.fileName, fileName: msg.fileName,
                        file: msg.file, func: msg.func, score: 'N/A', coverage: null, checked: false };
                    resultsMap.set(msg.fileName, { ...old, outcome: msg.outcome, reportPath: msg.reportPath,
                        ...(msg.caseTable && typeof msg.caseTable === 'object' ? { caseTable: msg.caseTable } : {}) });
                    renderDashboard();
                    break;
                }
                case 'attachResultReport': {
                    const item = resultsMap.get(msg.fileName);
                    if (item) {
                        item.reportPath = msg.reportPath || '';
                        renderDashboard();
                    }
                    break;
                }
                case 'setCustomKeys': {
                    const select = document.getElementById('custom-api-select');
                    const previous = select.value || savedUiState.customKeyName || '';
                    currentCustomKeys = msg.keys;
                    const ckeys = Object.keys(msg.keys);
                    const selected = ckeys.includes(previous) ? previous : customFormEdited ? '' : ckeys[0] || '';
                    select.innerHTML = '<option value="">-- Select --</option>' + ckeys.map(k => '<option value="' + escapeHtml(k) + '">' + escapeHtml(k) + '</option>').join('');
                    select.value = selected;
                    if (!customFormEdited && (!customSettingsLoaded || selected !== previous)) applyCustomSetting(selected);
                    customSettingsLoaded = true;
                    saveUiState({ customKeyName: selected });
                    break;
                }
                case 'pythonEnvironmentSelection':
                    document.getElementById('python-environment-status').value = i18n.currentPython + msg.python;
                    break;
                case 'batchScopeSelected':
                    if (msg.projectRoot === document.getElementById('project-path').value) {
                        document.getElementById('batch-scope-status').textContent = msg.text;
                        if (Array.isArray(msg.targets)) {
                            batchScopeMode = true;
                            batchScopeCandidates = [...msg.targets]
                                .map(item => ({
                                    file: String(item.file).replace(/\\\\/g, '/'),
                                    target: String(item.target),
                                    selected: item.selected !== false
                                }))
                                .sort(compareTargetItems);
                            document.getElementById('file-select').value = '';
                            resetFunctionSelection();
                            clearTargetListImportIssue();
                            targetList = batchScopeCandidates
                                .filter(item => item.selected)
                                .map(item => ({ file: item.file, target: item.target }));
                            renderBatchScopeCandidates();
                            renderTargetList();
                        }
                    }
                    break;
                case 'targetListUpdated':
                    if (msg.projectRoot === document.getElementById('project-path').value) {
                        const seen = new Set();
                        targetList = [];
                        for (const item of (msg.targets || [])) {
                            if (!item || !item.file || !item.target) continue;
                            const file = String(item.file).replace(/\\\\/g, '/');
                            const target = String(item.target);
                            const key = targetIdentityKey(file, target);
                            if (!seen.has(key)) {
                                seen.add(key);
                                targetList.push({ file, target });
                            }
                        }
                        const statusEl = document.getElementById('target-list-status');
                        if (statusEl && msg.statusText !== undefined) {
                            statusEl.textContent = msg.statusText;
                        }
                        const missingCount = Array.isArray(msg.missing) ? msg.missing.length : 0;
                        targetListImportIssue = Array.isArray(msg.missing) && (targetList.length === 0 || missingCount > 0)
                            ? { valid: targetList.length, missing: missingCount } : null;
                        renderRunBlockReason();
                        renderTargetList();
                    }
                    break;
                case 'targetListExported':
                case 'targetListImportFailed': {
                    const statusEl = document.getElementById('target-list-status');
                    if (statusEl && msg.statusText !== undefined) {
                        statusEl.textContent = msg.statusText;
                    }
                    updateTargetSelectionControlStates();
                    break;
                }
                case 'environmentPreparation':
                    environmentBusy = !!msg.busy;
                    document.getElementById('python-environment-status').value = msg.text;
                    for (const id of ['btn-run', 'btn-prepare-env', 'btn-prepare-env-scope', 'btn-import-setup', 'btn-resource-setup', 'btn-batch-scope', 'btn-test-cloud', 'btn-test-local', 'btn-test-custom']) {
                        document.getElementById(id).disabled = environmentBusy || analysisRunning;
                    }
                    updateLocalContextControls();
                    break;
                case 'environmentPreparationFinished':
                    environmentBusy = false;
                    for (const id of ['btn-run', 'btn-prepare-env', 'btn-prepare-env-scope', 'btn-import-setup', 'btn-resource-setup', 'btn-batch-scope', 'btn-test-cloud', 'btn-test-local', 'btn-test-custom']) {
                        document.getElementById(id).disabled = analysisRunning;
                    }
                    updateLocalContextControls();
                    break;
                case 'analysisStopping': {
                    analysisRunning = true;
                    document.getElementById('btn-run').disabled = true;
                    const stoppingButton = document.getElementById('btn-abort');
                    stoppingButton.disabled = true;
                    stoppingButton.style.display = 'block';
                    if (msg.text) stoppingButton.textContent = msg.text;
                    updateLocalContextControls();
                    updateValidationScope();
                    break;
                }
                case 'analysisFinished':
                    analysisRunning = false;
                    document.getElementById('lang-select').disabled = false;
                    document.getElementById('validation-mode').disabled = false;
                    updateValidationScope();
                    const runBtn = document.getElementById('btn-run');
                    if (runBtn) {
                        runBtn.disabled = environmentBusy;
                        runBtn.innerText = i18n.runBtn;
                    }
                    const abortBtn = document.getElementById('btn-abort');
                    if (abortBtn) {
                        abortBtn.style.display = 'none';
                        abortBtn.disabled = false;
                        abortBtn.textContent = i18n.abortBtn;
                    }
                    document.getElementById('btn-prepare-env').disabled = environmentBusy;
                    document.getElementById('btn-prepare-env-scope').disabled = environmentBusy;
                    document.getElementById('btn-import-setup').disabled = environmentBusy;
                    document.getElementById('btn-resource-setup').disabled = environmentBusy;
                    document.getElementById('btn-batch-scope').disabled = environmentBusy;
                    updateLocalContextControls();
                    break;
            }
        });

        function updateLocalContextControls() {
            const frozen = analysisRunning || environmentBusy;
            for (const id of ['env-type', 'model-select', 'ollama-url', 'btn-save-ollama-url', 'btn-refresh-models', 'btn-test-local', 'thinking-mode', 'prompt-strategy', 'timeout-sec', 'target-timeout-sec', 'btn-apply-demo-settings']) {
                const el = document.getElementById(id);
                if (el) el.disabled = frozen;
            }
            const noSelection = !document.getElementById('model-select').value;
            for (const id of ['runtime-context-tokens', 'btn-save-runtime-context']) {
                document.getElementById(id).disabled = frozen || noSelection || !runtimeContextEndpointKey;
            }
            updateTargetSelectionControlStates();
            renderFunctionCheckboxes();
            renderBatchScopeCandidates();
            renderTargetList();
        }
        function clearLocalRuntimeContext() {
            runtimeContextRevision++;
            runtimeContextEndpointKey = undefined;
            document.getElementById('runtime-context-tokens').value = 0;
            document.getElementById('runtime-context-status').textContent = '';
            updateLocalContextControls();
        }
        function requestLocalRuntimeContext() {
            clearLocalRuntimeContext();
            const modelName = document.getElementById('model-select').value;
            if (!modelName || analysisRunning || environmentBusy) return;
            vscode.postMessage({ command: 'getModelRuntimeContext', modelName,
                ollamaUrl: document.getElementById('ollama-url').value, revision: runtimeContextRevision });
        }
        document.getElementById('model-select').onchange = () => {
            saveUiState({ modelName: document.getElementById('model-select').value });
            requestLocalRuntimeContext();
        };
        document.getElementById('ollama-url').oninput = clearLocalRuntimeContext;
        document.getElementById('btn-save-runtime-context').onclick = () => {
            if (analysisRunning || environmentBusy || !runtimeContextEndpointKey) return;
            const input = document.getElementById('runtime-context-tokens');
            const tokens = Number(input.value);
            if (!input.value.trim() || !Number.isSafeInteger(tokens) || tokens < 0) {
                document.getElementById('runtime-context-status').textContent = i18n.runtimeContextInvalid;
                return;
            }
            runtimeContextRevision++;
            input.disabled = true;
            document.getElementById('btn-save-runtime-context').disabled = true;
            vscode.postMessage({ command: 'setModelRuntimeContextTokens', modelName: document.getElementById('model-select').value,
                ollamaUrl: document.getElementById('ollama-url').value, tokens, revision: runtimeContextRevision });
        };

        const thinkingModeSelect = document.getElementById('thinking-mode');
        if (thinkingModeSelect) {
            if (savedUiState.thinkingMode && ['provider-default', 'disabled'].includes(savedUiState.thinkingMode)) {
                thinkingModeSelect.value = savedUiState.thinkingMode;
            }
            thinkingModeSelect.onchange = (e) => {
                const val = e && e.target ? e.target.value : thinkingModeSelect.value;
                saveUiState({ thinkingMode: val });
                vscode.postMessage({ command: 'setThinkingMode', mode: val });
            };
        }

        function updatePipelineVersionSummary() {
            const val = document.getElementById('pipeline-version').value;
            const summaryEl = document.getElementById('pipeline-version-summary');
            if (summaryEl) {
                summaryEl.textContent = val === 'v2-case-table' ? i18n.pipelineV2Summary : i18n.pipelineV1Summary;
            }
        }

        function updateFocusMutationHint() {
            const hintEl = document.getElementById('focus-mutation-hint');
            if (!hintEl) return;
            const strategyEl = document.getElementById('prompt-strategy');
            const pipelineEl = document.getElementById('pipeline-version');
            const qaEl = document.getElementById('quality-analyst');
            const isMutation = strategyEl && strategyEl.value === 'mutation';
            const isV2 = pipelineEl && pipelineEl.value === 'v2-case-table';
            const isQualityOff = qaEl && qaEl.value === 'off';
            hintEl.style.display = (isMutation && isV2 && isQualityOff) ? 'block' : 'none';
        }

        const btnPipelineHelp = document.getElementById('btn-pipeline-help');
        if (btnPipelineHelp) {
            btnPipelineHelp.onclick = () => {
                const panel = document.getElementById('pipeline-help-panel');
                if (panel) {
                    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
                }
            };
        }

        const btnDemo = document.getElementById('btn-apply-demo-settings');
        if (btnDemo) {
            btnDemo.onclick = () => {
                if (typeof window.confirm === 'function' && !window.confirm(i18n.demoConfirmMessage || 'Apply demo settings?')) return;
                const envSelect = document.getElementById('env-type');
                if (envSelect) {
                    envSelect.value = 'local';
                    applyEnvTypeUi('local');
                }
                const modelSelect = document.getElementById('model-select');
                if (modelSelect) {
                    let found = false;
                    for (let i = 0; i < modelSelect.options.length; i++) {
                        if (modelSelect.options[i].value === 'gpt-oss:20b') {
                            modelSelect.selectedIndex = i;
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        const opt = document.createElement('option');
                        opt.value = 'gpt-oss:20b';
                        opt.textContent = 'gpt-oss:20b';
                        modelSelect.appendChild(opt);
                        modelSelect.value = 'gpt-oss:20b';
                    }
                    saveUiState({ modelName: 'gpt-oss:20b' });
                    requestLocalRuntimeContext();
                }
                const contextInput = document.getElementById('runtime-context-tokens');
                if (contextInput) {
                    contextInput.value = '8192';
                    runtimeContextRevision++;
                    contextInput.disabled = true;
                    const saveBtn = document.getElementById('btn-save-runtime-context');
                    if (saveBtn) saveBtn.disabled = true;
                    vscode.postMessage({
                        command: 'setModelRuntimeContextTokens',
                        modelName: 'gpt-oss:20b',
                        ollamaUrl: document.getElementById('ollama-url').value,
                        tokens: 8192,
                        revision: runtimeContextRevision
                    });
                }
                if (thinkingModeSelect) {
                    thinkingModeSelect.value = 'disabled';
                    saveUiState({ thinkingMode: 'disabled' });
                    vscode.postMessage({ command: 'setThinkingMode', mode: 'disabled' });
                }
                const engineSelect = document.getElementById('mutation-engine');
                if (engineSelect) {
                    engineSelect.value = 'mutatest';
                    vscode.postMessage({ command: 'setMutationEngine', engine: 'mutatest' });
                }
                const strategySelect = document.getElementById('prompt-strategy');
                if (strategySelect) {
                    strategySelect.value = 'full';
                    vscode.postMessage({ command: 'setPromptStrategy', strategy: 'full' });
                }
                document.getElementById('failure-limit').value = '5';
                document.getElementById('quality-no-improvement-limit').value = '3';
                document.getElementById('batch-failure-limit').value = '0';
                stopPolicyTouched = true;
                updateTargetRequestBudget();
                vscode.postMessage({
                    command: 'setStopPolicy',
                    settings: { failureLimit: 5, qualityNoImprovementLimit: 3, batchFailureLimit: 0 }
                });
                updateFocusMutationHint();
            };
        }

        document.getElementById('lang-select').onchange = (e) => {
            vscode.postMessage({ command: 'setLanguage', lang: e.target.value });
        };
        document.getElementById('prompt-strategy').onchange = (e) => {
            if (analysisRunning || environmentBusy) return;
            updateFocusMutationHint();
            vscode.postMessage({ command: 'setPromptStrategy', strategy: e.target.value });
        };
        function updateValidationScope() {
            const full = document.getElementById('validation-mode').value === 'full';
            const hint = document.getElementById('validation-scope');
            if (hint) hint.textContent = full
                ? i18n.fullScopeHint
                : i18n.executionScopeHint;
            for (const id of ['max-loop', 'mutpy-timeout', 'mutation-engine', 'mutation-workers']) {
                document.getElementById(id).disabled = !full || analysisRunning;
            }
        }
        updateValidationScope();
        document.getElementById('validation-mode').onchange = (e) => {
            if (analysisRunning) return;
            updateValidationScope();
            vscode.postMessage({ command: 'setValidationMode', mode: e.target.value });
        };
        document.getElementById('pipeline-version').onchange = (e) => {
            if (analysisRunning) return;
            const val = e && e.target ? e.target.value : document.getElementById('pipeline-version').value;
            document.getElementById('v2-settings').style.display = val === 'v2-case-table' ? 'block' : 'none';
            document.getElementById('v2-review-settings').style.display = val === 'v2-case-table' ? 'block' : 'none';
            updatePipelineVersionSummary();
            updateFocusMutationHint();
            vscode.postMessage({ command: 'setPipelineSetting', key: 'pipelineVersion', value: val });
        };
        updatePipelineVersionSummary();
        document.getElementById('spec-oracle').onchange = (e) => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'setPipelineSetting', key: 'specOracle', value: e.target.value });
        };
        document.getElementById('case-table-review').onchange = (e) => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'setPipelineSetting', key: 'caseTableReview', value: e.target.value });
        };
        document.getElementById('edge-variants').onchange = (e) => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'setPipelineSetting', key: 'edgeVariants', value: e.target.value });
        };
        document.getElementById('oracle-routing').addEventListener('change', (e) => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'setPipelineSetting', key: 'oracleRouting', value: e.target.value });
        });
        ['extendedVariants', 'callChecks', 'staticChecks', 'bugPatterns', 'commentSpec'].forEach(key => {
            document.getElementById('pipeline-' + key).onchange = (e) => {
                if (analysisRunning) return;
                vscode.postMessage({ command: 'setPipelineSetting', key, value: e.target.value });
            };
        });
        document.getElementById('quality-analyst').onchange = (e) => {
            if (analysisRunning) return;
            const val = e && e.target ? e.target.value : document.getElementById('quality-analyst').value;
            updateFocusMutationHint();
            vscode.postMessage({ command: 'setPipelineSetting', key: 'qualityAnalyst', value: val });
        };
        updateFocusMutationHint();
        document.getElementById('requirements-file-pick').onclick = () => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'pickRequirementsFile' });
        };
        document.getElementById('requirements-file-clear').onclick = () => {
            if (analysisRunning) return;
            document.getElementById('requirements-file').value = '';
            vscode.postMessage({ command: 'setPipelineSetting', key: 'requirementsFile', value: '' });
        };
        const btnRefreshConfirmations = document.getElementById('btn-refresh-confirmations');
        if (btnRefreshConfirmations) {
            btnRefreshConfirmations.onclick = () => {
                vscode.postMessage({ command: 'loadConfirmationQueue' });
            };
        }
        let currentConfirmationQueueDir = '';
        function renderConfirmationQueue(queue, queueDir) {
            currentConfirmationQueueDir = queueDir || '';
            const items = Array.isArray(queue && queue.items) ? queue.items : [];
            const openCount = items.filter(it => it.status === 'open').length;
            const badge = document.getElementById('confirmation-open-count');
            if (badge) badge.textContent = String(openCount);
            const statusEl = document.getElementById('confirmation-queue-status');
            if (statusEl) {
                statusEl.textContent = items.length ? (openCount + ' / ' + items.length + ' open') : '${t('ui.confirmationQueueEmpty')}';
            }
            const container = document.getElementById('confirmation-queue-list');
            if (!container) return;
            container.innerHTML = '';
            if (!items.length) return;
            const groups = new Map();
            items.forEach(item => {
                const key = (item.targetFile || '') + '::' + (item.funcName || '');
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(item);
            });
            groups.forEach((groupItems, targetKey) => {
                groupItems.sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1));
                const box = document.createElement('div');
                box.style.cssText = 'border:1px solid var(--vscode-editorGroup-border); border-radius:4px; padding:6px; margin-bottom:8px;';
                const header = document.createElement('div');
                header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-weight:600; font-size:11px;';
                const title = document.createElement('span');
                title.textContent = targetKey;
                const rerunBtn = document.createElement('button');
                rerunBtn.type = 'button';
                rerunBtn.textContent = '${t('ui.confirmationRerunTarget')}';
                rerunBtn.style.cssText = 'margin:0; padding:2px 6px; font-size:10px;';
                rerunBtn.onclick = () => {
                    const first = groupItems[0];
                    vscode.postMessage({ command: 'rerunTargetWithLatestSpec', targetFile: first.targetFile, funcName: first.funcName });
                };
                header.appendChild(title);
                header.appendChild(rerunBtn);
                box.appendChild(header);
                groupItems.forEach(item => {
                    const rowDiv = document.createElement('div');
                    rowDiv.style.cssText = 'border-top:1px solid var(--vscode-editorGroup-border); padding:4px 0; font-size:11px; opacity:' + (item.status === 'open' ? '1' : '0.65') + ';';
                    const summary = document.createElement('div');
                    summary.textContent = '[' + item.type + ' / ' + item.status + '] ' + (item.type === 'draft' ? ((item.draftId || '') + ': ' + (item.draftText || '')) : ((item.rowId || '') + ' ' + (item.callDisplay || '') + (item.reason ? ' (' + item.reason + ')' : '')));
                    rowDiv.appendChild(summary);
                    if (item.suggestedFix) {
                        const fixPre = document.createElement('pre');
                        fixPre.style.cssText = 'margin:3px 0; padding:3px; font-size:10px; white-space:pre-wrap; user-select:all; background:var(--vscode-editor-inactiveSelectionBackground);';
                        fixPre.textContent = 'Line ' + item.suggestedFix.line + ': ' + item.suggestedFix.before + ' -> ' + item.suggestedFix.after;
                        rowDiv.appendChild(fixPre);
                    }
                    if (item.status === 'open') {
                        const inputEl = document.createElement('input');
                        inputEl.type = 'text';
                        inputEl.placeholder = item.type === 'draft' ? 'Edit draft spec (optional)' : 'Correct spec sentence (optional)';
                        inputEl.value = item.type === 'draft' ? (item.draftText || '') : '';
                        inputEl.style.cssText = 'width:100%; margin:3px 0; font-size:11px;';
                        rowDiv.appendChild(inputEl);
                        const btnRow = document.createElement('div');
                        btnRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; margin-top:2px;';
                        const addBtn = (label, action) => {
                            const b = document.createElement('button');
                            b.type = 'button';
                            b.textContent = label;
                            b.style.cssText = 'margin:0; padding:2px 6px; font-size:10px;';
                            b.onclick = () => {
                                vscode.postMessage({ command: 'answerConfirmationItem', queueDirectory: currentConfirmationQueueDir, itemId: item.id, action, specText: inputEl.value });
                            };
                            btnRow.appendChild(b);
                        };
                        if (item.type === 'mismatch') {
                            addBtn('程式有錯', 'program-wrong');
                            addBtn('程式是對的', 'program-right');
                        } else if (item.type === 'needs-review') {
                            addBtn('這是 bug', 'bug');
                            addBtn('這是預期行為', 'expected-behavior');
                        } else if (item.type === 'draft') {
                            addBtn('確認', 'confirm-draft');
                            addBtn('刪除', 'delete-draft');
                        }
                        addBtn('略過', 'skip');
                        rowDiv.appendChild(btnRow);
                    }
                    box.appendChild(rowDiv);
                });
                container.appendChild(box);
            });
        }
        document.getElementById('mutation-engine').onchange = (e) => {
            if (analysisRunning) return;
            vscode.postMessage({ command: 'setMutationEngine', engine: e.target.value });
        };
        function mutationWorkerCount() {
            const workers = Number(document.getElementById('mutation-workers').value);
            return Number.isInteger(workers) && workers >= 1 && workers <= 4 ? workers : 2;
        }
        document.getElementById('mutation-workers').onchange = () => {
            if (analysisRunning) return;
            const workers = mutationWorkerCount();
            document.getElementById('mutation-workers').value = String(workers);
            vscode.postMessage({ command: 'setMutationWorkers', workers });
        };

        document.getElementById('btn-save-ollama-url').onclick = () => {
            const url = document.getElementById('ollama-url').value;
            vscode.postMessage({ command: 'saveOllamaUrl', url });
        };

        document.getElementById('env-type').onchange = (e) => {
            const val = e.target.value;
            document.getElementById('local-ui').style.display = val === 'local' ? 'block' : 'none';
            document.getElementById('cloud-ui').style.display = val === 'cloud' ? 'block' : 'none';
            document.getElementById('custom-ui').style.display = val === 'custom' ? 'block' : 'none';
            saveUiState({ envType: val });
        };

        document.getElementById('btn-browse-proj').onclick = () => vscode.postMessage({ command: 'browseProjectFolder' });
        document.getElementById('btn-batch-scope').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            vscode.postMessage({ command: 'previewBatchScope', projectRoot: document.getElementById('project-path').value,
                outputPath: document.getElementById('output-path').value });
        };
        document.getElementById('btn-browse-out').onclick = () => vscode.postMessage({ command: 'browseFolder' });
        function resetFunctionSelection() {
            const functions = document.getElementById('func-select');
            functions.innerHTML = '<option value="">all</option>';
            functions.value = '';
            functions.disabled = true;
            currentFileRelative = '';
            currentFileFunctions = [];
            checkedFileFunctions.clear();
            renderFunctionCheckboxes();
        }
        document.getElementById('file-select').onchange = (e) => { 
            resetFunctionSelection();
            if(e.target.value) vscode.postMessage({ command: 'getFunctions', filePath: e.target.value }); 
        };

        document.getElementById('btn-func-select-all').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            for (const fn of currentFileFunctions) checkedFileFunctions.add(fn);
            renderFunctionCheckboxes();
        };
        document.getElementById('btn-func-deselect-all').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            checkedFileFunctions.clear();
            renderFunctionCheckboxes();
        };
        document.getElementById('btn-add-targets').onclick = () => {
            if (analysisRunning || environmentBusy || !currentFileRelative || currentFileFunctions.length === 0) return;
            const seen = new Set(targetList.map(item => targetIdentityKey(item.file, item.target)));
            for (const fn of currentFileFunctions) {
                if (!checkedFileFunctions.has(fn)) continue;
                const key = targetIdentityKey(currentFileRelative, fn);
                if (!seen.has(key)) {
                    seen.add(key);
                    targetList.push({ file: currentFileRelative, target: fn });
                }
            }
            clearTargetListImportIssue();
            renderTargetList();
            persistTargetList();
        };
        document.getElementById('btn-batch-func-select-all').onclick = () => {
            if (analysisRunning || environmentBusy || !batchScopeMode) return;
            for (const candidate of batchScopeCandidates) candidate.selected = true;
            clearTargetListImportIssue();
            targetList = batchScopeCandidates.map(item => ({ file: item.file, target: item.target }));
            renderBatchScopeCandidates();
            renderTargetList();
            persistTargetList();
        };
        document.getElementById('btn-batch-func-deselect-all').onclick = () => {
            if (analysisRunning || environmentBusy || !batchScopeMode) return;
            for (const candidate of batchScopeCandidates) candidate.selected = false;
            targetList = [];
            renderBatchScopeCandidates();
            renderTargetList();
            persistTargetList();
        };
        document.getElementById('btn-exit-batch-scope').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            batchScopeMode = false;
            batchScopeCandidates = [];
            renderBatchScopeCandidates();
        };
        document.getElementById('btn-clear-targets').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            // Clear everything a user could read as "still selected": list, scope candidates, checks, status and warnings.
            targetList = [];
            batchScopeMode = false;
            batchScopeCandidates = [];
            renderBatchScopeCandidates();
            checkedFileFunctions.clear();
            renderFunctionCheckboxes();
            document.getElementById('target-list-status').textContent = '';
            document.getElementById('batch-scope-status').textContent = i18n.batchScopeGuide;
            clearTargetListImportIssue();
            renderTargetList();
            persistTargetList();
        };
        document.getElementById('btn-export-targets').onclick = () => {
            if (analysisRunning || environmentBusy || targetList.length === 0) return;
            vscode.postMessage({
                command: 'exportTargetList',
                projectRoot: document.getElementById('project-path').value,
                targets: targetList.map(item => ({ file: item.file, target: item.target }))
            });
        };
        document.getElementById('btn-import-targets').onclick = () => {
            if (analysisRunning || environmentBusy) return;
            vscode.postMessage({
                command: 'importTargetList',
                projectRoot: document.getElementById('project-path').value
            });
        };

        document.getElementById('btn-save-key').onclick = () => {
            const newName = document.getElementById('new-key-name').value;
            const newModel = document.getElementById('new-key-model').value;
            const newValue = document.getElementById('new-key-value').value;
            const oldName = document.getElementById('api-key-select').value;
            if (newName && newModel && newValue) vscode.postMessage({ command: 'updateApiKey', oldName, newName, model: newModel, key: newValue });
        };
        document.getElementById('btn-del-key').onclick = () => {
            const name = document.getElementById('api-key-select').value;
            if (name) vscode.postMessage({ command: 'deleteApiKey', name });
        };
        document.getElementById('api-key-select').onchange = (e) => {
            const name = e.target.value;
            document.getElementById('new-key-name').value = name || '';
            document.getElementById('new-key-model').value = currentKeys[name]?.model || '';
            document.getElementById('new-key-value').value = '';
            saveUiState({ cloudKeyName: name || '' });
        };

        document.getElementById('btn-refresh-models').onclick = () => vscode.postMessage({ command: 'getInitialData' });
        document.getElementById('btn-clear-log').onclick = () => document.getElementById('log-area').value = '';

        function applyCustomSetting(name) {
            const data = currentCustomKeys[name] || {url: '', model: '', key: ''};
            document.getElementById('custom-name').value = name || '';
            document.getElementById('custom-url').value = data.url || '';
            document.getElementById('custom-model').value = data.model || '';
            document.getElementById('custom-key').value = data.key || '';
            customFormEdited = false;
        }
        document.getElementById('custom-api-select').onchange = (e) => {
            const name = e.target.value;
            applyCustomSetting(name);
            saveUiState({ customKeyName: name || '' });
        };
        for (const id of ['custom-name', 'custom-url', 'custom-model', 'custom-key']) {
            document.getElementById(id).addEventListener('input', () => { customFormEdited = true; });
        }

        document.getElementById('btn-save-custom').onclick = () => {
            const newName = document.getElementById('custom-name').value;
            const url = document.getElementById('custom-url').value;
            const model = document.getElementById('custom-model').value;
            const key = document.getElementById('custom-key').value;
            const oldName = document.getElementById('custom-api-select').value;
            if (newName && url && model) vscode.postMessage({ command: 'updateCustomKey', oldName, newName, url, model, key });
        };

        document.getElementById('btn-del-custom').onclick = () => {
            const name = document.getElementById('custom-api-select').value;
            if (name) vscode.postMessage({ command: 'deleteCustomKey', name });
        };

        document.getElementById('btn-abort').onclick = () => vscode.postMessage({ command: 'abortTest' });
        
        const getStartParams = () => {
            const envType = document.getElementById('env-type').value;
            let modelName = '';
            if (envType === 'local') modelName = document.getElementById('model-select').value;
            else if (envType === 'cloud') modelName = currentKeys[document.getElementById('api-key-select').value]?.model || '';
            else if (envType === 'custom') modelName = document.getElementById('custom-model').value;

            return { envType, modelName, cloudKeyName: envType === 'cloud' ? document.getElementById('api-key-select').value : undefined };
        };

        document.getElementById('btn-import-setup').onclick = () => {
            const projectRoot = document.getElementById('project-path').value;
            if (!projectRoot) { alert(i18n.selectProject); return; }
            vscode.postMessage({ command: 'prepareImportSetup', projectRoot, outputPath: document.getElementById('output-path').value });
        };
        document.getElementById('btn-resource-setup').onclick = () => {
            const projectRoot = document.getElementById('project-path').value;
            if (!projectRoot) { alert(i18n.selectProject); return; }
            vscode.postMessage({ command: 'configureTestResources', projectRoot, outputPath: document.getElementById('output-path').value });
        };
        document.getElementById('btn-prepare-env').onclick = () => {
            const projectRoot = document.getElementById('project-path').value;
            vscode.postMessage(projectRoot ? { command: 'prepareProjectEnvironment', projectRoot }
                : { command: 'browseProjectFolder' });
        };
        document.getElementById('btn-prepare-env-scope').onclick = () => {
            vscode.postMessage({ command: 'preparePythonEnvironment',
                filePath: document.getElementById('file-select').value,
                projectRoot: document.getElementById('project-path').value });
        };

        const environmentSelection = () => ({ filePath: document.getElementById('file-select').value,
            projectRoot: document.getElementById('project-path').value });
        document.getElementById('btn-test-cloud').onclick = () => {
            const cloudKeyName = document.getElementById('api-key-select').value;
            if(!cloudKeyName) return vscode.postMessage({ command: 'appendLog', text: 'Please select a Cloud setting.' });
            vscode.postMessage({ command: 'testConnection', envType: 'cloud', cloudKeyName, timeoutSeconds: Number(document.getElementById('timeout-sec').value), ...environmentSelection() });
        };
        document.getElementById('btn-test-local').onclick = () => {
            const modelName = document.getElementById('model-select').value;
            if(!modelName) return vscode.postMessage({ command: 'appendLog', text: 'Please select a Local model.' });
            vscode.postMessage({ command: 'testConnection', envType: 'local', modelName, contextRevision: runtimeContextRevision, timeoutSeconds: Number(document.getElementById('timeout-sec').value), ...environmentSelection() });
        };
        document.getElementById('btn-test-custom').onclick = () => {
            const customUrl = document.getElementById('custom-url').value;
            const modelName = document.getElementById('custom-model').value;
            const customKey = document.getElementById('custom-key').value;
            if(!customUrl || !modelName) return vscode.postMessage({ command: 'appendLog', text: 'Please provide Custom API URL and Model Name.' });
            vscode.postMessage({ command: 'testConnection', envType: 'custom', customUrl, modelName, customKey, timeoutSeconds: Number(document.getElementById('timeout-sec').value), ...environmentSelection() });
        };

        function getCommonExecutionOptions() {
            return {
                ollamaUrl: document.getElementById('ollama-url').value,
                promptStrategy: document.getElementById('prompt-strategy').value,
                validationMode: document.getElementById('validation-mode').value,
                mutationEngine: document.getElementById('mutation-engine').value,
                mutationWorkers: mutationWorkerCount(),
                maxLoops: parseInt(document.getElementById('max-loop').value, 10) || 5,
                stopPolicy: stopPolicySettings(),
                mutpyTimeout: parseInt(document.getElementById('mutpy-timeout').value, 10) || 60,
                ...executionTimingSettings(),
                outputPath: document.getElementById('output-path').value,
                customUrl: document.getElementById('custom-url').value,
                customKey: document.getElementById('custom-key').value
            };
        }

        function setRunningState(isBatch) {
            analysisRunning = true;
            updateLocalContextControls();
            updateValidationScope();
            document.getElementById('lang-select').disabled = true;
            document.getElementById('validation-mode').disabled = true;
            document.getElementById('btn-prepare-env').disabled = true;
            document.getElementById('btn-prepare-env-scope').disabled = true;
            document.getElementById('btn-import-setup').disabled = true;
            document.getElementById('btn-resource-setup').disabled = true;
            document.getElementById('btn-batch-scope').disabled = true;
            document.getElementById('btn-run').disabled = true;
            document.getElementById('btn-run').innerText = isBatch ? '⏳ Testing all...' : '⏳ Testing...';
            document.getElementById('btn-abort').style.display = 'block';
            document.getElementById('btn-abort').disabled = false;
            document.getElementById('btn-abort').textContent = i18n.abortBtn;
        }

        document.getElementById('btn-run').onclick = () => {
            const { envType, modelName, cloudKeyName } = getStartParams();
            const filePath = document.getElementById('file-select').value;
            const batchPath = document.getElementById('project-path').value;
            
            if(environmentBusy || document.getElementById('btn-run').disabled) return;
            if (!executionTimingSettings()) {
                vscode.postMessage({ command: 'appendLog', text: timingMessages.invalid });
                return;
            }
            if (!stopPolicySettings()) {
                vscode.postMessage({ command: 'appendLog', text: ${JSON.stringify(localize('停止政策必須是有效整數；單目標失敗上限至少 1，其餘至少 0。'))} });
                return;
            }
            if (targetListImportIssue) {
                showRunHint(runBlockText());
                return;
            }
            const hasTargetList = targetList.length > 0;
            if (batchScopeMode && !hasTargetList) {
                vscode.postMessage({ command: 'appendLog', text: 'Please select at least one target function.' });
                return;
            }
            if(!envType || !modelName || (!filePath && !batchPath) || (envType === 'cloud' && !cloudKeyName)) {
                vscode.postMessage({ command: 'appendLog', text: 'Please select Env, Model, and Project or File.' });
                return;
            }
            // Never fall back to a whole-folder run silently: that needs an explicit scope choice or a loaded list first.
            if (!hasTargetList && !filePath) {
                showRunHint(i18n.runNeedsScope);
                return;
            }
            let singleFileTargets = null;
            if (!hasTargetList && filePath && currentFileFunctions.length > 0) {
                if (checkedFileFunctions.size === 0) {
                    showRunHint(i18n.runNoCheckedFunctions);
                    return;
                }
                if (checkedFileFunctions.size < currentFileFunctions.length && batchPath && currentFileRelative) {
                    singleFileTargets = currentFileFunctions.filter(fn => checkedFileFunctions.has(fn))
                        .map(fn => ({ file: currentFileRelative, target: fn }));
                }
            }

            setRunningState(hasTargetList || !!singleFileTargets);

            const currentProj = document.getElementById('project-path').value;
            if (lastTestedProjectPath && lastTestedProjectPath !== currentProj) {
                resultsMap.clear();
                groupOpenState.clear();
                defaultGroupsOpen = true;
                renderDashboard();
            }
            lastTestedProjectPath = currentProj;

            if (hasTargetList) {
                vscode.postMessage({
                    command: 'startBatchAnalysis',
                    envType, modelName, cloudKeyName, batchPath: batchPath || filePath,
                    targets: targetList.map(item => ({ file: item.file, target: item.target })),
                    ...getCommonExecutionOptions()
                });
                return;
            }

            if (singleFileTargets) {
                vscode.postMessage({
                    command: 'startBatchAnalysis',
                    envType, modelName, cloudKeyName, batchPath,
                    targets: singleFileTargets,
                    ...getCommonExecutionOptions()
                });
                return;
            }

            vscode.postMessage({
                command: 'startAnalysis',
                envType, modelName, cloudKeyName, filePath,
                funcName: document.getElementById('func-select').value,
                ...getCommonExecutionOptions()
            });
        };

    </script>
</body>
</html>`;
}
