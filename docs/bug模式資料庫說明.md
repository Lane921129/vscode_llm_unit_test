# Bug 模式資料庫說明（PR #23）

本文件說明 `data/bug_patterns/sstub_catalog.json`（`sstub-catalog-v1`）與 `python_scripts/sstub_candidates.py` 所實作的 20 種單敘述錯誤（SStuB）模式與雙向改寫規則。

## 1. 文獻來源

- **TSSB-3M**：[Richter & Wehrheim, MSR 2022，Table 1](https://arxiv.org/html/2201.12046#S3.T1) 的 20 種模式及頻率排序；兩份資料集比例都依此表保存，並非對本工具偵測率的承諾。
- **PySStuBs**：[Kamienski et al., MSR 2021](https://softwareprocess.es/pubs/kamienski2021MSR-pysstubs.pdf)，Python 單敘述模式定義。原草稿的 PySStuBs 比例已依原文表格核正。

## 2. 通用改寫原則與防洩題規範

- 所有候選版本僅修改**目標函式本體**，每次僅改一個敘述，經 `compile()` 檢查語法且與原 AST 不同者才保留，依 `(rank, line, column)` 排序去重後取前 `limit`（預設 60）個。
- 替代來源僅限通用資訊：目標函式作用域內可見的區域變數與參數、同模組定義或匯入的名稱、`dir()` 取得之內建型別 API（`str`/`bytes`/`list`/`dict`/`set`/`tuple`/`int`/`float`）、以及函式內已出現的常數。
- 名稱替換（模式 1、4、6、15、17）採固定門檻 **Damerau–Levenshtein 距離 ≤ 2**，並輔以固定通用反義對照表（`min/max`、`any/all`、`lower/upper`、`lstrip/rstrip`、`startswith/endswith`、`find/rfind`、`index/rindex`、`keys/values`、`append/extend`、`floor/ceil`、`remove/discard`、`True/False`）。
- 字串字面值與正則表達式不屬於 20 種 SStuB 模式，本 PR 不做任何特殊改寫。

## 3. 20 種模式實作對照

| rank | 模式 ID | 雙向改寫方式 | 限制與未實作部分 |
| --- | --- | --- | --- |
| 1 | `change-identifier-used` | 讀取中的名稱改為作用域內其他名稱（編輯距離 ≤ 2 優先，其次取參數） | 不跨模組猜測外部全域名稱 |
| 2 | `change-binary-operand` | `BinOp` 兩側的名稱改其他名稱、數值常數改其他已出現數值；單一 `Compare` 的右側同樣處理 | 部分實作：不替換複合運算元、不同種類間的運算元或鏈式比較；避免移除未知相依呼叫或擴張候選組合，每個位置最多取兩個替代值 |
| 3 | `same-function-more-args` | 若同模組別處以較多引數呼叫同一函式，補上對應引數 | 模組內無同函式其他呼叫點時無法憑空推斷新引數（部分實作） |
| 4 | `wrong-function-name` | 一般函式名取同模組名稱／內建 API 的近似名；方法名取內建 API 的近似名；兩者都支援固定反義表 | 部分實作：不將模組函式名猜作物件方法，也不掃描第三方套件的動態成員 |
| 5 | `add-function-around-expression` | 移除外層內建包裝（`int`/`str`/`float`/`bool`/`tuple`/`list`/`set`/`sorted`/`abs`/`len`/`round`）；反向在 `return` 運算式外加上包裝 | 反向包裝限於 `return` 運算式以避免候選數爆炸 |
| 6 | `change-attribute-used` | `obj.a` 改為函式內同 `obj` 使用過、距離 ≤ 2 或符合固定反義表的屬性 | 若無合格名稱則不產生 |
| 7 | `change-numeric-literal` | 數值字面值 `±1`、`0↔1`、`×10`/`÷10`、`×100`/`÷100` | 除法僅在結果為有限合法數值時保留 |
| 8 | `more-specific-if` | `if`/`while`/三元條件加 `and <param>` 或 `and <param> is not None` | 不合成跨參數複合條件 |
| 9 | `add-method-call` | 移除鏈尾無參數方法呼叫；反向對函式內曾呼叫字串方法的參數加 `.strip()` 或 `.lower()` | 反向僅對可由 AST 觀察到具字串方法呼叫的參數生效 |
| 10 | `add-elements-to-iterable` | 自 list/tuple/set/dict 字面值刪去一元素；反向插入函式內出現過的同型別常數 | 部分實作：不改寫推導式；空 dict 沒有鍵／值型別證據時不猜新增項，空序列僅取至多兩個既有常數 |
| 11 | `same-function-less-args` | 刪除最後一個位置引數或一個 keyword 引數，或對齊同模組較短呼叫 | 僅對含至少 1 個引數的呼叫生效 |
| 12 | `change-boolean-literal` | `True` ↔ `False` | 完整實作 |
| 13 | `add-attribute-access` | 移除一層屬性存取（`obj.a` → `obj`）；反向為曾存取屬性的 `obj` 加上該屬性 | 反向僅使用函式內已觀測到的屬性名 |
| 14 | `change-binary-operator` | 單一比較（`<`/`<=`/`>`/`>=`/`==`/`!=`/`is`/`is not`/`in`/`not in`）、算術與冪次、布林（`and`/`or`）互換；位元運算子做同類互換 | 部分實作：不處理鏈式比較與矩陣乘法，避免把多個比較或未知物件協定合成一個新契約 |
| 15 | `same-function-wrong-caller` | `a.f()` 改為作用域內距離 ≤ 2 或固定反義表對應名稱的 `b.f()` | 僅限單一識別字接收者，不以其他參數補猜 |
| 16 | `less-specific-if` | 移除 `and`/`or` 條件中的任一子句 | 僅對具 ≥ 2 子句的布林運算生效 |
| 17 | `change-keyword-argument-used` | keyword 引數名稱改為同模組呼叫中使用過且距離 ≤ 2 的其他 keyword 名 | 若模組內無相近 keyword 名則不產生（部分實作） |
| 18 | `change-unary-operator` | 移除既有 `not`／一元負號；反向在 if／while 條件加 `not`、直接 return 名稱前加負號 | 部分實作：反向只選上述直接位置，不任意包住所有子運算式，以限制語法可行但語意雜訊的候選量 |
| 19 | `same-function-swap-args` | 交換呼叫的相鄰位置引數、list/tuple 字面值前兩元素、非交換律二元運算（`-`/`/`/`//`/`%`/`**`／大小比較）兩側 | 不枚舉任意兩位置的所有排列；容器僅首對，避免二次方候選量 |
| 20 | `change-constant-type` | `int↔float`、純數字字串↔數字、`None↔''`/`0`/`[]` | 僅處理常見純量與空容器字面值 |

## 4. 與 v2 流程的接點

`bugPatterns=auto` 且 `specOracle=auto` 有 docstring／需求時啟用；只有型別註記不啟用。先完成案例表與輸入變化，再擷取整批原版結果，沿用原值預測判定，接著在正式測試產生前執行候選差異與規格二選一。未啟用時保留原逐列路徑。後續 coverage 補列與存活突變補列沿用同一個 12 組預算，不重新取得額度。

- 候選依模式 rank、位置排序，取前 60 個；同列相同候選結果合併，保留較低 rank 身分。
- 裁判只看簽名、規格、呼叫／輸入、mock 與兩個結果。三票使用溫度 0.7，觀察結果位置依 A／B／A 交替；引文須實際逐字存在於單一規格來源，無效票為 unspecified。
- 候選至少兩票且觀察結果零票才採候選。原本穩定 spec-matched 遇衝突改 needs-review；既有 spec-mismatch 不覆寫，只附候選證據。觀察結果至少兩票且候選零票可獲規格確認，但不清除呼叫行為等獨立疑點。
- `pattern_findings.json` 保存候選數、可區分數、票數／basis、原判定／新判定、使用及未判組數。建議只保存來源 hash 綁定的 UTF-8 位元組替換範圍與那行 before／after，不保存完整候選模組。`spec_mismatch.md` 列出模式、行號與三票。
- 真正 pattern-fix 列不進正式回歸測試，規格支持的候選結果進 `test_spec_mismatch.py`。原程式不修改；正常列仍須隔離測試、真目標呼叫及相同突變量測。
- PR24 的防護候選在此 PR 不接入；依規格留給 PR25，且突變引擎與分母不變。

## 5. 安全與限制

差異執行器在一個工具程序內依序執行，每個候選／案例重新建立模組命名空間、literal、setup、Mock，復原模組註冊；使用既有 setup 檢查、patch 綁定與 runtime guard。模組名稱與 import 搜尋順序維持與 `case_capture_runner.py` 相同，避免 `__name__` 或同名 helper 的搜尋差異被當成候選效果。來源摘要不符、範圍外 AST 修改、違規／不可表示結果及指定雜訊例外不能成為裁判結果。輸出不採應用 print／stderr。

Python 呼叫使用 2 秒 trace 期限，沒有遺留逾時執行緒。Windows 標準庫 async event loop 的內部資源由 driver 預先準備，應用仍在 guard 內執行。原生 C 呼叫無法由 Python trace 即時搶占；此情況由宿主在 120 秒工具期限／更短的原目標期限終止整個工具程序，保留工具失敗，不能宣稱所有候選已完成。這是單程序限制，不會把 timeout 當應用例外。

名稱候選不證明 runtime 型別；受限可見來源與 60 個候選可能找不到真正修正。新增／刪除是同一模式的雙向探索，不表示每個來源都能產生兩個方向。語法相同的候選去重可能共用較早模式身分。規格二選一仍是模型判斷；回歸／golden 的固定回覆不能冒充實際小模型準確率或跨專案驗收。
