# 保留組真實錯誤（held-out，2026-11-24 建立）

用途：驗證 PR #22（常見遺忘邊界清單等改善）時使用的**未參考資料**。
這 4 個錯誤在設計改善方法時沒有被拿來分析；挑選規則是：PR #14 挖掘工具輸出的 15 個候選中，
尚未使用、且能在不依賴整個框架的情況下獨立執行的全部項目，沒有依「是否符合邊界清單」挑選。

- 乾淨版：`eval/heldout_screening/` 的函式（上游修復後版本，抽出成可獨立執行的模組）。
- bug 版：只還原該次修復。`reconstructed: true` 表示函式本體依現行結構改寫，非逐字原始碼。
- 授權：Bottle 與 python-validators 均為 MIT，見 `eval/eval_screening/LICENSES.md`。

| id | 函式 | 上游 commit | 差異輸入 | 乾淨版 → bug 版 |
|---|---|---|---|---|
| held_01 | getargspec | bottle 2647a36 | 沒有預設值的函式 | None → [] |
| held_02 | _file_iter_range | bottle 245386e | 讀完後檢查檔案是否關閉 | 已關閉 → 未關閉 |
| held_03 | path_filter | bottle 18afaae | 正規表示式比對空字串 | 不比對 → 比對 |
| held_04 | func_args_as_dict | validators ff6e237 | 任何呼叫 | 回傳字典 → AttributeError |

執行：
```bash
python python_scripts/eval_seeded_bugs.py prepare -o C:/r/held --bugs-dir eval/heldout_bugs --screening-dir eval/heldout_screening
python python_scripts/eval_seeded_bugs.py analyze --bugs-dir eval/heldout_bugs --clean-dir C:/r/held/clean ...
```
