"""Unit tests for python_scripts/case_variants.py (PR #22 Stage 1)."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python_scripts'))

from case_variants import REQUEST_VERSION, REPORT_VERSION, generate_variants  # noqa: E402
from case_row_validator import validate_request  # noqa: E402


def _req(rows, parameters=None, branches=None, first_index=10, limit=50):
    return {
        'version': REQUEST_VERSION,
        'rows': rows,
        'facts': {
            'parameters': parameters or [],
            'branches': branches or [],
        },
        'firstIndex': first_index,
        'limit': limit,
    }


def _row(row_id, args, kwargs='{}', status='proposed'):
    return {'id': row_id, 'status': status, 'args': args, 'kwargs': kwargs, 'mocks': []}


class TestCaseVariants(unittest.TestCase):

    def test_string_operators(self):
        res = generate_variants(_req([_row('C1', "('aS:k',)")]))
        by_op = {v['operator']: v for v in res['variants']}
        self.assertEqual(by_op['str-trailing-newline']['args'], "('aS:k\\n',)")
        self.assertEqual(by_op['str-whitespace-wrap']['args'], "(' aS:k ',)")
        self.assertEqual(by_op['str-swapcase']['args'], "('As:K',)")
        self.assertEqual(by_op['str-upper']['args'], "('AS:K',)")
        self.assertEqual(by_op['str-lower']['args'], "('as:k',)")
        self.assertEqual(by_op['str-non-ascii-casefold']['args'], "('a\u017f:k',)")
        self.assertEqual(by_op['str-empty']['args'], "('',)")
        self.assertEqual(by_op['str-mixed-separator']['args'], "('aS-k',)")
        self.assertEqual(by_op['arg-none']['args'], '(None,)')
        for v in res['variants']:
            self.assertEqual(v['origin'], 'variant')
            self.assertEqual(v['category'], 'edge-variant')
            self.assertEqual(v['parentRowId'], 'C1')

    def test_kelvin_casefold_when_no_s(self):
        res = generate_variants(_req([_row('C1', "('ok',)")]))
        by_op = {v['operator']: v for v in res['variants']}
        self.assertEqual(by_op['str-non-ascii-casefold']['args'], "('o\u212a',)")

    def test_bytes_to_bytearray_and_validator_accepts_it(self):
        res = generate_variants(_req([_row('C1', "(b'abc',)")]))
        by_op = {v['operator']: v for v in res['variants']}
        self.assertEqual(by_op['bytes-to-bytearray']['args'], "(bytearray(b'abc'),)")
        source = 'def touni(s):\n    return str(s)\n'
        verdict = validate_request({
            'version': 'case-row-validation-request-v1',
            'source': source,
            'target': 'touni',
            'dependencies': [],
            'rows': [{'id': 'C10', 'args': by_op['bytes-to-bytearray']['args'], 'kwargs': '{}', 'mocks': []}],
        })
        self.assertTrue(verdict['results'][0]['valid'])

    def test_number_branch_constants_int_and_float(self):
        res_int = generate_variants(_req(
            [_row('C1', '(5,)')],
            parameters=[{'name': 'x', 'kind': 'positional_or_keyword', 'annotation': 'int', 'default': None}],
            branches=[{'line': 2, 'kind': 'if', 'condition': 'x >= 10'}],
        ))
        int_ops = {v['operator']: v['args'] for v in res_int['variants']}
        self.assertEqual(int_ops['num-branch-minus-one'], '(9,)')
        self.assertEqual(int_ops['num-branch-exact'], '(10,)')
        self.assertEqual(int_ops['num-branch-plus-one'], '(11,)')
        self.assertEqual(int_ops['num-zero'], '(0,)')
        self.assertEqual(int_ops['num-minus-one'], '(-1,)')

        res_flt = generate_variants(_req(
            [_row('C1', '(20.0,)')],
            parameters=[{'name': 'bmi', 'kind': 'positional_or_keyword', 'annotation': 'float', 'default': None}],
            branches=[{'line': 2, 'kind': 'if', 'condition': 'bmi < 18.5'}],
        ))
        flt_ops = {v['operator']: v['args'] for v in res_flt['variants']}
        self.assertAlmostEqual(eval(flt_ops['num-branch-minus-one'])[0], 18.5 - 18.5 * 1e-9, places=12)
        self.assertAlmostEqual(eval(flt_ops['num-branch-exact'])[0], 18.5, places=12)
        self.assertAlmostEqual(eval(flt_ops['num-branch-plus-one'])[0], 18.5 + 18.5 * 1e-9, places=12)

    def test_kwarg_explicit_default_and_flip_bool(self):
        res = generate_variants(_req(
            [_row('C1', '(1,)')],
            parameters=[
                {'name': 'val', 'kind': 'positional_or_keyword', 'annotation': None, 'default': None},
                {'name': 'r_ve', 'kind': 'keyword_only', 'annotation': 'bool', 'default': 'True'},
            ],
        ))
        by_op = {v['operator']: v for v in res['variants']}
        self.assertEqual(by_op['kwarg-explicit-default']['kwargs'], "{'r_ve': True}")
        self.assertEqual(by_op['kwarg-flip-bool']['kwargs'], "{'r_ve': False}")

    def test_deduplication_and_limit_16_with_parameter_rotation(self):
        res = generate_variants(_req(
            [
                _row('C1', "('aS:k', 'xy:z')"),
                _row('C2', "('aS:k\\n', 'xy:z')"),  # already exists, must be deduplicated
            ],
            parameters=[
                {'name': 'a', 'kind': 'positional_or_keyword', 'annotation': 'str', 'default': None},
                {'name': 'b', 'kind': 'positional_or_keyword', 'annotation': 'str', 'default': None},
            ],
            limit=16,
        ))
        variants = res['variants']
        self.assertEqual(len(variants), 16)
        self.assertFalse(any(v['args'] == "('aS:k\\n', 'xy:z')" for v in variants))
        # Must cover both positional parameters via round-robin
        pos0_mutated = any(v['scenario'].endswith('(a)') for v in variants)
        pos1_mutated = any(v['scenario'].endswith('(b)') for v in variants)
        self.assertTrue(pos0_mutated and pos1_mutated)

    def test_needs_setup_rows_are_skipped(self):
        res = generate_variants(_req([{'id': 'C1', 'status': 'proposed', 'needsSetup': 'db conn', 'mocks': []}]))
        self.assertEqual(res['variants'], [])

    def test_cli_roundtrip(self):
        payload = json.dumps(_req([_row('C1', "('abc',)")], limit=4))
        proc = subprocess.run(
            [sys.executable, '-B', str(ROOT / 'python_scripts' / 'case_variants.py')],
            input=payload, text=True, capture_output=True, check=True,
        )
        out = json.loads(proc.stdout)
        self.assertEqual(out['version'], REPORT_VERSION)
        self.assertEqual(len(out['variants']), 4)

    def test_literal_whitelist_consistent_across_variants_validator_and_runner(self):
        import ast
        import math
        from case_variants import safe_eval_literal
        from case_row_validator import _eval_literal_node as val_eval
        from case_capture_runner import _eval_literal_node as run_eval

        def eval_all(expr):
            node = ast.parse(expr, mode='eval').body
            return safe_eval_literal(expr), val_eval(node), run_eval(node)

        # iter(<list|tuple>) produces a fresh iterator on each evaluation
        a, b, c = eval_all("iter([1, 2, 3])")
        self.assertEqual(list(a), [1, 2, 3])
        self.assertEqual(list(b), [1, 2, 3])
        self.assertEqual(list(c), [1, 2, 3])
        # Calling again yields a fresh unexhausted iterator
        self.assertEqual(list(safe_eval_literal("iter((4, 5))")), [4, 5])
        self.assertEqual(list(safe_eval_literal("iter((4, 5))")), [4, 5])

        # Special floats
        for expr, pred in [
            ("float('nan')", math.isnan),
            ("float('inf')", lambda x: math.isinf(x) and x > 0),
            ("float('-inf')", lambda x: math.isinf(x) and x < 0),
        ]:
            v1, v2, v3 = eval_all(expr)
            self.assertTrue(pred(v1) and pred(v2) and pred(v3), expr)

        # Rejected calls must fail consistently in all 3 evaluators
        for bad in ["iter('abc')", "iter(123)", "float('1.5')", "float(1)", "int('1')", "len([1])", "__import__('os')"]:
            node = ast.parse(bad, mode='eval').body
            with self.assertRaises(ValueError, msg=bad):
                safe_eval_literal(bad)
            with self.assertRaises(ValueError, msg=bad):
                val_eval(node)
            with self.assertRaises(ValueError, msg=bad):
                run_eval(node)

    def test_extended_operators_positive_and_negative_and_limit_24(self):
        # Lists/tuples/sets/dicts (E07, E08, E09, E12, E13)
        res_list = generate_variants({**_req([_row('C1', "([1, 2],)")], limit=24), 'extendedVariants': True})
        ops_list = {v['operator']: v['args'] for v in res_list['variants']}
        self.assertEqual(ops_list.get('seq-empty'), '([],)')
        self.assertEqual(ops_list.get('seq-single'), '([1],)')
        self.assertEqual(ops_list.get('list-to-iterator'), '(iter([1, 2]),)')
        self.assertEqual(ops_list.get('list-to-tuple'), '((1, 2),)')
        self.assertEqual(ops_list.get('seq-duplicate'), '([1, 1, 2],)')
        self.assertEqual(ops_list.get('seq-reverse'), '([2, 1],)')
        self.assertNotIn('tuple-to-list', ops_list)
        self.assertNotIn('dict-drop-key', ops_list)

        res_tuple = generate_variants({**_req([_row('C1', "((10, 20),)")], limit=24), 'extendedVariants': True})
        ops_tuple = {v['operator']: v['args'] for v in res_tuple['variants']}
        self.assertEqual(ops_tuple.get('tuple-to-list'), '([10, 20],)')
        self.assertNotIn('list-to-tuple', ops_tuple)

        res_dict = generate_variants({**_req([_row('C1', "({'b': 2, 'a': 1},)")], limit=24), 'extendedVariants': True})
        ops_dict = {v['operator']: v['args'] for v in res_dict['variants']}
        self.assertEqual(ops_dict.get('seq-empty'), '({},)')
        self.assertEqual(ops_dict.get('seq-single'), "({'a': 1},)")
        self.assertEqual(ops_dict.get('dict-drop-key'), "({'b': 2},)")

        # Numbers & bool (E10, E11)
        res_int = generate_variants({**_req([_row('C1', "(5,)")], limit=24), 'extendedVariants': True})
        ops_int = {v['operator']: v['args'] for v in res_int['variants']}
        self.assertEqual(ops_int.get('num-int-to-float'), '(5.0,)')
        self.assertEqual(ops_int.get('num-negate'), '(-5,)')
        self.assertEqual(ops_int.get('num-large'), '(1000000000000000000,)')
        self.assertNotIn('float-nan', ops_int)
        self.assertNotIn('bool-as-int', ops_int)

        res_float = generate_variants({**_req([_row('C1', "(1.5,)")], limit=24), 'extendedVariants': True})
        ops_float = {v['operator']: v['args'] for v in res_float['variants']}
        self.assertEqual(ops_float.get('float-nan'), "(float('nan'),)")
        self.assertEqual(ops_float.get('float-inf'), "(float('inf'),)")
        self.assertNotIn('num-int-to-float', ops_float)

        res_bool = generate_variants({**_req([_row('C1', "(True,)")], limit=24), 'extendedVariants': True})
        ops_bool = {v['operator']: v['args'] for v in res_bool['variants']}
        self.assertEqual(ops_bool.get('bool-as-int'), '(1,)')
        self.assertNotIn('num-int-to-float', ops_bool)

        # ASCII str <-> bytes (E14)
        res_str = generate_variants({**_req([_row('C1', "('abc',)")], limit=24), 'extendedVariants': True})
        ops_str = {v['operator']: v['args'] for v in res_str['variants']}
        self.assertEqual(ops_str.get('str-to-bytes'), "(b'abc',)")
        self.assertNotIn('bytes-to-str', ops_str)

        res_non_ascii = generate_variants({**_req([_row('C1', "('中文',)")], limit=24), 'extendedVariants': True})
        ops_non_ascii = {v['operator'] for v in res_non_ascii['variants']}
        self.assertNotIn('str-to-bytes', ops_non_ascii)

        res_bytes = generate_variants({**_req([_row('C1', "(b'hi',)")], limit=24), 'extendedVariants': True})
        ops_bytes = {v['operator']: v['args'] for v in res_bytes['variants']}
        self.assertEqual(ops_bytes.get('bytes-to-str'), "('hi',)")

        # Existing PR #22 order unchanged when extendedVariants=False
        res_base = generate_variants(_req([_row('C1', "([1, 2],)")]))
        self.assertNotIn('seq-empty', {v['operator'] for v in res_base['variants']})


if __name__ == '__main__':
    unittest.main()
