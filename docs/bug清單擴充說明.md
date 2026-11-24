# Bug 清單擴充說明（PR #24）

本文件對應 `data/bug_patterns/extended_catalog.json`（`extended-catalog-v1`），說明 PR #24 所補齊之通用輸入邊界、呼叫行為檢查、靜態檢查與通用防護候選的實作方式與邊界條件。

所有項目皆可追溯至公開文獻或靜態檢查規範（TSSB-3M、PyResBugs、G-SWFIT、flake8-bugbear B001/B006/B023/B031/B909、pyflakes F632、Khan et al. TSE 2021、PyTER），不針對特定評測集或特定函式硬編碼。

---

## 1. 擴充輸入變化算子（E07～E14，`extendedVariants`）

在 `python_scripts/case_variants.py` 的既有 PR #22 算子之後依序附加，由 `llmUnitTest.extendedVariants`（`auto | off`，預設 `auto`）控制；當 `edgeVariants` 為 `off` 時一併關閉。啟用時每目標變化列上限由 16 提升至 24，排序維持「算子優先序＋輪流分給各參數」。

| 編號 | 算子（operator） | 實作方式 | 說明與限制 |
| --- | --- | --- | --- |
| E07 | `seq-empty`、`seq-single` | list/tuple/set/dict 改為同型別空值，或僅保留第一個元素 | 空容器不重複產生 `seq-empty`；長度 ≤ 1 不重複產生 `seq-single` |
| E08 | `list-to-iterator` | list/tuple 轉為 `iter([...])` | 擴充四處字面值白名單（`case_capture_runner`、`case_row_validator`、`case_variants`、`rowToTest`），且每次呼叫皆重新由文字求值 |
| E09 | `list-to-tuple`、`tuple-to-list` | list 與 tuple 容器型別互換 | 僅對實際為 list 或 tuple 的參數觸發 |
| E10 | `num-int-to-float`、`num-negate`、`num-large`、`float-nan`、`float-inf` | int 轉 float（bool 除外）、非零數取負、換成 `1000000000000000000`、float 換成 `float('nan')`／`float('inf')` | 擴充四處白名單支援 `float('nan')`/`float('inf')`/`float('-inf')`；NaN 測試改用 `math.isnan` 斷言 |
| E11 | `bool-as-int` | `True`↔`1`、`False`↔`0` | 僅對 bool 或值為 `0`/`1` 的 int 觸發 |
| E12 | `dict-drop-key` | 依排序後的 key 刪掉第一個鍵 | 僅對非空 dict 觸發 |
| E13 | `seq-duplicate`、`seq-reverse` | 第一個元素重複一次；序列長度 ≥ 2 時反轉順序 | 僅對 list/tuple 觸發；反轉後與原值相同時略過 |
| E14 | `str-to-bytes`、`bytes-to-str` | ASCII 字串轉 bytes；ASCII bytes/bytearray 轉 str | 僅對純 ASCII 內容轉換，非 ASCII 略過 |

---

## 2. 呼叫行為檢查（O03、O05、P01 動態面、P09，`callChecks`）

在 `python_scripts/case_capture_runner.py` 於同行程、同模組物件中執行，不呼叫模型，由 `llmUnitTest.callChecks`（`auto | off`，預設 `auto`）控制，產物為 `call_checks.json` 並於 `spec_mismatch.md` 顯示「呼叫行為提示」。

| 編號 | 項目 | 實作方式 | 判定與限制 |
| --- | --- | --- | --- |
| O05、P01 | `repeatCall` | 參數重新由文字求值、mock 重新建立後再呼叫一次 | 兩次結果不同 → 標記 `needs-review`（`oracleSource: "repeat-call"`），不進正式測試；若原為 `spec-mismatch` 則保留原判並附加證據 |
| P09 | `argumentMutation` | 首次呼叫前後取各參數 `repr`（截斷 200 字）比對 | 有變化且 docstring／需求未含 `modif`/`in place`/`in-place`/`mutat`/`sort`/`append`/`update`（不分大小寫）→ `needs-review`（`oracleSource: "argument-mutation"`），不進正式測試 |
| O03 | `mockCalls` | 記錄各 mock 呼叫次數與前 3 次參數 `repr` | 不改變 `oracleStatus`；正式測試加入 `assert_called` 與 `call_count` 斷言；`count == 0` 寫入提示 |

---

## 3. 靜態檢查（P01～P05、P07、P10，`staticChecks`）

純 Python `ast` 實作於 `python_scripts/static_bug_checks.py`（不依賴 flake8/pyflakes），僅掃描目標函式（含預設參數）。結果寫入 `static_findings.json` 並附加至 `final_report.md` 與 `spec_mismatch.md`，不影響層級判定或 `oracleStatus`。

| 編號 | rule id | 條件 | 說明與限制 |
| --- | --- | --- | --- |
| P01 | `mutable-default` | 預設參數為 list/dict/set 字面值或 `list()`/`dict()`/`set()` | 同時涵蓋位置與 keyword-only 預設參數 |
| P02 | `loop-closure` | 迴圈內定義的 `lambda`／巢狀 `def` 讀取迴圈變數且未以預設參數綁定 | 靜態分析不區分立即呼叫與延後呼叫，僅作提示 |
| P03 | `mutate-iterated` | `for x in v:` 迴圈內呼叫 `v.remove/append/pop/insert/clear/extend` 或 `del v[...]` | 僅偵測直接針對同變數名稱 `v` 的操作 |
| P04 | `groupby-reuse` | `itertools.groupby` 的 group 變數於迴圈本體被讀取 2 次以上 | 涵蓋 `groupby(...)` 與 `itertools.groupby(...)` |
| P05 | `swallowed-exception` | 裸 `except:` 或 `except Exception:`/`BaseException:` 本體僅為 `pass`、`return <常數>` 或 `continue` | 不限縮業務明確處理的特定例外 |
| P07 | `param-overwritten` | 參數於被讀取前即被重賦值；或區域變數遮蔽內建名稱（`list`/`dict`/`str`/`id`/`type`/`input`/`max`/`min`/`sum`/`len`）後又當函式呼叫 | 只檢查函式頂層線性賦值順序與同作用域呼叫 |
| P10 | `is-literal` | `is`／`is not` 任一側為 `str`/`bytes`/`int`/`float` 字面值 | `None`/`True`/`False` 除外 |

---

## 4. 通用防護候選（O01，`guard_candidates.py`）

- `python_scripts/guard_candidates.py` 實作 `missing-if-guard`（依據 PyResBugs MIFS 10.11% 與 G-SWFIT），對目標函式前 4 個參數各產生 6 種前置條件模板，插於 docstring 之後，上限 12 個候選並以 `compile()` 驗證語法，輸出格式對齊 `sstub-candidates-v1`。
- **目前狀態**：因基底 `lane_edition` 尚未合併 PR #23，依規格僅完成腳本與單元測試，尚未接入流程；**待 PR #23 合併後由監督接上**。
