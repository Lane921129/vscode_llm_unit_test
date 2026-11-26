# Spec mismatch: calculate_bmi

Rows where every prediction agreed, the quoted basis exists in the specification, and the real result differs.
These rows are not in the formal tests; their spec values are in test_spec_mismatch.py.

| Row | Scenario | Source | Input | Spec expects | Basis | Actual |
| --- | --- | --- | --- | --- | --- | --- |
| C3 | R1 example 3 | pattern-fix | `(69.36, 170) {}` | return (24.0, '體重過重') | - [requirements.md] (unverified) | return (24.0, '健康體位') |

## Needs manual review

Predictions agreed but the basis could not be found in the docstring or requirements; the formal test uses the observed value.

(none)

## 建議修正 / Suggested changes

### C3 · change-numeric-literal · line 16

Before:     elif 18.5 <= bmi <= 24:
After:     elif 18.5 <= bmi <= (23):

#### 其他等效修正（在已測輸入上結果相同）

以下候選僅在這一列已測輸入得到相同結果，不代表所有輸入皆等價；請依需求選擇。

- P63 · change-identifier-used · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= (weight_kg) <= 24:
- P20 · change-unary-operator · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif (not 18.5 <= bmi <= 24):
- P64 · change-binary-operand · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 100 <= bmi <= 24:
- P70 · change-identifier-used · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= (height_cm) <= 24:
- P75 · change-binary-operator · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 >= bmi <= 24:
- P82 · change-binary-operator · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= bmi < 24:
- P85 · change-binary-operand · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= bmi <= 2:
- P120 · change-numeric-literal · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif (185.0) <= bmi <= 24:
- P122 · change-numeric-literal · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif (1850.0) <= bmi <= 24:
- P127 · change-numeric-literal · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= bmi <= (2.4):
- P129 · change-numeric-literal · line 16
  Before:     elif 18.5 <= bmi <= 24:
  After:     elif 18.5 <= bmi <= (0.24):

- Vote 1 (B): BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重
- Vote 2 (A): BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重
- Vote 3 (B): BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重


See pattern_findings.json for all comparisons and the remaining budget.

## 規格二選一 / Specification comparisons

Groups: 16/16; unjudged: 29.

### C2 · pattern-fix · observed-preferred

Observed: return (18.5, '健康體位')
Alternative: return (18.5, '肥胖')
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C3 · pattern-fix · alternative-supported

Observed: return (24.0, '健康體位')
Alternative: return (24.0, '體重過重')
Votes: observed 0, alternative 3.
- Vote 1: B; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重
- Vote 2: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重
- Vote 3: B; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C2 · pattern-fix · observed-preferred

Observed: return (18.5, '健康體位')
Alternative: return (18.5, '體重過輕')
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C1 · pattern-fix · inconclusive

Observed: return (22.49, '健康體位')
Alternative: return (22.5, '健康體位')
Votes: observed 0, alternative 0.
- Vote 1: either;  (unverified)
- Vote 2: either;  (unverified)
- Vote 3: either;  (unverified)

### C1 · pattern-fix · inconclusive

Observed: return (22.49, '健康體位')
Alternative: return (22.491, '健康體位')
Votes: observed 0, alternative 0.
- Vote 1: either;  (unverified)
- Vote 2: either;  (unverified)
- Vote 3: either;  (unverified)

### C4 · pattern-fix · inconclusive

Observed: raise ZeroDivisionError
Alternative: return None
Votes: observed 0, alternative 0.
- Vote 1: unspecified;  (unverified)
- Vote 2: unspecified;  (unverified)
- Vote 3: unspecified;  (unverified)

### C4 · pattern-fix · inconclusive

Observed: raise ZeroDivisionError
Alternative: raise ValueError
Votes: observed 0, alternative 0.
- Vote 1: unspecified;  (unverified)
- Vote 2: unspecified;  (unverified)
- Vote 3: unspecified;  (unverified)

### C4 · pattern-fix · inconclusive

Observed: raise ZeroDivisionError
Alternative: return 0
Votes: observed 0, alternative 0.
- Vote 1: unspecified;  (unverified)
- Vote 2: unspecified;  (unverified)
- Vote 3: unspecified;  (unverified)

### C1 · pattern-fix · observed-preferred

Observed: return (22.49, '健康體位')
Alternative: return (22.49, '體重過輕')
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C1 · pattern-fix · inconclusive

Observed: return (22.49, '健康體位')
Alternative: return (22.0, '健康體位')
Votes: observed 0, alternative 0.
- Vote 1: either;  (unverified)
- Vote 2: either;  (unverified)
- Vote 3: either;  (unverified)

### C1 · pattern-fix · observed-preferred

Observed: return (22.49, '健康體位')
Alternative: return (58.82, '肥胖')
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C1 · pattern-fix · observed-preferred

Observed: return (22.49, '健康體位')
Alternative: return (0.0, '體重過輕')
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C1 · pattern-fix · inconclusive

Observed: return (22.49, '健康體位')
Alternative: return (65, '健康體位')
Votes: observed 0, alternative 0.
- Vote 1: either;  (unverified)
- Vote 2: either;  (unverified)
- Vote 3: either;  (unverified)

### C1 · pattern-fix · inconclusive

Observed: return (22.49, '健康體位')
Alternative: return (170, '健康體位')
Votes: observed 0, alternative 0.
- Vote 1: either;  (unverified)
- Vote 2: either;  (unverified)
- Vote 3: either;  (unverified)

### C1 · pattern-fix · observed-preferred

Observed: return (22.49, '健康體位')
Alternative: return (22.49, 65)
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重

### C1 · pattern-fix · observed-preferred

Observed: return (22.49, '健康體位')
Alternative: return (22.49, 170)
Votes: observed 1, alternative 0.
- Vote 1: A; BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重
