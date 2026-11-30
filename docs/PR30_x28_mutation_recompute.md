# 突變分數離線重算（mutation-score-v2）

規則：分子＝killed＋timeout；分母＝killed＋survived＋timeout；error 與 notRun 不計分。平均＝所有函式（沒有分數算 0），分母為 0 的函式排除並列出題數。

舊的 v2_result.json 只有 killed／survived／executed，無法分出逾時與錯誤：**保守值**＝未知全部算存活；**上限**＝未知全部算逾時（被殺）。兩個值都列出。

| 批次 | 方法 | 函式 | 舊平均（失敗算 0） | 新平均・保守值 | 新平均・上限 | 排除（保守／上限） | 舊有分數／新有分數（保守） |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `x28_condef/ast/condef_c/lab1128_2026_11_28_07_52` | v1 | 29 | 45.15% | 45.15% | 45.15% | 0／0 | 18／18 |
| `x28_condef/ours/condef_c/lab1128_2026_11_28_04_46` | v2 | 29 | 35.05% | 52.05% | 53.22% | 0／0 | 13／19 |
| `x28_condef/plain/condef_c` | plain | 29 | 18.72% | 22.06% | 22.06% | 0／0 | 6／7 |
| `x28_hefix/ast/hefix_c/lab1128_2026_11_28_20_18` | v1 | 40 | 62.11% | 75.29% | 75.29% | 7／7 | 31／31 |
| `x28_hefix/ours/hefix_c/lab1128_2026_11_28_17_05` | v2 | 40 | 54.42% | 64.44% | 80.05% | 0／7 | 24／29 |
| `x28_hefix/plain/hefix_c` | plain | 40 | 17.06% | 17.06% | 17.96% | 0／2 | 7／7 |
| `x28_quix/ast/quix_c/lab1128_2026_11_28_13_29` | v1 | 28 | 64.07% | 66.45% | 66.45% | 1／1 | 23／23 |
| `x28_quix/ours/quix_c/lab1128_2026_11_28_11_23` | v2 | 28 | 61.40% | 75.42% | 81.75% | 0／1 | 18／23 |
| `x28_quix/plain/quix_c` | plain | 28 | 13.90% | 20.85% | 21.62% | 0／1 | 4／6 |

## `x28_condef/ast/condef_c/lab1128_2026_11_28_07_52`：分數有變或排除的函式（0／29）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |

## `x28_condef/ours/condef_c/lab1128_2026_11_28_04_46`：分數有變或排除的函式（6／29）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `cd_abc243_d.py` :: `solve` | failed | — | 66.67% | 68.18% | bounded | killed 44, survived 21, executed 66, unknown 1 |
| `cd_abc267_d.py` :: `solve` | failed | — | 90.38% | 90.38% | bounded | killed 94, survived 10, executed 104, unknown 0 |
| `cd_abc274_e.py` :: `solve` | failed | — | 87.04% | 94.44% | bounded | killed 47, survived 3, executed 54, unknown 4 |
| `cd_abc300_e.py` :: `solve` | failed | — | 96.25% | 98.75% | bounded | killed 77, survived 1, executed 80, unknown 2 |
| `cd_abc307_g.py` :: `solve` | failed | — | 85.42% | 85.42% | bounded | killed 82, survived 14, executed 96, unknown 0 |
| `cd_abc321_d.py` :: `solve` | failed | — | 67.24% | 89.66% | bounded | killed 39, survived 6, executed 58, unknown 13 |

## `x28_condef/plain/condef_c`：分數有變或排除的函式（1／29）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `cd_abc321_d.py` :: `solve` | failed | — | 96.83% | 96.83% | exact | killed 47, survived 2, timeout 14, error 0, notRun 25 |

## `x28_hefix/ast/hefix_c/lab1128_2026_11_28_20_18`：分數有變或排除的函式（7／40）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `he_011_string_xor.py` :: `string_xor` | retained-after-failure | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_022_filter_integers.py` :: `filter_integers` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_029_filter_by_prefix.py` :: `filter_by_prefix` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_033_sort_third.py` :: `sort_third` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_086_anti_shuffle.py` :: `anti_shuffle` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_108_count_nums.py` :: `count_nums` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_116_sort_array.py` :: `sort_array` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |

## `x28_hefix/ours/hefix_c/lab1128_2026_11_28_17_05`：分數有變或排除的函式（12／40）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `he_011_string_xor.py` :: `string_xor` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_022_filter_integers.py` :: `filter_integers` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_029_filter_by_prefix.py` :: `filter_by_prefix` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_031_is_prime.py` :: `is_prime` | failed | — | 84.38% | 87.50% | bounded | killed 27, survived 4, executed 32, unknown 1 |
| `he_033_sort_third.py` :: `sort_third` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_046_fib4.py` :: `fib4` | failed | — | 87.80% | 95.12% | bounded | killed 36, survived 2, executed 41, unknown 3 |
| `he_049_modp.py` :: `modp` | failed | — | 66.67% | 100.00% | bounded | killed 8, survived 0, executed 12, unknown 4 |
| `he_059_largest_prime_factor.py` :: `largest_prime_factor` | failed | — | 80.00% | 95.00% | bounded | killed 16, survived 1, executed 20, unknown 3 |
| `he_086_anti_shuffle.py` :: `anti_shuffle` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_099_closest_integer.py` :: `closest_integer` | failed | — | 82.05% | 87.18% | bounded | killed 32, survived 5, executed 39, unknown 2 |
| `he_108_count_nums.py` :: `count_nums` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `he_116_sort_array.py` :: `sort_array` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |

## `x28_hefix/plain/hefix_c`：分數有變或排除的函式（2／40）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `he_022_filter_integers.py` :: `filter_integers` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `he_029_filter_by_prefix.py` :: `filter_by_prefix` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, timeout 0, error 0, notRun 0 |

## `x28_quix/ast/quix_c/lab1128_2026_11_28_13_29`：分數有變或排除的函式（1／28）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `qb_find_in_sorted.py` :: `find_in_sorted` | no-mutation-candidates | — | 排除（分母 0） | 排除（分母 0） | exact | killed 0, survived 0, timeout 0, error 0, notRun 0 |

## `x28_quix/ours/quix_c/lab1128_2026_11_28_11_23`：分數有變或排除的函式（6／28）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `qb_find_first_in_sorted.py` :: `find_first_in_sorted` | failed | — | 70.91% | 94.55% | bounded | killed 39, survived 3, executed 55, unknown 13 |
| `qb_find_in_sorted.py` :: `find_in_sorted` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, executed 0, unknown 0 |
| `qb_flatten.py` :: `flatten` | failed | — | 50.00% | 100.00% | bounded | killed 1, survived 0, executed 2, unknown 1 |
| `qb_gcd.py` :: `gcd` | failed | — | 84.62% | 100.00% | bounded | killed 11, survived 0, executed 13, unknown 2 |
| `qb_hanoi.py` :: `hanoi` | failed | — | 96.77% | 100.00% | bounded | killed 30, survived 0, executed 31, unknown 1 |
| `qb_longest_common_subsequence.py` :: `longest_common_subsequence` | failed | — | 90.00% | 93.33% | bounded | killed 27, survived 2, executed 30, unknown 1 |

## `x28_quix/plain/quix_c`：分數有變或排除的函式（3／28）

| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `qb_find_first_in_sorted.py` :: `find_first_in_sorted` | failed | — | 94.55% | 94.55% | exact | killed 40, survived 3, timeout 12, error 0, notRun 0 |
| `qb_find_in_sorted.py` :: `find_in_sorted` | failed | — | — | 排除（分母 0） | ambiguous-zero-executed | killed 0, survived 0, timeout 0, error 0, notRun 0 |
| `qb_mergesort.py` :: `mergesort` | failed | — | 100.00% | 100.00% | exact | killed 15, survived 0, timeout 2, error 0, notRun 0 |
