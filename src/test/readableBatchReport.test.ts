import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { callText, oracleLabel, renderReadableHead, rowStatusLabel } from '../pipeline/caseTable/readableReport';
import { renderReadableBatchReport, summarizeCaseTableTarget } from '../pipeline/readableBatchReport';
import { CaseRow } from '../pipeline/caseTable/caseTable';

const write = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
};
const row = (id: string, fields: Partial<CaseRow>): CaseRow => ({ id, origin: 'analyst', scenario: `scenario ${id}`, category: 'normal',
    call: { args: '([1, 2, -4, 5],)', kwargs: '{}' }, mocks: [], status: 'test-passed', ...fields } as CaseRow);

test('calls, sources and statuses read as plain Chinese; simple keyword dicts become keyword arguments', () => {
    assert.equal(callText('below_zero', row('C1', {})), 'below_zero([1, 2, -4, 5])');
    assert.equal(callText('Box.grow', row('C1', { call: { args: '(5,)', kwargs: "{'high': 10, 'label': 'a, b'}" } })), "grow(5, high=10, label='a, b')");
    assert.equal(callText('f', row('C1', { call: { args: '()', kwargs: '{**base}' } })), 'f(**{**base})');
    assert.equal(callText('f', row('C1', { call: { needsSetup: 'an open file' } })), '（需要前置設定：an open file）');
    assert.equal(oracleLabel({ oracleStatus: 'observed-unconfirmed' }), '實際結果（未經規格確認）');
    assert.equal(oracleLabel({ oracleStatus: 'spec-matched', oracleSource: 'user' }), '規格確認（使用者確認）');
    assert.equal(rowStatusLabel({ status: 'capture-failed', reason: 'unknown-dependency' }), '無法執行：用到未知的外部依賴');
    const head = renderReadableHead({ target: 'below_zero', terminal: 'failed', reasonCode: 'no-valid-case-rows', coveragePercent: null,
        mutationScore: null, mutationNotApplicable: false, timing: { modelMs: 1500, toolMs: 61000 }, requestsByStep: { analyst: 2, review: 0 }, modelRequests: 2,
        rows: [] }).join('\n');
    assert.match(head, /沒有交出可用的測試：模型沒有產生任何格式正確的測資列。/);
    assert.match(head, /- 模型時間 1\.5 秒；程式執行時間 1\.0 分鐘。/);
    assert.match(head, /- 模型請求共 2 次：analyst 2。/);
});

test('報告.md lists the summary, each function, possible bugs with quotes, votes and fix, items to confirm and grouped failures', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readable-batch-'));
    try {
        write(path.join(root, 'batch_manifest.json'), { startedAt: '2026-11-28T00:00:00Z', finishedAt: '2026-11-28T00:10:00Z', targets: [
            { file: 'pkg/bank.py', target: 'below_zero', terminalStatus: 'usable', reportDirectory: 'bank/below_zero' },
            { file: 'pkg/xor.py', target: 'string_xor', terminalStatus: 'failed', reportDirectory: 'xor/string_xor' },
            { file: 'pkg/empty.py', target: 'noop', terminalStatus: 'usable', reportDirectory: 'empty/noop' }] });
        const bank = path.join(root, 'bank', 'below_zero');
        write(path.join(bank, 'v2_result.json'), { terminal: 'usable', reasonCode: 'usable', rows: { testPassed: 8 }, modelRequests: 31,
            coverage: { available: true, linePercent: 100 }, mutation: { score: 85.71428571428571 } });
        write(path.join(bank, 'final_report.md'), '# report\n');
        write(path.join(bank, 'case_table.json'), { rows: [
            row('C8', { status: 'captured', oracleStatus: 'spec-mismatch', oracleSource: 'pattern-fix', expected: { kind: 'return', value: 'True', source: 'spec', confirmedBySpec: true },
                actual: { kind: 'return', value: 'False' } }),
            row('C9', { oracleStatus: 'needs-review', downgradeReason: 'representation-only' })] });
        write(path.join(bank, 'pattern_findings.json'), { findings: [{ rowId: 'C8', decision: 'alternative-supported', line: 7, before: 'if balance < 0:', after: 'if balance <= 0:',
            votes: [1, 2, 3].map(() => ({ supports: 'alternative', basisVerified: true, basis: 'return True when the balance falls below zero' })) }] });
        write(path.join(bank, 'review.json'), { flags: [{ id: 'C3', reason: 'Returns True when balance equals zero.' }] });
        write(path.join(bank, 'role_events.jsonl'), [{ stage: 'model-request', status: 'completed', detail: { elapsedMs: 30000 } }].map(item => JSON.stringify(item)).join('\n'));
        write(path.join(bank, 'tool_timings.jsonl'), [{ status: 'requested', elapsedMs: 0, timeoutMs: 900000, limitedByTarget: true },
            { status: 'completed', elapsedMs: 4000, timeoutMs: 900000, limitedByTarget: true },
            { status: 'completed', elapsedMs: 2000, timeoutMs: 800000, limitedByTarget: true }].map(item => JSON.stringify(item)).join('\n'));
        write(path.join(root, 'xor', 'string_xor', 'v2_result.json'), { terminal: 'failed', reasonCode: 'no-valid-case-rows', rows: { testPassed: 0 }, modelRequests: 2,
            coverage: null, mutation: { score: null, failure: null } });
        write(path.join(root, 'empty', 'noop', 'v2_result.json'), { terminal: 'usable', reasonCode: 'usable', rows: { testPassed: 1 }, modelRequests: 1,
            coverage: { available: true, linePercent: 100 }, mutation: { score: null, reasonCode: 'no-scorable-mutants' } });
        const report = renderReadableBatchReport(root);
        assert.match(report, /- 函式數：3；交出可用測試：2。/);
        assert.match(report, /- 可能的 bug：1 個函式、共 1 列（規格不符）；待確認：2 項（審查員意見不計入 bug 數）。/);
        assert.match(report, /- 平均突變分數：42\.9%（所有函式平均，失敗算 0；沒有可計分突變體而排除 1 題）；只算有分數的函式：85\.7%（1 題）。/);
        assert.match(report, /- 時間：總時間 10\.0 分鐘；模型時間 30\.0 秒；程式執行時間 6\.0 秒。/);
        assert.match(report, /- 模型請求：共 34 次；平均每個函式 11\.3 次。/);
        assert.match(report, /\| pkg\/bank\.py \| below_zero \| 可能有 bug \| 8 \| 100% \| 85\.7% \| 1 \| 31 \| 約 1\.7 分鐘 \| \[報告\]\(bank\/below_zero\/final_report\.md\) \|/);
        assert.match(report, /\| pkg\/empty\.py \| noop \| 交出測試 \| 1 \| 100% \| 不適用 \|/);
        assert.match(report, /- 輸入：`below_zero\(\[1, 2, -4, 5\]\)`\n- 規格要求：`True`；實際結果：`False`\n- 規格原文：「return True when the balance falls below zero」\n- 投票：二選一投票 3 票中 3 票支持規格\n- 建議修正（候選/);
        assert.match(report, /`if balance < 0:` → `if balance <= 0:`/);
        assert.match(report, /- `below_zero` C9（降級）：.*只差在寫法/);
        assert.match(report, /- `below_zero` C3（審查員意見）：Returns True when balance equals zero\.（審查員意見，未經規格裁判確認，不計入 bug 數）/);
        assert.match(report, /### 模型沒有產生任何格式正確的測資列（`no-valid-case-rows`，1 題）\n\n- 建議：查看 case_table_rejections\.json/);
        assert.ok(report.trimEnd().endsWith(report.slice(report.indexOf('## 名詞說明')).trimEnd()));
        assert.deepEqual(summarizeCaseTableTarget(bank, 'below_zero'), { included: true, outcome: '可用（交出測試）', reason: '可能有 1 個 bug（規格不符）',
            coverage: '100%', mutation: '85.7%' });
        assert.equal(summarizeCaseTableTarget(path.join(root, 'empty', 'noop'), 'noop')!.mutation, '不適用（沒有可計分的突變體）');
        assert.equal(summarizeCaseTableTarget(path.join(root, 'xor', 'string_xor'), 'string_xor')!.reason, '模型沒有產生任何格式正確的測資列');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
