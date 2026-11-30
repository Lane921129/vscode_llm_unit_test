"""mutation-score-v2: shared vectors, the builtin runner's report and the plain-LLM baseline use one rule."""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest
from functools import partial
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import eval_baseline_plain_llm  # noqa: E402
from basic_mutation_runner import run_mutation_trials  # noqa: E402
from mutation_score import MUTATION_SCORE_VERSION, mutation_score_meets, score_mutation_counts  # noqa: E402

CASES = pathlib.Path(__file__).resolve().parent.parent / 'contracts' / 'mutation-score-v2-cases.json'
measure_v3 = partial(run_mutation_trials, operator_version='builtin-ast-v3', workers=1)


def measure(source, test_body):
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        source_path, test_path = root / 'sample.py', root / 'test_sample.py'
        source_path.write_text(source, encoding='utf-8')
        test_path.write_text('import unittest\nfrom sample import target\nclass Cases(unittest.TestCase):\n'
                             '    def test_target(self):\n        ' + test_body + '\n', encoding='utf-8')
        return measure_v3(source_path, test_path, target_function='target')


class MutationScoreV2Tests(unittest.TestCase):
    def test_shared_vectors(self):
        for case in json.loads(CASES.read_text(encoding='utf-8'))['cases']:
            with self.subTest(case['name']):
                result = score_mutation_counts(case['counts'])
                self.assertEqual(result['scoreVersion'], MUTATION_SCORE_VERSION)
                self.assertEqual(result['score'], case['expect']['score'])
                self.assertEqual(result['incomplete'], case['expect']['incomplete'])
                self.assertEqual(result.get('reasonCode'), case['expect'].get('reasonCode'))
                self.assertEqual(result['counts'], case['counts'])

    def test_missing_counts_are_never_guessed(self):
        with self.assertRaises(ValueError):
            score_mutation_counts({'killed': 3, 'survived': 1, 'executed': 4})
        with self.assertRaises(ValueError):
            score_mutation_counts({'killed': 1, 'survived': 0, 'timeout': -1, 'error': 0, 'notRun': 0})

    def test_threshold_check_is_exact(self):
        result = score_mutation_counts({'killed': 3, 'survived': 1, 'timeout': 1, 'error': 0, 'notRun': 0})
        self.assertTrue(mutation_score_meets(result, 80))
        self.assertFalse(mutation_score_meets(result, 81))
        self.assertFalse(mutation_score_meets(score_mutation_counts(
            {'killed': 0, 'survived': 0, 'timeout': 0, 'error': 0, 'notRun': 0}), 0))

    def test_builtin_runner_reports_the_shared_score(self):
        result = measure('def target(value):\n    return value + 1\n', 'self.assertEqual(target(1), 2)')
        self.assertTrue(result['baseline_passed'])
        expected = score_mutation_counts(result['counts'])
        self.assertEqual(result['scoreVersion'], MUTATION_SCORE_VERSION)
        self.assertEqual(result['score'], expected['score'])
        self.assertEqual(result['incomplete'], expected['incomplete'])
        self.assertNotIn('scoreReasonCode', result)

    def test_builtin_runner_without_candidates_reports_no_scorable_mutants(self):
        result = measure('def target():\n    return None\n', 'self.assertIsNone(target())')
        self.assertEqual(result['status'], 'no-candidates')
        self.assertFalse(result['scoreAvailable'], 'the completeness claim is unchanged')
        self.assertIsNone(result['score'])
        self.assertEqual(result['scoreReasonCode'], 'no-scorable-mutants')


class PlainBaselineScoreTests(unittest.TestCase):
    def run_measure(self, report, returncode=0):
        completed = subprocess.CompletedProcess([], returncode, json.dumps(report), '')
        with patch('eval_baseline_plain_llm._python', return_value=completed):
            return eval_baseline_plain_llm.measure_mutation(sys.executable, '.', 't.py', 'calc.py', 'add', [], 'builtin', 60, 1)

    def test_timeouts_count_as_killed_like_v1_and_v2(self):
        counts = {'available': 32, 'selected': 32, 'executed': 32, 'notRun': 0, 'killed': 27, 'survived': 4, 'timeout': 1, 'error': 0}
        measured = self.run_measure({'baseline_passed': True, 'scoreAvailable': False, 'status': 'partial', 'counts': counts})
        self.assertEqual(measured['score'], 87.5)
        self.assertEqual(measured['scoreVersion'], MUTATION_SCORE_VERSION)
        self.assertFalse(measured['incomplete'])

    def test_failed_baseline_stays_unmeasured(self):
        counts = {'available': 3, 'selected': 3, 'executed': 0, 'notRun': 3, 'killed': 0, 'survived': 0, 'timeout': 0, 'error': 0}
        measured = self.run_measure({'baseline_passed': False, 'counts': counts})
        self.assertIsNone(measured['score'])
        self.assertEqual(measured['reasonCode'], 'mutation-unmeasured')

    def test_no_scorable_mutants_is_measured_but_unscored(self):
        counts = {'available': 0, 'selected': 0, 'executed': 0, 'notRun': 0, 'killed': 0, 'survived': 0, 'timeout': 0, 'error': 0}
        measured = self.run_measure({'baseline_passed': True, 'counts': counts})
        self.assertIsNone(measured['score'])
        self.assertEqual(measured['scoreReasonCode'], 'no-scorable-mutants')
        self.assertNotIn('reasonCode', measured)


if __name__ == '__main__':
    unittest.main()
