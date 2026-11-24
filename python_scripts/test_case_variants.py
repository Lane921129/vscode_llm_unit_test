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


if __name__ == '__main__':
    unittest.main()
