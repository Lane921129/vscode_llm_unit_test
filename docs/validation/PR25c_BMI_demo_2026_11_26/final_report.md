# v2 case table: calculate_bmi

- Terminal: **usable** (usable)
- Oracle routing: suspicious-first; model requests: 35

| Model step | Requests |
| --- | --- |
| analyst | 1 |
| review | 0 |
| setup | 0 |
| spec-prediction | 0 |
| relation | 0 |
| pairwise | 34 |
| quality-analyst | 0 |
| bug-fixer | 0 |
| other | 0 |

- Rows: 4 total, 3 passing tests, 0 failing, 0 capture-failed, 0 invalid
- Mutation score: 58.333333333333336
- Coverage: 60% of target lines; branches missing 14->15, 16->18, 18->19, 18->21
- Spec oracle: on; spec mismatches: 1 (see spec_mismatch.md); needs manual review: 0

| Row | Category | Status | Expected from | Scenario |
| --- | --- | --- | --- | --- |
| C1 | boundary | test-passed | spec-matched | R1 example 1 |
| C2 | boundary | test-passed | spec-matched | R1 example 2 |
| C3 | boundary | captured | spec-mismatch | R1 example 3 |
| C4 | boundary | test-passed | observed-unconfirmed | R1 example 4 |

## 需求涵蓋 / Requirements coverage

1/1 requirements have a passing row.
See req.md and req.json.
