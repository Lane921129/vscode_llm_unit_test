# 批次報告

## 總結

- 函式數：40；交出可用測試：24。
- 可能的 bug：23 個函式、共 68 列（規格不符）；待確認：84 項（審查員意見不計入 bug 數）。
- 平均突變分數：45.9%（所有函式平均，失敗算 0；沒有可計分突變體而排除 0 題）；只算有分數的函式：76.6%（24 題）。
- 平均覆蓋率：97.1%（有量到的 37 題）。
- 時間：總時間 125.5 分鐘；模型時間 69.9 分鐘；程式執行時間 54.1 分鐘。
- 模型請求：共 1753 次；平均每個函式 43.8 次。

## 每個函式

| 檔案 | 函式 | 結論 | 測試數 | 覆蓋率 | 突變分數 | 可能的 bug | 請求數 | 耗時 | 連結 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| hefix/bugs/hefix_003_below_zero/he_003_below_zero.py | below_zero | 可能有 bug | 8 | 100% | 85.7% | 1 | 31 | 約 2.3 分鐘 | [報告](he_003_below_zer/below_zero/final_report.md) |
| hefix/bugs/hefix_007_filter_by_substring/he_007_filter_by_substring.py | filter_by_substring | 可能有 bug | 23 | 100% | 100% | 1 | 42 | 約 2.4 分鐘 | [報告](he_007_filter_by/filter_by_substring/final_report.md) |
| hefix/bugs/hefix_011_string_xor/he_011_string_xor.py | string_xor | 失敗（另有可能的 bug） | 22 | 100% | — | 2 | 31 | 約 1.5 分鐘 | [報告](he_011_string_xo/string_xor/final_report.md) |
| hefix/bugs/hefix_014_all_prefixes/he_014_all_prefixes.py | all_prefixes | 可能有 bug | 16 | 100% | 100% | 9 | 78 | 約 3.8 分鐘 | [報告](he_014_all_prefi/all_prefixes/final_report.md) |
| hefix/bugs/hefix_022_filter_integers/he_022_filter_integers.py | filter_integers | 失敗（另有可能的 bug） | 10 | 100% | — | 2 | 18 | 約 1.1 分鐘 | [報告](he_022_filter_in/filter_integers/final_report.md) |
| hefix/bugs/hefix_024_largest_divisor/he_024_largest_divisor.py | largest_divisor | 可能有 bug | 6 | 66.7% | 61.5% | 1 | 27 | 約 1.8 分鐘 | [報告](he_024_largest_d/largest_divisor/final_report.md) |
| hefix/bugs/hefix_029_filter_by_prefix/he_029_filter_by_prefix.py | filter_by_prefix | 失敗（另有可能的 bug） | 23 | 100% | — | 2 | 43 | 約 2.4 分鐘 | [報告](he_029_filter_by/filter_by_prefix/final_report.md) |
| hefix/bugs/hefix_031_is_prime/he_031_is_prime.py | is_prime | 失敗（另有可能的 bug） | 10 | 100% | — | 5 | 28 | 約 1.3 分鐘 | [報告](he_031_is_prime/is_prime/final_report.md) |
| hefix/bugs/hefix_033_sort_third/he_033_sort_third.py | sort_third | 失敗 | 16 | 100% | — | 0 | 31 | 約 11.5 秒 | [報告](he_033_sort_thir/sort_third/final_report.md) |
| hefix/bugs/hefix_036_fizz_buzz/he_036_fizz_buzz.py | fizz_buzz | 可能有 bug | 17 | 100% | 36.4% | 2 | 40 | 約 3.5 分鐘 | [報告](he_036_fizz_buzz/fizz_buzz/final_report.md) |
| hefix/bugs/hefix_039_prime_fib/he_039_prime_fib.py | prime_fib | 失敗 | 0 | — | — | 0 | 2 | 約 11.5 秒 | [報告](he_039_prime_fib/prime_fib/final_report.md) |
| hefix/bugs/hefix_042_incr_list/he_042_incr_list.py | incr_list | 可能有 bug | 9 | 100% | 16.7% | 4 | 45 | 約 2.0 分鐘 | [報告](he_042_incr_list/incr_list/final_report.md) |
| hefix/bugs/hefix_046_fib4/he_046_fib4.py | fib4 | 失敗（另有可能的 bug） | 9 | 100% | — | 2 | 58 | 約 3.1 分鐘 | [報告](he_046_fib4/fib4/final_report.md) |
| hefix/bugs/hefix_048_is_palindrome/he_048_is_palindrome.py | is_palindrome | 可能有 bug | 15 | 75% | 52.9% | 7 | 59 | 約 2.5 分鐘 | [報告](he_048_is_palind/is_palindrome/final_report.md) |
| hefix/bugs/hefix_049_modp/he_049_modp.py | modp | 可能有 bug | 19 | 100% | 83.3% | 7 | 68 | 約 3.6 分鐘 | [報告](he_049_modp/modp/final_report.md) |
| hefix/bugs/hefix_057_monotonic/he_057_monotonic.py | monotonic | 可能有 bug | 8 | 100% | 84.2% | 9 | 51 | 約 2.3 分鐘 | [報告](he_057_monotonic/monotonic/final_report.md) |
| hefix/bugs/hefix_058_common/he_058_common.py | common | 失敗（另有可能的 bug） | 23 | 100% | — | 2 | 34 | 約 1.9 分鐘 | [報告](he_058_common/common/final_report.md) |
| hefix/bugs/hefix_059_largest_prime_factor/he_059_largest_prime_factor.py | largest_prime_factor | 失敗 | 0 | — | — | 0 | 2 | 約 12.7 秒 | [報告](he_059_largest_p/largest_prime_factor/final_report.md) |
| hefix/bugs/hefix_068_pluck/he_068_pluck.py | pluck | 可能有 bug | 6 | 100% | 71.4% | 2 | 50 | 約 2.3 分鐘 | [報告](he_068_pluck/pluck/final_report.md) |
| hefix/bugs/hefix_080_is_happy/he_080_is_happy.py | is_happy | 可能有 bug | 24 | 100% | 70.5% | 3 | 56 | 約 4.5 分鐘 | [報告](he_080_is_happy/is_happy/final_report.md) |
| hefix/bugs/hefix_085_add/he_085_add.py | add | 可能有 bug | 7 | 100% | 90.9% | 2 | 41 | 約 2.5 分鐘 | [報告](he_085_add/add/final_report.md) |
| hefix/bugs/hefix_086_anti_shuffle/he_086_anti_shuffle.py | anti_shuffle | 失敗 | 24 | 100% | — | 0 | 33 | 約 12.2 秒 | [報告](he_086_anti_shuf/anti_shuffle/final_report.md) |
| hefix/bugs/hefix_091_is_bored/he_091_is_bored.py | is_bored | 可能有 bug | 23 | 100% | 100% | 1 | 41 | 約 2.7 分鐘 | [報告](he_091_is_bored/is_bored/final_report.md) |
| hefix/bugs/hefix_092_any_int/he_092_any_int.py | any_int | 可能有 bug | 25 | 100% | 82.4% | 1 | 54 | 約 3.7 分鐘 | [報告](he_092_any_int/any_int/final_report.md) |
| hefix/bugs/hefix_096_count_up_to/he_096_count_up_to.py | count_up_to | 可能有 bug | 9 | 80% | 42.1% | 1 | 54 | 約 2.7 分鐘 | [報告](he_096_count_up_/count_up_to/final_report.md) |
| hefix/bugs/hefix_099_closest_integer/he_099_closest_integer.py | closest_integer | 失敗 | 26 | 92.3% | — | 0 | 41 | 約 10.3 秒 | [報告](he_099_closest_i/closest_integer/final_report.md) |
| hefix/bugs/hefix_100_make_a_pile/he_100_make_a_pile.py | make_a_pile | 失敗 | 14 | 100% | — | 0 | 33 | 約 10.2 秒 | [報告](he_100_make_a_pi/make_a_pile/final_report.md) |
| hefix/bugs/hefix_105_by_length/he_105_by_length.py | by_length | 失敗（另有可能的 bug） | 9 | 100% | — | 1 | 55 | 約 3.3 分鐘 | [報告](he_105_by_length/by_length/final_report.md) |
| hefix/bugs/hefix_107_even_odd_palindrome/he_107_even_odd_palindrome.py | even_odd_palindrome | 交出測試 | 15 | 100% | 91.2% | 0 | 75 | 約 6.1 分鐘 | [報告](he_107_even_odd_/even_odd_palindrome/final_report.md) |
| hefix/bugs/hefix_108_count_nums/he_108_count_nums.py | count_nums | 失敗 | 9 | 100% | — | 0 | 20 | 約 13.2 秒 | [報告](he_108_count_num/count_nums/final_report.md) |
| hefix/bugs/hefix_116_sort_array/he_116_sort_array.py | sort_array | 失敗 | 7 | 100% | — | 0 | 18 | 約 15.3 秒 | [報告](he_116_sort_arra/sort_array/final_report.md) |
| hefix/bugs/hefix_118_get_closest_vowel/he_118_get_closest_vowel.py | get_closest_vowel | 交出測試 | 25 | 100% | 97% | 0 | 81 | 約 4.7 分鐘 | [報告](he_118_get_close/get_closest_vowel/final_report.md) |
| hefix/bugs/hefix_124_valid_date/he_124_valid_date.py | valid_date | 可能有 bug | 24 | 80% | 45.9% | 1 | 39 | 約 3.5 分鐘 | [報告](he_124_valid_dat/valid_date/final_report.md) |
| hefix/bugs/hefix_127_intersection/he_127_intersection.py | intersection | 交出測試 | 24 | 100% | 100% | 0 | 64 | 約 3.7 分鐘 | [報告](he_127_intersect/intersection/final_report.md) |
| hefix/bugs/hefix_129_minpath/he_129_minpath.py | minPath | 交出測試 | 25 | 100% | 40.3% | 0 | 82 | 約 6.5 分鐘 | [報告](he_129_minpath/minPath/final_report.md) |
| hefix/bugs/hefix_136_largest_smallest_integers/he_136_largest_smallest_integers.py | largest_smallest_integers | 交出測試 | 8 | 100% | 100% | 0 | 42 | 約 11.3 秒 | [報告](he_136_largest_s/largest_smallest_int/final_report.md) |
| hefix/bugs/hefix_141_file_name_check/he_141_file_name_check.py | file_name_check | 交出測試 | 24 | 100% | 96.8% | 0 | 68 | 約 3.0 分鐘 | [報告](he_141_file_name/file_name_check/final_report.md) |
| hefix/bugs/hefix_156_int_to_mini_roman/he_156_int_to_mini_roman.py | int_to_mini_roman | 失敗 | 0 | — | — | 0 | 2 | 約 11.9 秒 | [報告](he_156_int_to_mi/int_to_mini_roman/final_report.md) |
| hefix/bugs/hefix_157_right_angle_triangle/he_157_right_angle_triangle.py | right_angle_triangle | 交出測試 | 26 | 100% | 100% | 0 | 44 | 約 2.4 分鐘 | [報告](he_157_right_ang/right_angle_triangle/final_report.md) |
| hefix/bugs/hefix_161_solve/he_161_solve.py | solve | 交出測試 | 24 | 100% | 88.2% | 0 | 72 | 約 3.3 分鐘 | [報告](he_161_solve/solve/final_report.md) |

## 可能的 bug

### `he_003_below_zero.py` :: `below_zero` C8

- 輸入：`below_zero([1, 2, -4, 5])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：below_zero([1, 2, -4, 5]) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_007_filter_by_substring.py` :: `filter_by_substring` C4

- 輸入：`filter_by_substring(['abc', 'def'], '')`
- 規格要求：`['abc', 'def']`；實際結果：`[]`
- 規格原文：「Filter an input list of strings only for ones that contain given substring」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_011_string_xor.py` :: `string_xor` C1

- 輸入：`string_xor('0101', '1010')`
- 規格要求：`'1111'`；實際結果：`'0000'`
- 規格原文：「Perform binary XOR on these inputs and return result also as a string.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 16 行：`return ''.join(xor(x, y) for x, y in zip(a, b))` → `return ''.join(xor((y), y) for x, y in zip(a, b))`

### `he_011_string_xor.py` :: `string_xor` C9

- 輸入：`string_xor('010', '110')`
- 規格要求：`'100'`；實際結果：`'011'`
- 規格原文：「docstring 範例：string_xor('010', '110') → '100'」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_014_all_prefixes.py` :: `all_prefixes` C1

- 輸入：`all_prefixes('hello')`
- 規格要求：`['h', 'he', 'hel', 'hell', 'hello']`；實際結果：`['h', 'he', 'hel', 'hell']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 11 行：`for i in range(len(string)-1):` → `for i in range(len(string)-(0)):`

### `he_014_all_prefixes.py` :: `all_prefixes` C2

- 輸入：`all_prefixes('a')`
- 規格要求：`['a']`；實際結果：`[]`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C4

- 輸入：`all_prefixes('!@#$')`
- 規格要求：`['!', '!@', '!@#', '!@#$']`；實際結果：`['!', '!@', '!@#']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C7

- 輸入：`all_prefixes('こんにちは')`
- 規格要求：`['こ', 'こん', 'こんに', 'こんにち', 'こんにちは']`；實際結果：`['こ', 'こん', 'こんに', 'こんにち']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C8

- 輸入：`all_prefixes('   ')`
- 規格要求：`[' ', '  ', '   ']`；實際結果：`[' ', '  ']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C9

- 輸入：`all_prefixes('abc')`
- 規格要求：`['a', 'ab', 'abc']`；實際結果：`['a', 'ab']`
- 規格原文：「docstring 範例：all_prefixes('abc') → ['a', 'ab', 'abc']」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_014_all_prefixes.py` :: `all_prefixes` C22

- 輸入：`all_prefixes('  ')`
- 規格要求：`[' ', '  ']`；實際結果：`[' ']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C23

- 輸入：`all_prefixes(' !@#$ ')`
- 規格要求：`[' ', ' !', ' !@', ' !@#', ' !@#$', ' !@#$ ']`；實際結果：`[' ', ' !', ' !@', ' !@#', ' !@#$']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_014_all_prefixes.py` :: `all_prefixes` C25

- 輸入：`all_prefixes(' abc ')`
- 規格要求：`[' ', ' a', ' ab', ' abc', ' abc ']`；實際結果：`[' ', ' a', ' ab', ' abc']`
- 規格原文：「Return list of all prefixes from shortest to longest of the input string」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_022_filter_integers.py` :: `filter_integers` C9

- 輸入：`filter_integers(['a', 3.14, 5])`
- 規格要求：`[5]`；實際結果：`['a', 3.14, 5]`
- 規格原文：「docstring 範例：filter_integers(['a', 3.14, 5]) → [5]」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_022_filter_integers.py` :: `filter_integers` C10

- 輸入：`filter_integers([1, 2, 3, 'abc', {}, []])`
- 規格要求：`[1, 2, 3]`；實際結果：`[1, 2, 3, 'abc', {}, []]`
- 規格原文：「docstring 範例：filter_integers([1, 2, 3, 'abc', {}, []]) → [1, 2, 3]」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_024_largest_divisor.py` :: `largest_divisor` C2

- 輸入：`largest_divisor(2)`
- 規格要求：`1`；實際結果：`None`
- 規格原文：「For a given number n, find the largest number that divides n evenly, smaller than n」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_029_filter_by_prefix.py` :: `filter_by_prefix` C1

- 輸入：`filter_by_prefix(['abc','bcd','array'], 'a')`
- 規格要求：`['abc', 'array']`；實際結果：`[]`
- 規格原文：「>>> filter_by_prefix(['abc', 'bcd', 'cde', 'array'], 'a') ['abc', 'array']」
- 規格原文：「Filter an input list of strings only for ones that start with a given prefix.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 11 行：`return [x for x in strings if x.endswith(prefix)]` → `return [x for x in strings if (x.startswith(prefix))]`

### `he_029_filter_by_prefix.py` :: `filter_by_prefix` C10

- 輸入：`filter_by_prefix(['abc', 'bcd', 'cde', 'array'], 'a')`
- 規格要求：`['abc', 'array']`；實際結果：`[]`
- 規格原文：「docstring 範例：filter_by_prefix(['abc', 'bcd', 'cde', 'array'], 'a') → ['abc', 'array']」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_031_is_prime.py` :: `is_prime` C3

- 輸入：`is_prime(1)`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「Return true if a given number is prime, and false otherwise.」
- 規格原文：「>>> is_prime(1) False」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 20 行：`if n < 1:` → `if n < (2):`

### `he_031_is_prime.py` :: `is_prime` C9

- 輸入：`is_prime(3)`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return true if a given number is prime」
- 規格原文：「Return true if a given number is prime, and false otherwise.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 22 行：`for k in range(1, n - 1):` → `for k in range(1, n - (2)):`

### `he_031_is_prime.py` :: `is_prime` C11

- 輸入：`is_prime(101)`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：is_prime(101) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_031_is_prime.py` :: `is_prime` C12

- 輸入：`is_prime(11)`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：is_prime(11) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_031_is_prime.py` :: `is_prime` C13

- 輸入：`is_prime(61)`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：is_prime(61) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_036_fizz_buzz.py` :: `fizz_buzz` C10

- 輸入：`fizz_buzz(78)`
- 規格要求：`2`；實際結果：`0`
- 規格原文：「docstring 範例：fizz_buzz(78) → 2」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_036_fizz_buzz.py` :: `fizz_buzz` C11

- 輸入：`fizz_buzz(79)`
- 規格要求：`3`；實際結果：`0`
- 規格原文：「docstring 範例：fizz_buzz(79) → 3」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_042_incr_list.py` :: `incr_list` C1

- 輸入：`incr_list([1, 2, 3])`
- 規格要求：`[2, 3, 4]`；實際結果：`[3, 4, 5]`
- 規格原文：「Return list with elements incremented by 1.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 10 行：`return [(e + 2) for e in l]` → `return [(e + (1)) for e in l]`

### `he_042_incr_list.py` :: `incr_list` C3

- 輸入：`incr_list([-5, -1, 0])`
- 規格要求：`[-4, 0, 1]`；實際結果：`[-3, 1, 2]`
- 規格原文：「Return list with elements incremented by 1.」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_042_incr_list.py` :: `incr_list` C5

- 輸入：`incr_list([42])`
- 規格要求：`[43]`；實際結果：`[44]`
- 規格原文：「Return list with elements incremented by 1.」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_042_incr_list.py` :: `incr_list` C9

- 輸入：`incr_list([5, 3, 5, 2, 3, 3, 9, 0, 123])`
- 規格要求：`[6, 4, 6, 3, 4, 4, 10, 1, 124]`；實際結果：`[7, 5, 7, 4, 5, 5, 11, 2, 125]`
- 規格原文：「docstring 範例：incr_list([5, 3, 5, 2, 3, 3, 9, 0, 123]) → [6, 4, 6, 3, 4, 4, 10, 1, 124]」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_046_fib4.py` :: `fib4` C9

- 輸入：`fib4(5)`
- 規格要求：`4`；實際結果：`2`
- 規格原文：「docstring 範例：fib4(5) → 4」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_046_fib4.py` :: `fib4` C10

- 輸入：`fib4(6)`
- 規格要求：`8`；實際結果：`4`
- 規格原文：「docstring 範例：fib4(6) → 8」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_048_is_palindrome.py` :: `is_palindrome` C2

- 輸入：`is_palindrome('a')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「Checks if given string is a palindrome」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 16 行：`if text[i] != text[len(text) - i]:` → `if text[i] != text[(i - len(text))]:`

### `he_048_is_palindrome.py` :: `is_palindrome` C3

- 輸入：`is_palindrome('aa')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「Checks if given string is a palindrome」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_048_is_palindrome.py` :: `is_palindrome` C4

- 輸入：`is_palindrome('aba')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「>>> is_palindrome('aba') True」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_048_is_palindrome.py` :: `is_palindrome` C6

- 輸入：`is_palindrome('aaaaa')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「docstring 範例：is_palindrome('aaaaa') → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_048_is_palindrome.py` :: `is_palindrome` C18

- 輸入：`is_palindrome('  ')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「Checks if given string is a palindrome」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_048_is_palindrome.py` :: `is_palindrome` C19

- 輸入：`is_palindrome(' a ')`
- 規格要求：`True`；實際結果：`拋出 IndexError`
- 規格原文：「Checks if given string is a palindrome」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_048_is_palindrome.py` :: `is_palindrome` C22

- 輸入：`is_palindrome(' zbcd ')`
- 規格要求：`False`；實際結果：`拋出 IndexError`
- 規格原文：「Checks if given string is a palindrome」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_049_modp.py` :: `modp` C1

- 輸入：`modp(3, 5)`
- 規格要求：`3`；實際結果：`0`
- 規格原文：「Return 2^n modulo p」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 19 行：`return ret` → `return (n)`

### `he_049_modp.py` :: `modp` C2

- 輸入：`modp(1101, 101)`
- 規格要求：`2`；實際結果：`0`
- 規格原文：「>>> modp(1101, 101) 2」
- 規格原文：「Return 2^n modulo p」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_049_modp.py` :: `modp` C3

- 輸入：`modp(0, 101)`
- 規格要求：`1`；實際結果：`0`
- 規格原文：「>>> modp(0, 101) 1」
- 規格原文：「Return 2^n modulo p」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_049_modp.py` :: `modp` C6

- 輸入：`modp(-5, 7)`
- 規格要求：`拋出 ValueError`；實際結果：`0`
- 規格原文：「Return 2^n modulo p (be aware of numerics).」
- 規格原文：「Return 2^n modulo p」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_049_modp.py` :: `modp` C7

- 輸入：`modp(3, 5)`
- 規格要求：`3`；實際結果：`0`
- 規格原文：「Return 2^n modulo p」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_049_modp.py` :: `modp` C9

- 輸入：`modp(3, 11)`
- 規格要求：`8`；實際結果：`0`
- 規格原文：「docstring 範例：modp(3, 11) → 8」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_049_modp.py` :: `modp` C10

- 輸入：`modp(100, 101)`
- 規格要求：`1`；實際結果：`0`
- 規格原文：「docstring 範例：modp(100, 101) → 1」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_057_monotonic.py` :: `monotonic` C2

- 輸入：`monotonic([42])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_057_monotonic.py` :: `monotonic` C3

- 輸入：`monotonic([1, 2])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 12 行：`if l == sorted(l) or l == sorted(l, reverse=True):` → `if l == (sorted(l, reverse=True)) or l == sorted(l, reverse=True):`

### `he_057_monotonic.py` :: `monotonic` C4

- 輸入：`monotonic([2, 1])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 12 行：`if l == sorted(l) or l == sorted(l, reverse=True):` → `if l == sorted(l) or l == (sorted(l)):`

### `he_057_monotonic.py` :: `monotonic` C5

- 輸入：`monotonic([1, 3, 5, 7])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_057_monotonic.py` :: `monotonic` C6

- 輸入：`monotonic([10, 8, 6, 4])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_057_monotonic.py` :: `monotonic` C7

- 輸入：`monotonic([1, 4, 2, 5])`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「Return True is list elements are monotonically increasing or decreasing.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 14 行：`return True` → `return (False)`

### `he_057_monotonic.py` :: `monotonic` C9

- 輸入：`monotonic([1, 2, 4, 20])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：monotonic([1, 2, 4, 20]) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_057_monotonic.py` :: `monotonic` C10

- 輸入：`monotonic([1, 20, 4, 10])`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「docstring 範例：monotonic([1, 20, 4, 10]) → False」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_057_monotonic.py` :: `monotonic` C11

- 輸入：`monotonic([4, 1, 0, -10])`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「docstring 範例：monotonic([4, 1, 0, -10]) → True」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_058_common.py` :: `common` C9

- 輸入：`common([1, 4, 3, 34, 653, 2, 5], [5, 7, 1, 5, 9, 653, 121])`
- 規格要求：`[1, 5, 653]`；實際結果：`[1, 2, 3, 4, 5, 34, 653]`
- 規格原文：「docstring 範例：common([1, 4, 3, 34, 653, 2, 5], [5, 7, 1, 5, 9, 653, 121]) → [1, 5, 653]」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_058_common.py` :: `common` C10

- 輸入：`common([5, 3, 2, 8], [3, 2])`
- 規格要求：`[2, 3]`；實際結果：`[2, 3, 5, 8]`
- 規格原文：「docstring 範例：common([5, 3, 2, 8], [3, 2]) → [2, 3]」
- 投票：docstring 範例直接給出預期值（不需投票）

### `he_068_pluck.py` :: `pluck` C3

- 輸入：`pluck([4,1,3])`
- 規格要求：`[]`；實際結果：`[0, 4]`
- 規格原文：「If there are no even values or the given array is empty, return [].」
- 投票：二選一投票 3 票中 2 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 37 行：`evens = list(filter(lambda x: x%2 == 0, arr))` → `evens = list(filter(lambda x: x%(20) == 0, arr))`

### `he_068_pluck.py` :: `pluck` C5

- 輸入：`pluck([5,0,3,0,4,2])`
- 規格要求：`[0, 1]`；實際結果：`[1, 0]`
- 規格原文：「If multiple nodes with the same smallest even value are found return the node that has smallest index.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 39 行：`return [arr.index(min(evens)), min(evens)]` → `return (sorted([arr.index(min(evens)), min(evens)]))`

### `he_080_is_happy.py` :: `is_happy` C3

- 輸入：`is_happy('aba')`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「A string is happy if its length is at least 3 and every 3 consecutive letters are distinct」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 19 行：`if s[i] == s[i+1] and s[i+1] == s[i+2] and s[i] == s[i+2]:` → `if (s[i] == s[i + 1] or s[i + 1] == s[i + 2] or s[i] == s[i + 2]):`

### `he_080_is_happy.py` :: `is_happy` C5

- 輸入：`is_happy('aabbc')`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「A string is happy if its length is at least 3 and every 3 consecutive letters are distinct」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_080_is_happy.py` :: `is_happy` C24

- 輸入：`is_happy('AABBC')`
- 規格要求：`False`；實際結果：`True`
- 規格原文：「every 3 consecutive letters are distinct」
- 規格原文：「A string is happy if its length is at least 3 and every 3 consecutive letters are distinct」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_085_add.py` :: `add` C1

- 輸入：`add([4, 2, 6, 8, 10])`
- 規格要求：`10`；實際結果：`26`
- 規格原文：「add the even elements that are at odd indices.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 9 行：`return sum([lst[i] for i in range(1, len(lst), 1) if lst[i]%2 == 0])` → `return sum([lst[i] for i in range(1, len(lst), (2)) if lst[i]%2 == 0])`

### `he_085_add.py` :: `add` C5

- 輸入：`add([])`
- 規格要求：`拋出 ValueError`；實際結果：`0`
- 規格原文：「Given a non-empty list of integers lst.」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_091_is_bored.py` :: `is_bored` C2

- 輸入：`is_bored('The sky is blue. The sun is shining. I love this weather')`
- 規格要求：`1`；實際結果：`0`
- 規格原文：「A boredom is a sentence that starts with the word "I".」
- 規格原文：「A boredom is a sentence that starts with the word "I"」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_092_any_int.py` :: `any_int` C11

- 輸入：`any_int(5, None, 7)`
- 規格要求：`拋出 ValueError`；實際結果：`False`
- 規格原文：「Create a function that takes 3 numbers.」
- 投票：二選一投票 3 票中 2 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 20 行：加入 `if y is None: raise ValueError`

### `he_096_count_up_to.py` :: `count_up_to` C5

- 輸入：`count_up_to(-5)`
- 規格要求：`拋出 ValueError`；實際結果：`[]`
- 規格原文：「takes an non-negative integer」
- 投票：二選一投票 3 票中 2 票支持規格

### `he_105_by_length.py` :: `by_length` C9

- 輸入：`by_length([1.5,2,3])`
- 規格要求：`["Three", "Two"]`；實際結果：`['Two', 'Three']`
- 規格原文：「If the array has any strange number ignore it:」
- 投票：二選一投票 3 票中 3 票支持規格

### `he_124_valid_date.py` :: `valid_date` C3

- 輸入：`valid_date('02-29-2020')`
- 規格要求：`True`；實際結果：`False`
- 規格原文：「And, the number of days is not less than 1 or higher than 29 for the month 2.」
- 投票：二選一投票 3 票中 3 票支持規格
- 建議修正（候選，僅供參考；這個改法會產生規格要求的結果，但不一定是真正的修正）：第 25 行：`day, month, year = int(day), int(month), int(year)` → `day, month, year = ((int(month), int(day), int(year)))`

## 待確認

- `below_zero` C3（審查員意見）：Function incorrectly returns True when balance equals zero; should only return True when balance falls below zero.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `below_zero` C4（審查員意見）：Function incorrectly returns True when balance equals zero; should only return True when balance falls below zero.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `below_zero` C5（審查員意見）：Function incorrectly returns True when balance equals zero; should only return True when balance falls below zero.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `filter_by_substring` C11（needs-review）：`filter_by_substring(['abc', 'bacd', 'cde', 'array'], 'a\n')`：規格依據無法核對，先採用實際結果
- `filter_by_substring` C13（needs-review）：`filter_by_substring(['xyz', 'def'], 'a\n')`：規格依據無法核對，先採用實際結果
- `filter_by_substring` C14（needs-review）：`filter_by_substring(['abc', 'def'], '\n')`：規格依據無法核對，先採用實際結果
- `filter_by_substring` C17（needs-review）：`filter_by_substring(['abc', 123, 'a'], 'a\n')`：規格依據無法核對，先採用實際結果
- `filter_by_substring` C5（審查員意見）：Function incorrectly checks membership; should use 'substring in x' and handle non-string elements.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `string_xor` C11（needs-review）：`string_xor('0101', '1010\n')`：規格依據無法核對，先採用實際結果
- `string_xor` C2（審查員意見）：Function truncates strings with zip; test expects padding behavior but implementation does not support it.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `all_prefixes` C12（needs-review）：`all_prefixes('\n')`：規格依據無法核對，先採用實際結果
- `all_prefixes` C3（審查員意見）：The implementation skips the last character of the string; an empty string test will fail to return any prefixes.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `filter_integers` C7（審查員意見）：Function returns original list instead of filtered list, test should verify correct filtering.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `largest_divisor` C1（審查員意見）：Function logic incorrect; will never return a divisor.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `filter_by_prefix` C11（needs-review）：`filter_by_prefix(['abc', 'bcd', 'array'], 'a\n')`：規格依據無法核對，先採用實際結果
- `filter_by_prefix` C20（needs-review）：`filter_by_prefix(['abc', 'bcd'], 'a\n')`：規格依據無法核對，先採用實際結果
- `filter_by_prefix` C22（needs-review）：`filter_by_prefix(['abc', 'bcd', 'cde', 'array'], 'a\n')`：規格依據無法核對，先採用實際結果
- `is_prime` C3（審查員意見）：n=1 is not less than 1; the n<1 check does not trigger, so this boundary case is incorrect.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `sort_third` C1（審查員意見）：Description says length multiple of three but provided list has length 7, which is not a multiple of three.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `fizz_buzz` C6（審查員意見）：The function only counts numbers divisible by both 11 and 13, but the specification says divisible by 11 or 13. This row tests the common multiple case, which is not aligned with the intended behavior.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `fizz_buzz` C7（審查員意見）：Negative input should raise an error or be handled explicitly, but the current implementation silently returns 0. This row should be reviewed for correct error handling.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `fizz_buzz` C8（審查員意見）：Passing a non-integer type to range() will raise a TypeError. The test should verify that the function handles or rejects such input appropriately.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `prime_fib` C8（審查員意見）：Mocking the math module import failure is not applicable; the function imports math internally, so this dependency failure scenario is invalid.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `incr_list` C8（審查員意見）：Mocks are specified but the function does not depend on any external components; the dependency-failure scenario is not applicable.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `fib4` C6（審查員意見）：Negative index will access list from end, not raise error; test should expect error handling.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `is_palindrome` C8（needs-review）：`is_palindrome('a\n')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C9（needs-review）：`is_palindrome('aa\n')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C10（needs-review）：`is_palindrome('aba\n')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C11（needs-review）：`is_palindrome('zbcd\n')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C12（needs-review）：`is_palindrome('aaaaa\n')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C13（needs-review）：`is_palindrome('A')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C14（needs-review）：`is_palindrome('AA')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C15（needs-review）：`is_palindrome('ABA')`：規格依據無法核對，先採用實際結果
- `is_palindrome` C17（needs-review）：`is_palindrome('AAAAA')`：規格依據無法核對，先採用實際結果
- `modp` C8（降級）：`modp(3, 5)`：這列模擬依賴失敗，但規格沒有提到被模擬拋出的例外，不能斷定是 bug，改為待確認
- `modp` C23（needs-review）：`modp(0, 5)`：規格依據無法核對，先採用實際結果
- `monotonic` C1（審查員意見）：Function returns False for sorted lists, but test expects True; logic is inverted.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `monotonic` C2（審查員意見）：Same issue as C1; single element list is sorted but function returns False.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `monotonic` C3（審查員意見）：Same issue as C1; ascending list should return True but function returns False.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `common` C19（needs-review）：`common(None, [None, 2])`：規格依據無法核對，先採用實際結果
- `common` C20（needs-review）：`common([[1], [1]], None)`：規格依據無法核對，先採用實際結果
- `common` C1（審查員意見）：Function returns all elements of first list, not intersection; test expects empty list.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `common` C2（審查員意見）：Function returns all elements of first list; test expects empty list.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `common` C3（審查員意見）：Function returns all elements of first list; test expects intersection with duplicates removed.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `largest_prime_factor` C4（審查員意見）：n=2 is the lower bound but violates the assumption that n is not prime; this test case may be misleading.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `pluck` C6（審查員意見）：Array length 10000 exceeds the specified maximum of 10000 nodes; test should use length 9999 or less to stay within bounds.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `is_happy` C5（審查員意見）：The input 'aabbc' does not contain any triple repeat; it should be a case with a triple repeat in the middle, e.g., 'aaabc'.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `is_bored` C17（needs-review）：`is_bored(' I am here/')`：規格依據無法核對，先採用實際結果
- `is_bored` C19（needs-review）：`is_bored('tHE SKY IS BLUE. tHE SUN IS SHINING. i LOVE THIS WEATHER')`：規格依據無法核對，先採用實際結果
- `is_bored` C20（needs-review）：`is_bored('i AM HERE.')`：規格依據無法核對，先採用實際結果
- `is_bored` C4（審查員意見）：Function checks for a leading space before 'I'; sentence starting with 'I' without space will not be counted, which may be unintended.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `is_bored` C6（審查員意見）：Non-string input (int) will cause re.split to raise a TypeError; test should expect error handling.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `is_bored` C7（審查員意見）：Non-string input (None) will also raise a TypeError; test should expect error handling.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `count_up_to` C5（審查員意見）：Negative input handling is unclear; function currently returns empty list instead of raising an error, which may be unintended.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `closest_integer` C5（審查員意見）：Empty string should raise an error, but the function returns 0.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `closest_integer` C6（審查員意見）：Non-numeric string should raise an error, but the function will raise ValueError.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `closest_integer` C7（審查員意見）：String with multiple decimal points should raise an error, but the function will raise ValueError.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `make_a_pile` C5（審查員意見）：Zero input is non-positive; function should raise an error per specification.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `by_length` C8（審查員意見）：The function does not depend on an external dictionary; mocking a KeyError is irrelevant.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `even_odd_palindrome` C1（審查員意見）：The test uses n=1 but the function loops from 1 to n-1, so it will return (0,0) instead of the expected (0,1). This contradicts the inclusive range requirement.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `even_odd_palindrome` C5（審查員意見）：The description says "non-palindrome odd numbers only", but for n=8 there are odd palindromes (1,3,5,7). The scenario does not match the intended test.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `count_nums` C3（審查員意見）：Scenario claims zero digit sum but -10 actually has digit sum 1; test condition is incorrect.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `sort_array` C6（審查員意見）：list.count is not a method; the implementation uses arr.count('1') which is incorrect for integers.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `get_closest_vowel` C21（needs-review）：`get_closest_vowel('AABA')`：規格依據無法核對，先採用實際結果
- `get_closest_vowel` C1（審查員意見）：Function returns a space instead of an empty string for words shorter than 3, contradicting the specification.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `get_closest_vowel` C6（審查員意見）：Function returns a space instead of an empty string when no vowel between consonants is found, contradicting the specification.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `get_closest_vowel` C8（審查員意見）：Function returns a space instead of an empty string for words containing only vowels, contradicting the specification.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `valid_date` C10（needs-review）：`valid_date('12-31-2021\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C11（needs-review）：`valid_date('04-30-2021\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C12（needs-review）：`valid_date('02-29-2020\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C13（needs-review）：`valid_date('01-01-2021\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C14（needs-review）：`valid_date('12-01-2021\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C18（needs-review）：`valid_date('01-01-0001\n')`：規格依據無法核對，先採用實際結果
- `valid_date` C19（needs-review）：`valid_date('12:31-2021')`：規格依據無法核對，先採用實際結果
- `valid_date` C20（needs-review）：`valid_date('04:30-2021')`：規格依據無法核對，先採用實際結果
- `valid_date` C21（needs-review）：`valid_date('02:29-2020')`：規格依據無法核對，先採用實際結果
- `valid_date` C1（審查員意見）：The test assumes the date string is parsed as day-month-year, but the function expects month-day-year. This mismatch will cause the test to fail.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `valid_date` C3（審查員意見）：The function does not check for leap years; February 29 on a leap year will incorrectly return True.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `intersection` C1（審查員意見）：The function incorrectly returns "YES" for any positive intersection length, ignoring prime check.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `largest_smallest_integers` C8（審查員意見）：Function handles Python big integers fine; test case is unnecessary and misleading.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `file_name_check` C7（審查員意見）：The extension 'txt' is actually supported; this scenario should not be marked as invalid.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `int_to_mini_roman` C6（審查員意見）：The function does not handle numbers less than 1; it will enter an infinite loop or produce incorrect output.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `int_to_mini_roman` C7（審查員意見）：The function does not handle numbers greater than 1000; it will enter an infinite loop or produce incorrect output.（審查員意見，未經規格裁判確認，不計入 bug 數）
- `int_to_mini_roman` C8（審查員意見）：The function expects an integer but will not raise a clear error for non-integer input; it may cause a TypeError or incorrect behavior.（審查員意見，未經規格裁判確認，不計入 bug 數）

## 失敗原因

### 突變測試沒有量到結果（基準測試沒通過或執行器失敗）（`mutation-unmeasured`，13 題）

- 建議：查看突變執行的診斷；確認測試在原始程式上可重複通過
- `he_011_string_xor.py` :: `string_xor`
- `he_022_filter_integers.py` :: `filter_integers`
- `he_029_filter_by_prefix.py` :: `filter_by_prefix`
- `he_031_is_prime.py` :: `is_prime`
- `he_033_sort_third.py` :: `sort_third`
- `he_046_fib4.py` :: `fib4`
- `he_058_common.py` :: `common`
- `he_086_anti_shuffle.py` :: `anti_shuffle`
- `he_099_closest_integer.py` :: `closest_integer`
- `he_100_make_a_pile.py` :: `make_a_pile`
- `he_105_by_length.py` :: `by_length`
- `he_108_count_nums.py` :: `count_nums`
- `he_116_sort_array.py` :: `sort_array`

### 執行超過時限（`runner-timeout`，3 題）

- 建議：檢查受測函式是否有無窮迴圈或很慢的輸入；必要時調高時限
- `he_039_prime_fib.py` :: `prime_fib`
- `he_059_largest_prime_factor.py` :: `largest_prime_factor`
- `he_156_int_to_mini_roman.py` :: `int_to_mini_roman`

## 名詞說明

- **usable**：交出了在原始程式上全部通過、而且真的呼叫受測函式的測試檔
- **quality-passed**：除了可用之外，覆蓋率、突變分數與審查也都達到品質門檻
- **規格確認（spec-matched）**：預期值由規格（docstring、需求檔或註解）推得，而且與實際結果一致
- **實際結果（未經規格確認）（observed-unconfirmed）**：預期值直接採用程式目前的實際輸出；這列能防止回歸，但不能證明程式是對的
- **規格不符（spec-mismatch）**：規格要求的結果與實際結果不同，可能是 bug；這些列不放進正式測試檔
- **待確認（needs-review）**：證據不足以斷定對錯，需要人看
- **突變分數**：把程式故意改壞（突變體）後，測試能抓到的比例；mutation-score-v2 把逾時算抓到，error 與沒跑的不計
- **no-scorable-mutants**：沒有可以計分的突變體，突變測試不適用
- **二選一投票（pairwise）**：把原程式與一個可能的修正版的輸出並列，請模型依規格選哪一個對；每票附引用的規格原文
- **inconclusive**：投票沒有得出結論，這列維持原狀
- **pattern-fix**：依常見 bug 模式產生的候選修正，用來找出輸出會不同的輸入
- **審查員意見**：Reviewer 角色看過測資表後的意見，沒有經過規格裁判確認，不計入 bug 數

