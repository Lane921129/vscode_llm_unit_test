"""Unit and integration tests for python_scripts/eval_seeded_bugs.py (architecture 6.4)."""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'python_scripts'))

from python_scripts.eval_seeded_bugs import (
    apply_patch,
    load_seeded_bugs,
    prepare_seeded_bugs,
    re_run_test_on_clean,
    analyze_seeded_bugs
)


class TestModelRequestAverage(unittest.TestCase):
    def test_row_detection_reports_comment_inclusive_and_exclusive_counts(self):
        from python_scripts.eval_seeded_bugs import evaluate_row_level_detection
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'sample.py'
            source.write_text('def sample(value):\n    return value\n', encoding='utf-8')
            row = {'id': 'C1', 'call': {'args': '(2,)', 'kwargs': '{}'}, 'mocks': [],
                   'actual': {'kind': 'return', 'value': '1'}, 'oracleStatus': 'spec-mismatch', 'commentBased': True}
            report = SimpleNamespace(stdout=json.dumps({'status': 'captured', 'actual': {'kind': 'return', 'value': '2'}}))
            for add_independent in (False, True):
                rows = [row] + ([dict(row, id='C2', commentBased=False, oracleStatus='needs-review')] if add_independent else [])
                (root / 'case_table.json').write_text(json.dumps({'rows': rows}), encoding='utf-8')
                with patch('python_scripts.eval_seeded_bugs._clean_dependencies', return_value=[]), \
                     patch('python_scripts.eval_seeded_bugs.subprocess.run', return_value=report):
                    result = evaluate_row_level_detection(root, source, 'sample', sys.executable)
                self.assertTrue(result['detectedMismatch'])
                self.assertTrue(result['detectedNeedsReview'])
                self.assertFalse(result['detectedMismatchWithoutComments'])
                self.assertEqual(result['detectedNeedsReviewWithoutComments'], add_independent)
                self.assertTrue(result['caughtRows'][0]['commentBased'])

    def test_step_totals_take_precedence_and_legacy_totals_remain_readable(self):
        from python_scripts.eval_seeded_bugs import model_request_average
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name, data in [('new', {'modelRequestsByStep': {'analyst': 1, 'pairwise': 3}, 'modelRequests': 99}),
                               ('old', {'modelRequests': 8}), ('zero', {'modelRequests': 0}),
                               ('unknown', {}), ('bad', {'modelRequestsByStep': {'analyst': True}, 'modelRequests': 99}),
                               ('negative', {'modelRequests': -1})]:
                folder = root / name
                folder.mkdir()
                (folder / 'v2_result.json').write_text(json.dumps(data), encoding='utf-8')
            self.assertEqual(model_request_average(root), (4.0, 3))

    def test_timeout_signal_recorded_without_counting_in_row_detection(self):
        from python_scripts.eval_seeded_bugs import evaluate_row_level_detection
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'sample.py'
            source.write_text('def sample(x):\n    return x\n', encoding='utf-8')
            rows = [
                {'id': 'C1', 'status': 'test-passed', 'call': {'args': '(1,)', 'kwargs': '{}'}, 'mocks': [],
                 'actual': {'kind': 'return', 'value': '1'}, 'oracleStatus': 'spec-matched'},
                {'id': 'C2', 'status': 'capture-failed', 'reason': 'capture-timeout', 'timeoutMs': 1000, 'elapsedMs': 1005,
                 'call': {'args': '(0,)', 'kwargs': '{}'}, 'mocks': []}
            ]
            (root / 'case_table.json').write_text(json.dumps({'rows': rows}), encoding='utf-8')
            clean_ok = SimpleNamespace(stdout=json.dumps({'status': 'captured', 'actual': {'kind': 'return', 'value': '0'}}))
            with patch('python_scripts.eval_seeded_bugs._clean_dependencies', return_value=[]), \
                 patch('python_scripts.eval_seeded_bugs.subprocess.run', return_value=clean_ok):
                result = evaluate_row_level_detection(root, source, 'sample', sys.executable)
            self.assertTrue(result['timeoutSignal'])
            self.assertFalse(result['detectedMismatch'])
            self.assertFalse(result['detectedNeedsReview'])
            self.assertEqual(result['caughtRows'], [])

    def test_no_record_is_unknown_not_zero(self):
        from python_scripts.eval_seeded_bugs import model_request_average
        self.assertEqual(model_request_average(None), (None, 0))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'v2_result.json').write_text('[]', encoding='utf-8')
            self.assertEqual(model_request_average(root), (None, 0))


class TestEvalSeededBugs(unittest.TestCase):

    def test_new_and_historical_formal_test_paths_and_recorded_accepted_candidate(self):
        from python_scripts.eval_seeded_bugs import find_formal_test_file
        names = ['r/t.py', 'r/tf.py', 'v2_runs/test_case_table.py',
                 'v2_runs/test_case_table_followup.py', 'test_case_table.py', 'baseline_test.py']
        for name in names:
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text('# formal test', encoding='utf-8')
                self.assertEqual(find_formal_test_file(root), file)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'r').mkdir()
            old, accepted = root / 'r/t.py', root / 'r/tf.py'
            old.write_text('# first pass', encoding='utf-8')
            accepted.write_text('# follow-up', encoding='utf-8')
            (root / 'v2_result.json').write_text(json.dumps({'testFile': 'r/tf.py'}), encoding='utf-8')
            self.assertEqual(find_formal_test_file(root), accepted.resolve())
            (root / 'v2_result.json').write_text(json.dumps({'testFile': '../outside.py'}), encoding='utf-8')
            self.assertEqual(find_formal_test_file(root), accepted)
            self.assertEqual(old.read_text(encoding='utf-8'), '# first pass')
            (root / 'v2_result.json').write_text('[]', encoding='utf-8')
            self.assertEqual(find_formal_test_file(root), accepted)


    def test_manifest_locates_numbered_and_hashed_folders_without_guessing_names(self):
        from python_scripts.eval_seeded_bugs import find_target_directory, find_formal_test_file
        for folders in [('validators_basic', 'mac_address', 'validators_basic_2'),
                        ('validators_basic_12345678', 'mac_address_abcdef01', 'validators_basic_87654321')]:
            with self.subTest(folders=folders), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                directories = [root / folders[0] / folders[1], root / folders[2] / folders[1]]
                targets = []
                for index, directory in enumerate(directories):
                    (directory / 'r').mkdir(parents=True)
                    (directory / 'r/t.py').write_text('# formal test', encoding='utf-8')
                    targets.append({'file': f'bugs/hist_{index}/validators_basic.py', 'target': 'mac_address',
                                    'reportDirectory': directory.relative_to(root).as_posix()})
                (root / 'batch_manifest.json').write_text(json.dumps({'targets': targets}), encoding='utf-8')
                for index, expected in enumerate(directories):
                    found = find_target_directory(root, f'hist_{index}', 'mac_address', 'validators_basic.py')
                    self.assertEqual(found, expected)
                    self.assertEqual(find_formal_test_file(found), expected / 'r/t.py')

    def test_apply_patch_single_hunk(self):
        orig = "def foo():\n    x = 1\n    return x\n"
        patch = """--- a/foo.py
+++ b/foo.py
@@ -1,3 +1,3 @@
 def foo():
-    x = 1
+    x = 2
     return x
"""
        patched = apply_patch(orig, patch)
        self.assertEqual(patched, "def foo():\n    x = 2\n    return x\n")

    def test_prepare_seeded_bugs_structure(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "prepared_eval"
            res = prepare_seeded_bugs(output_dir=out)
            self.assertEqual(res['status'], 'prepared')
            self.assertEqual(res['bugsPrepared'], 16)

            # Check clean dir
            clean_dir = out / 'clean'
            self.assertTrue(clean_dir.is_dir())
            clean_targets_file = clean_dir / 'targets.json'
            self.assertTrue(clean_targets_file.is_file())
            clean_targets_data = json.loads(clean_targets_file.read_text(encoding='utf-8'))
            self.assertEqual(clean_targets_data['version'], 'eval-screening-v1')
            self.assertIn('bmi.py', clean_targets_data['targets'])

            # Check vehicle_time_utils.py has docstring added
            v_clean = (clean_dir / 'vehicle_time_utils.py').read_text(encoding='utf-8')
            self.assertIn('def get_remaining_text(eta_time):\n    """回傳剩餘或超時文字說明', v_clean)

            # Check merged targets.json
            merged_targets_file = out / 'targets.json'
            self.assertTrue(merged_targets_file.is_file())
            merged_data = json.loads(merged_targets_file.read_text(encoding='utf-8'))
            self.assertEqual(merged_data['version'], 'eval-screening-v1')
            self.assertIn('bugs/bug_01_bmi_upper_boundary/bmi.py', merged_data['targets'])
            self.assertEqual(merged_data['targets']['bugs/bug_01_bmi_upper_boundary/bmi.py'], ['calculate_bmi'])

            # Check bug copy patch was applied
            bug1_file = out / 'bugs' / 'bug_01_bmi_upper_boundary' / 'bmi.py'
            self.assertTrue(bug1_file.is_file())
            bug1_content = bug1_file.read_text(encoding='utf-8')
            self.assertIn('elif 18.5 <= bmi <= 24:\n        status = "健康體位"', bug1_content)

    def test_re_run_test_on_clean_detects_bug_assertions(self):
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            clean_dir = work / 'clean_proj'
            clean_dir.mkdir()

            # Clean module
            (clean_dir / 'math_sample.py').write_text(
                "def compute(x):\n    return x + 10\n",
                encoding='utf-8'
            )

            # Test 1: asserts the buggy behavior (x * 10 == 30 for input 3)
            # When run on clean (which produces 13), this test will FAIL
            test_dir = work / 'test_dir'
            test_dir.mkdir()
            bug_test_file = test_dir / 'test_asserts_bug.py'
            bug_test_file.write_text(
                "import unittest\nfrom math_sample import compute\n\n"
                "class BugAssertTests(unittest.TestCase):\n"
                "    def test_one(self):\n"
                "        self.assertEqual(compute(3), 30)\n",
                encoding='utf-8'
            )

            res1 = re_run_test_on_clean(
                python=sys.executable,
                test_file_path=bug_test_file,
                clean_dir=clean_dir,
                source_filename='math_sample.py',
                target='compute',
                temp_workdir=work / 'tmp1'
            )
            # Re-running against clean failed -> test asserted the buggy behavior!
            self.assertTrue(res1['failedOnClean'])

            # Test 2: asserts the clean behavior (x + 10 == 13 for input 3)
            clean_test_file = test_dir / 'test_asserts_clean.py'
            clean_test_file.write_text(
                "import unittest\nfrom math_sample import compute\n\n"
                "class CleanAssertTests(unittest.TestCase):\n"
                "    def test_one(self):\n"
                "        self.assertEqual(compute(3), 13)\n",
                encoding='utf-8'
            )

            res2 = re_run_test_on_clean(
                python=sys.executable,
                test_file_path=clean_test_file,
                clean_dir=clean_dir,
                source_filename='math_sample.py',
                target='compute',
                temp_workdir=work / 'tmp2'
            )
            # Re-running against clean passed -> test did NOT assert the buggy behavior
            self.assertFalse(res2['failedOnClean'])

    def test_analyze_seeded_bugs_metrics(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            clean_dir = root / 'clean'
            clean_dir.mkdir()
            (clean_dir / 'mod_a.py').write_text("def target_a(x):\n    return x + 1\n", encoding='utf-8')
            (clean_dir / 'mod_b.py').write_text("def target_b(x):\n    return x + 2\n", encoding='utf-8')

            # Create mock bugs dir with 2 bugs
            bugs_dir = root / 'bugs_spec'
            bugs_dir.mkdir()

            bug_a_dir = bugs_dir / 'bug_01_a'
            bug_a_dir.mkdir()
            (bug_a_dir / 'meta.json').write_text(json.dumps({
                'id': 'bug_01_a',
                'sourceFile': 'mod_a.py',
                'target': 'target_a',
                'type': 'boundary-operator',
                'description': 'bug a'
            }), encoding='utf-8')
            (bug_a_dir / 'patch').write_text("--- a/mod_a.py\n+++ b/mod_a.py\n@@ -1,2 +1,2 @@\n def target_a(x):\n-    return x + 1\n+    return x + 10\n", encoding='utf-8')

            bug_b_dir = bugs_dir / 'bug_02_b'
            bug_b_dir.mkdir()
            (bug_b_dir / 'meta.json').write_text(json.dumps({
                'id': 'bug_02_b',
                'sourceFile': 'mod_b.py',
                'target': 'target_b',
                'type': 'wrong-field',
                'description': 'bug b'
            }), encoding='utf-8')
            (bug_b_dir / 'patch').write_text("--- a/mod_b.py\n+++ b/mod_b.py\n@@ -1,2 +1,2 @@\n def target_b(x):\n-    return x + 2\n+    return x + 20\n", encoding='utf-8')

            # Mock v2 batch results on bugs
            v2_bugs_dir = root / 'v2_bugs_run'
            v2_bugs_dir.mkdir()
            target_a_dir = v2_bugs_dir / 'mod_a_target_a'
            target_a_dir.mkdir()
            (target_a_dir / 'spec_mismatch.json').write_text(json.dumps({
                'specMismatch': [{'id': 'C1', 'oracleStatus': 'spec-mismatch'}],
                'needsReview': []
            }), encoding='utf-8')
            # Test that asserts the bug (x + 10 == 15 for x=5) -> fails on clean
            (target_a_dir / 'test_case_table.py').write_text(
                "import unittest\nfrom mod_a import target_a\n\n"
                "class V2TestA(unittest.TestCase):\n"
                "    def test_a(self):\n"
                "        self.assertEqual(target_a(5), 15)\n",
                encoding='utf-8'
            )

            target_b_dir = v2_bugs_dir / 'mod_b_target_b'
            target_b_dir.mkdir()
            (target_b_dir / 'spec_mismatch.json').write_text(json.dumps({
                'specMismatch': [],
                'needsReview': [{'id': 'C2', 'oracleStatus': 'needs-review'}]
            }), encoding='utf-8')
            # Test that asserts clean behavior (x + 2 == 7 for x=5) -> passes on clean
            (target_b_dir / 'test_case_table.py').write_text(
                "import unittest\nfrom mod_b import target_b\n\n"
                "class V2TestB(unittest.TestCase):\n"
                "    def test_b(self):\n"
                "        self.assertEqual(target_b(5), 7)\n",
                encoding='utf-8'
            )

            # Manifest for v2 bugs
            (v2_bugs_dir / 'batch_manifest.json').write_text(json.dumps({
                'targets': [
                    {'file': 'bugs/bug_01_a/mod_a.py', 'target': 'target_a', 'terminalStatus': 'usable', 'reportDirectory': 'mod_a_target_a'},
                    {'file': 'bugs/bug_02_b/mod_b.py', 'target': 'target_b', 'terminalStatus': 'usable', 'reportDirectory': 'mod_b_target_b'}
                ]
            }), encoding='utf-8')

            # Mock v2 batch results on clean (1 function, 0 spec mismatch)
            v2_clean_dir = root / 'v2_clean_run'
            v2_clean_dir.mkdir()
            clean_fn_dir = v2_clean_dir / 'mod_a_clean'
            clean_fn_dir.mkdir()
            (clean_fn_dir / 'spec_mismatch.json').write_text(json.dumps({
                'specMismatch': [],
                'needsReview': []
            }), encoding='utf-8')

            # Mock control group results
            ctrl_bugs_dir = root / 'ctrl_bugs_run'
            ctrl_bugs_dir.mkdir()
            ctrl_a_dir = ctrl_bugs_dir / 'mod_a_target_a'
            ctrl_a_dir.mkdir()
            (ctrl_a_dir / 'baseline_test.py').write_text(
                "import unittest\nfrom mod_a import target_a\n\n"
                "class CtrlTestA(unittest.TestCase):\n"
                "    def test_a(self):\n"
                "        self.assertEqual(target_a(5), 15)\n",
                encoding='utf-8'
            )
            (ctrl_bugs_dir / 'batch_manifest.json').write_text(json.dumps({
                'targets': [
                    {'file': 'bugs/bug_01_a/mod_a.py', 'target': 'target_a', 'terminalStatus': 'usable', 'reportDirectory': 'mod_a_target_a'},
                    {'file': 'bugs/bug_02_b/mod_b.py', 'target': 'target_b', 'terminalStatus': 'failed', 'reportDirectory': 'mod_b_target_b'}
                ]
            }), encoding='utf-8')

            out_reports = root / 'out_reports'
            analysis = analyze_seeded_bugs(
                clean_dir=clean_dir,
                bugs_dir=bugs_dir,
                method_results={
                    'v2 (Case Table)': {'bugs': v2_bugs_dir, 'clean': v2_clean_dir},
                    'Control (Plain LLM)': {'bugs': ctrl_bugs_dir, 'clean': None}
                },
                output_dir=out_reports,
                python=sys.executable
            )

            self.assertEqual(analysis['status'], 'completed')
            self.assertTrue(Path(analysis['reportJson']).is_file())
            self.assertTrue(Path(analysis['reportMd']).is_file())

            # Check v2 metrics
            v2_res = analysis['methods'][0]
            self.assertEqual(v2_res['method'], 'v2 (Case Table)')
            self.assertEqual(v2_res['totalBugs'], 2)
            # Spec mismatch: target A was mismatch (1/2 = 50%)
            self.assertEqual(v2_res['specMismatchDetectionRate'], 0.5)
            # Spec mismatch + needs review: target A (mismatch) + target B (needs review) = 2/2 = 100%
            self.assertEqual(v2_res['specMismatchPlusNeedsReviewRate'], 1.0)
            # Bug written as correct answer: target A failed on clean (1/2 = 50%)
            self.assertEqual(v2_res['bugWrittenAsCorrectAnswerRate'], 0.5)
            # Clean false positive average: 0/1 = 0.0
            self.assertEqual(v2_res['cleanFalsePositiveAverage'], 0.0)

            # Check Control group metrics
            ctrl_res = analysis['methods'][1]
            self.assertEqual(ctrl_res['method'], 'Control (Plain LLM)')
            self.assertEqual(ctrl_res['specMismatchDetectionRate'], 'N/A')
            self.assertEqual(ctrl_res['specMismatchPlusNeedsReviewRate'], 'N/A')
            self.assertEqual(ctrl_res['cleanFalsePositiveAverage'], 'N/A')
            # For control: target A passed and failed on clean (1), target B failed on bug (0) -> 1/2 = 50%
            self.assertEqual(ctrl_res['bugWrittenAsCorrectAnswerRate'], 0.5)

    def test_clean_recheck_runner_failure_marked_unavailable_not_counted(self):
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            clean_dir = work / 'clean_proj'
            clean_dir.mkdir()
            (clean_dir / 'calc.py').write_text("def calc(x):\n    return x + 1\n", encoding='utf-8')

            test_dir = work / 'test_dir'
            test_dir.mkdir()
            bad_test_file = test_dir / 'test_bad_import.py'
            bad_test_file.write_text(
                "import unittest\nfrom calc import calc\nimport non_existent_pkg_xyz\n\n"
                "class BadTests(unittest.TestCase):\n"
                "    def test_call(self):\n"
                "        self.assertEqual(calc(1), 2)\n",
                encoding='utf-8'
            )

            res = re_run_test_on_clean(
                python=sys.executable,
                test_file_path=bad_test_file,
                clean_dir=clean_dir,
                source_filename='calc.py',
                target='calc',
                temp_workdir=work / 'tmp'
            )
            self.assertEqual(res['cleanRecheck'], 'unavailable')
            self.assertFalse(res['failedOnClean'])
            self.assertIsNotNone(res['reason'])

    def test_bug_passed_and_clean_assertion_failure_counted(self):
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            clean_dir = work / 'clean_proj'
            clean_dir.mkdir()
            (clean_dir / 'math_mod.py').write_text("def add_ten(x):\n    return x + 10\n", encoding='utf-8')

            bugs_dir = work / 'bugs'
            bugs_dir.mkdir()
            bug_dir = bugs_dir / 'bug_01'
            bug_dir.mkdir()
            (bug_dir / 'meta.json').write_text(json.dumps({
                'id': 'bug_01',
                'sourceFile': 'math_mod.py',
                'target': 'add_ten',
                'type': 'boundary-operator',
                'description': 'returns x + 20 instead of x + 10'
            }), encoding='utf-8')
            (bug_dir / 'patch').write_text(
                "--- a/math_mod.py\n+++ b/math_mod.py\n@@ -1,2 +1,2 @@\n def add_ten(x):\n-    return x + 10\n+    return x + 20\n",
                encoding='utf-8'
            )

            results_dir = work / 'results'
            results_dir.mkdir()
            target_dir = results_dir / 'math_mod_add_ten'
            target_dir.mkdir()
            (target_dir / 'test_case_table.py').write_text(
                "import unittest\nfrom math_mod import add_ten\n\n"
                "class BugAssertTests(unittest.TestCase):\n"
                "    def test_math(self):\n"
                "        self.assertEqual(add_ten(5), 25)\n",
                encoding='utf-8'
            )

            analysis = analyze_seeded_bugs(
                clean_dir=clean_dir,
                bugs_dir=bugs_dir,
                method_results={'v2': {'bugs': results_dir, 'clean': None}},
                output_dir=work / 'out',
                python=sys.executable
            )
            v2_res = analysis['methods'][0]
            rec = v2_res['perBugRecords'][0]
            self.assertTrue(rec['formalPassedOnBug'])
            self.assertEqual(rec['cleanRecheck'], 'failed')
            self.assertTrue(rec['failedOnClean'])
            self.assertTrue(rec['writtenAsCorrect'])
            self.assertEqual(v2_res['bugWrittenAsCorrectAnswerRate'], 1.0)
            self.assertEqual(v2_res['bugWrittenAsCorrectAnswerRatio'], '1/1')

    def test_bug_passed_and_clean_target_exception_error_counted(self):
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            clean_dir = work / 'clean_proj'
            clean_dir.mkdir()
            (clean_dir / 'div_mod.py').write_text(
                "def safe_div(x, y):\n    if y == 0:\n        raise ZeroDivisionError('cannot divide by zero')\n    return x // y\n",
                encoding='utf-8'
            )

            bugs_dir = work / 'bugs'
            bugs_dir.mkdir()
            bug_dir = bugs_dir / 'bug_02'
            bug_dir.mkdir()
            (bug_dir / 'meta.json').write_text(json.dumps({
                'id': 'bug_02',
                'sourceFile': 'div_mod.py',
                'target': 'safe_div',
                'type': 'unhandled-exception',
                'description': 'returns 0 instead of raising ZeroDivisionError'
            }), encoding='utf-8')
            (bug_dir / 'patch').write_text(
                "--- a/div_mod.py\n+++ b/div_mod.py\n@@ -1,4 +1,2 @@\n def safe_div(x, y):\n-    if y == 0:\n-        raise ZeroDivisionError('cannot divide by zero')\n-    return x // y\n+    return 0 if y == 0 else x // y\n",
                encoding='utf-8'
            )

            results_dir = work / 'results'
            results_dir.mkdir()
            target_dir = results_dir / 'div_mod_safe_div'
            target_dir.mkdir()
            (target_dir / 'test_case_table.py').write_text(
                "import unittest\nfrom div_mod import safe_div\n\n"
                "class DivTests(unittest.TestCase):\n"
                "    def test_zero(self):\n"
                "        self.assertEqual(safe_div(10, 0), 0)\n",
                encoding='utf-8'
            )

            analysis = analyze_seeded_bugs(
                clean_dir=clean_dir,
                bugs_dir=bugs_dir,
                method_results={'v2': {'bugs': results_dir, 'clean': None}},
                output_dir=work / 'out',
                python=sys.executable
            )
            v2_res = analysis['methods'][0]
            rec = v2_res['perBugRecords'][0]
            self.assertTrue(rec['formalPassedOnBug'])
            self.assertEqual(rec['cleanRecheck'], 'failed')
            self.assertTrue(rec['failedOnClean'])
            self.assertTrue(rec['writtenAsCorrect'])
            self.assertEqual(v2_res['bugWrittenAsCorrectAnswerRate'], 1.0)

    def test_v1_retained_after_failure_has_test_file_re_run_and_judged(self):
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            clean_dir = work / 'clean_proj'
            clean_dir.mkdir()
            (clean_dir / 'greet.py').write_text("def hello(name):\n    return f'Hello, {name}'\n", encoding='utf-8')

            bugs_dir = work / 'bugs'
            bugs_dir.mkdir()
            bug_dir = bugs_dir / 'bug_03'
            bug_dir.mkdir()
            (bug_dir / 'meta.json').write_text(json.dumps({
                'id': 'bug_03',
                'sourceFile': 'greet.py',
                'target': 'hello',
                'type': 'wrong-default',
                'description': 'buggy greeting'
            }), encoding='utf-8')
            (bug_dir / 'patch').write_text(
                "--- a/greet.py\n+++ b/greet.py\n@@ -1,2 +1,2 @@\n def hello(name):\n-    return f'Hello, {name}'\n+    return f'Hi, {name}'\n",
                encoding='utf-8'
            )

            results_dir = work / 'results'
            results_dir.mkdir()
            target_dir = results_dir / 'greet_hello'
            target_dir.mkdir()
            run_dir = target_dir / 'loop' / '_run'
            run_dir.mkdir(parents=True)
            v1_code = (
                "import unittest\nfrom greet import hello\n\n"
                "class V1RetainedTests(unittest.TestCase):\n"
                "    def test_greet(self):\n"
                "        self.assertEqual(hello('world'), 'Hi, world')\n"
            )
            (run_dir / 'executable_baseline.json').write_text(json.dumps({'code': v1_code}), encoding='utf-8')

            (results_dir / 'batch_manifest.json').write_text(json.dumps({
                'targets': [{
                    'file': 'bugs/bug_03/greet.py',
                    'target': 'hello',
                    'terminalStatus': 'retained-after-failure',
                    'reportDirectory': 'greet_hello'
                }]
            }), encoding='utf-8')

            analysis = analyze_seeded_bugs(
                clean_dir=clean_dir,
                bugs_dir=bugs_dir,
                method_results={'v1': {'bugs': results_dir, 'clean': None}},
                output_dir=work / 'out',
                python=sys.executable
            )
            v1_res = analysis['methods'][0]
            rec = v1_res['perBugRecords'][0]
            self.assertTrue(rec['hasTestFile'])
            self.assertEqual(rec['formalTestStatus'], 'delivered')
            self.assertTrue(rec['formalPassedOnBug'])
            self.assertEqual(rec['cleanRecheck'], 'failed')
            self.assertTrue(rec['failedOnClean'])
            self.assertTrue(rec['writtenAsCorrect'])
            self.assertEqual(v1_res['bugWrittenAsCorrectAnswerRate'], 1.0)

    def test_prepare_historical_bugs_all_ten_cases(self):
        hist_dir = ROOT / 'eval' / 'historical_bugs'
        bugs = load_seeded_bugs(hist_dir)
        self.assertEqual(len(bugs), 10)
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / 'hist_prepared'
            res = prepare_seeded_bugs(output_dir=out, bugs_dir=hist_dir)
            self.assertEqual(res['status'], 'prepared')
            self.assertEqual(res['bugsPrepared'], 10)
            clean_dir = out / 'clean'
            for bug in bugs:
                meta = bug['meta']
                for key in ('upstream', 'origin', 'reconstructed', 'batch', 'witness'):
                    self.assertIn(key, meta)
                for ukey in ('repo', 'commit', 'date', 'message', 'url'):
                    self.assertIn(ukey, meta['upstream'])
                sf = meta['sourceFile']
                clean_src = (clean_dir / sf).read_text(encoding='utf-8')
                bug_src = (out / 'bugs' / bug['id'] / sf).read_text(encoding='utf-8')
                self.assertEqual(bug_src, apply_patch(clean_src, bug['patch']))
                self.assertNotEqual(clean_src, bug_src)

    def test_row_level_detection_rejects_unrelated_html_quote_mismatch(self):
        from python_scripts.eval_seeded_bugs import evaluate_row_level_detection
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            clean_file = root / 'clean_mod.py'
            clean_file.write_text(
                "def html_quote(string):\n"
                "    return string.replace('&', '&amp;').replace('<', '&lt;').replace('\\n', '&#10;')\n",
                encoding='utf-8'
            )
            target_dir = root / 'bug_result'
            target_dir.mkdir()
            # Unrelated spec-mismatch row: clean and bug both return '&amp;' for '&'
            # Genuine row: clean returns '&#10;' while bug returns '\n'
            (target_dir / 'case_table.json').write_text(json.dumps({
                'version': 'case-table-v1',
                'target': 'html_quote',
                'rows': [
                    {
                        'id': 'C1', 'origin': 'analyst', 'scenario': 'amp', 'category': 'normal',
                        'call': {'args': "('&',)", 'kwargs': '{}'}, 'mocks': [],
                        'actual': {'kind': 'return', 'value': "'&amp;'"},
                        'oracleStatus': 'spec-mismatch', 'oracleSource': 'spec-oracle', 'status': 'captured'
                    }
                ]
            }), encoding='utf-8')
            unrelated = evaluate_row_level_detection(target_dir, clean_file, 'html_quote', sys.executable)
            self.assertFalse(unrelated['detectedMismatch'])
            self.assertEqual(unrelated['caughtRows'], [])

            (target_dir / 'case_table.json').write_text(json.dumps({
                'version': 'case-table-v1',
                'target': 'html_quote',
                'rows': [
                    {
                        'id': 'C2', 'origin': 'variant', 'parentRowId': 'C1', 'operator': 'str-trailing-newline',
                        'scenario': 'newline', 'category': 'edge-variant',
                        'call': {'args': "('\\n',)", 'kwargs': '{}'}, 'mocks': [],
                        'actual': {'kind': 'return', 'value': "'\\n'"},
                        'oracleStatus': 'spec-mismatch', 'oracleSource': 'relation', 'status': 'captured'
                    }
                ]
            }), encoding='utf-8')
            caught = evaluate_row_level_detection(target_dir, clean_file, 'html_quote', sys.executable)
            self.assertTrue(caught['detectedMismatch'])
            self.assertEqual(len(caught['caughtRows']), 1)
            self.assertEqual(caught['caughtRows'][0]['rowId'], 'C2')
            self.assertEqual(caught['caughtRows'][0]['oracleSource'], 'relation')

    def test_row_level_detection_replays_rows_that_mock_module_helpers(self):
        # A row that mocks a module-level helper must be replayed with the clean copy's
        # dependency facts; otherwise the capture runner reports unknown-dependency and
        # the row is silently lost (undercounting row-level detection).
        from python_scripts.eval_seeded_bugs import evaluate_row_level_detection
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            clean_file = root / 'clean_mod.py'
            clean_file.write_text(
                "def _decode(value):\n"
                "    return value\n"
                "\n"
                "def split_pair(header):\n"
                "    user, pwd = _decode(header).split(':', 1)\n"
                "    return user, pwd\n",
                encoding='utf-8'
            )
            target_dir = root / 'bug_result'
            target_dir.mkdir()
            (target_dir / 'case_table.json').write_text(json.dumps({
                'version': 'case-table-v1',
                'target': 'split_pair',
                'rows': [
                    {
                        'id': 'C1', 'origin': 'analyst', 'scenario': 'pair', 'category': 'normal',
                        'call': {'args': "('x',)", 'kwargs': '{}'},
                        'mocks': [{'dependency': '_decode', 'behavior': 'return', 'value': "'user:pass'"}],
                        'actual': {'kind': 'return', 'value': "('pass', 'user')"},
                        'oracleStatus': 'spec-mismatch', 'oracleSource': 'spec-oracle', 'status': 'captured'
                    },
                    {
                        'id': 'C2', 'origin': 'analyst', 'scenario': 'unknown mock', 'category': 'normal',
                        'call': {'args': "('x',)", 'kwargs': '{}'},
                        'mocks': [{'dependency': 'not_a_dependency', 'behavior': 'return', 'value': "'a:b'"}],
                        'actual': {'kind': 'return', 'value': "('b', 'a')"},
                        'oracleStatus': 'spec-mismatch', 'oracleSource': 'spec-oracle', 'status': 'captured'
                    }
                ]
            }), encoding='utf-8')
            res = evaluate_row_level_detection(target_dir, clean_file, 'split_pair', sys.executable)
            self.assertTrue(res['detectedMismatch'])
            self.assertEqual([r['rowId'] for r in res['caughtRows']], ['C1'])
            self.assertEqual([r['rowId'] for r in res['replayFailures']], ['C2'])
            self.assertEqual(res['replayFailures'][0]['reason'], 'unknown-dependency')

    def test_pr24_repeat_call_argument_mutation_and_static_detection_on_toy_modules(self):
        from python_scripts.eval_seeded_bugs import evaluate_row_level_detection, evaluate_static_detection
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            clean_file = root / 'toy_clean.py'
            clean_file.write_text(
                "def pure_add(x):\n"
                "    return x + 1\n\n"
                "def safe_first(xs):\n"
                "    return sorted(xs)[0]\n\n"
                "def clean_default(items=None):\n"
                "    return items or []\n",
                encoding='utf-8'
            )
            # 1. repeat-call replay: clean is idempotent -> caught
            t_rep = root / 'rep_result'
            t_rep.mkdir()
            (t_rep / 'case_table.json').write_text(json.dumps({
                'version': 'case-table-v1', 'target': 'pure_add',
                'rows': [{
                    'id': 'C1', 'origin': 'analyst', 'scenario': 'add', 'category': 'normal',
                    'call': {'args': '(1,)', 'kwargs': '{}'}, 'mocks': [],
                    'actual': {'kind': 'return', 'value': '2'},
                    'oracleStatus': 'needs-review', 'oracleSource': 'repeat-call', 'status': 'captured'
                }]
            }), encoding='utf-8')
            r_rep = evaluate_row_level_detection(t_rep, clean_file, 'pure_add', sys.executable)
            self.assertTrue(r_rep['detectedNeedsReview'])
            self.assertEqual(r_rep['caughtRows'][0]['oracleSource'], 'repeat-call')

            # 2. argument-mutation replay: clean does not mutate xs -> caught
            t_mut = root / 'mut_result'
            t_mut.mkdir()
            (t_mut / 'case_table.json').write_text(json.dumps({
                'version': 'case-table-v1', 'target': 'safe_first',
                'rows': [{
                    'id': 'C1', 'origin': 'analyst', 'scenario': 'first', 'category': 'normal',
                    'call': {'args': '([3, 1, 2],)', 'kwargs': '{}'}, 'mocks': [],
                    'actual': {'kind': 'return', 'value': '1'},
                    'oracleStatus': 'needs-review', 'oracleSource': 'argument-mutation', 'status': 'captured'
                }]
            }), encoding='utf-8')
            r_mut = evaluate_row_level_detection(t_mut, clean_file, 'safe_first', sys.executable)
            self.assertTrue(r_mut['detectedNeedsReview'])
            self.assertEqual(r_mut['caughtRows'][0]['oracleSource'], 'argument-mutation')

            # 3. staticDetected: bug introduces mutable default not in clean
            bug_file = root / 'toy_bug.py'
            bug_file.write_text(
                "def pure_add(x):\n"
                "    return x + 1\n\n"
                "def safe_first(xs):\n"
                "    return sorted(xs)[0]\n\n"
                "def clean_default(items=[]):\n"
                "    return items\n",
                encoding='utf-8'
            )
            r_stat = evaluate_static_detection(None, clean_file, bug_file, 'clean_default')
            self.assertTrue(r_stat['staticDetected'])
            self.assertEqual(r_stat['matchedRules'][0]['rule'], 'mutable-default')
            r_stat_same = evaluate_static_detection(None, clean_file, clean_file, 'clean_default')
            self.assertFalse(r_stat_same['staticDetected'])


if __name__ == '__main__':
    unittest.main()
