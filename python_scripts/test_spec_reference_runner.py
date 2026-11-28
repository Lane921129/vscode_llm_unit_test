import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from spec_reference_runner import REQUEST_VERSION, run_batch, validate_code, parameter_contract
from case_oracle_compare import reference_consensus


class SpecReferenceTests(unittest.TestCase):
    def test_reference_consensus_uses_existing_typed_values_and_representation_policy(self):
        actual = {'kind': 'return', 'value': '10'}
        def consensus(values):
            return reference_consensus({'actual': actual, 'results': [{'status': 'return', 'value': value} for value in values]})
        self.assertEqual(consensus(['10', '10', '10'])['classification'], 'spec-matched')
        self.assertEqual(consensus(['11', '11'])['classification'], 'escalate')
        self.assertEqual(consensus(['10', '11', '10'])['classification'], 'spec-ambiguous')
        representation = consensus(['10', "'10'", '10.0'])
        self.assertEqual(representation['classification'], 'spec-matched')
        self.assertTrue(representation['representationOnly'])
        # Pairwise checking does not assume representation equivalence is transitive.
        self.assertEqual(consensus(['10', "'10'", "'10.0'"])['classification'], 'spec-ambiguous')
        for status in ['silent', 'error']:
            self.assertEqual(reference_consensus({'actual': actual, 'results': [{'status': 'return', 'value': '10'}, {'status': status}]})['classification'], 'spec-ambiguous')
        self.assertEqual(consensus(['10'])['classification'], 'spec-ambiguous')

    def test_forbidden_capabilities_and_reflection_are_rejected_before_execution(self):
        snippets = [
            'import os\ndef reference(x): return os.getcwd()',
            'from sys import modules\ndef reference(x): return modules',
            'from math import *\ndef reference(x): return x',
            'def reference(x): return open(x)',
            'def reference(x): return eval(x)',
            'def reference(x): return exec(x)',
            'def reference(x): return compile(x,"x","exec")',
            'def reference(x): return __import__(x)',
            'def reference(x): return globals()',
            'def reference(x): return getattr(x,"__class__")',
            'def reference(x): return x.__class__.__mro__',
            'def reference(x): return x.gi_frame',
            'def reference(x): return "{0.__class__}".format(x)',
            'def reference(SpecSilent): return 1',
            'def reference(x):\n    SpecSilent = ValueError\n    return x',
            'def reference(x):\n    global outside\n    return x',
            'class C: pass\ndef reference(x): return x',
            '@print\ndef reference(x): return x',
        ]
        for code in snippets:
            with self.subTest(code=code):
                self.assertFalse(validate_code(code)['valid'])
        self.assertFalse(validate_code('def reference(')['valid'])
        self.assertFalse(validate_code('def reference(x):\n    break')['valid'])

    def test_invalid_input_is_not_a_reference_value_error_or_a_successful_execution(self):
        result = self.batch('def reference(x):\n    return x', [{'id': 'C1', 'args': '(some_function(),)', 'kwargs': '{}'}])
        self.assertEqual(result['rows'][0]['results'][0], {'sample': 1, 'status': 'error', 'reason': 'inputs-not-literal'})

    def test_all_approved_modules_and_safe_computation_are_usable(self):
        code = ('import math, re, decimal, fractions, datetime, string, itertools, functools, collections\n'
                'from math import sqrt as root\n'
                'def reference(_x):\n'
                '    return (root(_x), bool(re.fullmatch("a+", "aa")), str(decimal.Decimal("1.5")), '
                'str(fractions.Fraction(1, 2)), datetime.date(2020,1,2).isoformat(), string.digits[:2], '
                'list(itertools.islice(itertools.count(1),2)), functools.reduce(lambda a,b:a+b,[1,2]), dict(collections.Counter("aa")))\n')
        result = self.batch(code, [{'id': 'C1', 'args': '(4,)', 'kwargs': '{}'}])
        self.assertEqual(result['validations'][0]['valid'], True)
        row = result['rows'][0]['results'][0]
        self.assertEqual(row['status'], 'return', row)
        self.assertIn("'2020-01-02'", row['value'])
        self.assertIn("{'a': 2}", row['value'])

    def test_silent_and_real_exception_are_distinct_from_reference_errors(self):
        result = run_batch({'version': REQUEST_VERSION, 'samples': [
            {'index': 1, 'code': 'def reference(x):\n    raise SpecSilent()'},
            {'index': 2, 'code': 'def reference(x):\n    return 1/x'},
            {'index': 3, 'code': 'def reference(x):\n    return missing_name'},
        ], 'rows': [{'id': 'C1', 'args': '(0,)', 'kwargs': '{}'}]})
        self.assertEqual([r['status'] for r in result['rows'][0]['results']], ['silent', 'raise', 'error'])
        self.assertEqual(result['rows'][0]['results'][1]['value'], 'ZeroDivisionError')

    def test_two_second_timeout_is_not_an_application_exception(self):
        result = self.batch('def reference(x):\n    while True:\n        pass', [{'id': 'C1', 'args': '(1,)', 'kwargs': '{}'}])
        self.assertEqual(result['rows'][0]['results'][0], {'sample': 1, 'status': 'error', 'reason': 'row-timeout'})

    def test_cooperative_phase_timeout_does_not_renew_allowance_or_invent_results(self):
        clock = iter([0, 1, 1, 1, 1])
        result = run_batch({'version': REQUEST_VERSION, 'phaseTimeoutSeconds': .5,
            'samples': [{'index': 1, 'code': 'def reference(x):\n    return x'}],
            'rows': [{'id': 'C1', 'args': '(1,)', 'kwargs': '{}'}, {'id': 'C2', 'args': '(2,)', 'kwargs': '{}'}]}, now=lambda: next(clock))
        self.assertEqual(result['execution']['status'], 'partial')
        self.assertEqual([r['results'][0]['reason'] for r in result['rows']], ['phase-timeout', 'phase-timeout'])
        for limit in (0, -1, 121, float('inf'), True):
            self.assertEqual(run_batch({'version': REQUEST_VERSION, 'phaseTimeoutSeconds': limit})['error'], 'invalid-limits')

    def test_fresh_interpreter_per_input_and_generator_materialization(self):
        code = 'def reference(x, values=[]):\n    values.append(x)\n    yield from values\n'
        result = self.batch(code, [{'id': 'C1', 'args': '(2,)', 'kwargs': '{}'}, {'id': 'C2', 'args': '(3,)', 'kwargs': '{}'}])
        self.assertEqual([r['results'][0]['value'] for r in result['rows']], ['[2]', '[3]'])
        excessive = self.batch('def reference(x):\n    yield from range(1001)', [{'id': 'C1', 'args': '(1,)', 'kwargs': '{}'}])
        self.assertEqual(excessive['rows'][0]['results'][0]['status'], 'error')

    def test_contract_strips_annotations_and_nonliteral_default_code(self):
        parameters = [{'name': 'x', 'kind': 'positional_only', 'default': None, 'annotation': 'BODY_ANNOTATION'},
            {'name': 'limit', 'kind': 'positional_or_keyword', 'default': 'private_factory(BODY_MARKER)'},
            {'name': 'flag', 'kind': 'keyword_only', 'default': 'True'}]
        contract = parameter_contract(parameters)
        self.assertEqual(contract['signature'], 'reference(x, /, limit=None, *, flag=True)')
        self.assertNotIn('BODY_', json.dumps({k: contract[k] for k in ['signature', 'defaults', 'unknownDefaults']}))
        self.assertEqual(contract['unknownDefaults'], ['limit'])
        code = 'def reference(x, /, limit=None, *, flag=True):\n    return x'
        self.assertTrue(validate_code(code, parameters)['valid'])
        self.assertFalse(validate_code('def reference(other): return other', parameters)['valid'])
        result = self.batch(code, [{'id': 'C1', 'args': '(2,)', 'kwargs': '{}'}], parameters)
        self.assertEqual(result['rows'][0]['results'][0]['status'], 'silent')
        cls = parameter_contract([{'name': 'cls', 'kind': 'positional_or_keyword', 'default': None}, parameters[0]], 'class')
        self.assertEqual(cls['signature'], 'reference(x, /)')

    def test_unsafe_module_members_cannot_reach_original_module_or_runtime(self):
        code = 'import fractions\ndef reference(x):\n    return fractions.sys.version'
        result = self.batch(code, [{'id': 'C1', 'args': '(1,)', 'kwargs': '{}'}])
        self.assertEqual(result['rows'][0]['results'][0]['status'], 'error')
        self.assertFalse(result['validations'][0]['valid'])
        self.assertEqual(result['rows'][0]['results'][0]['reason'], 'attribute-forbidden')
        self.assertFalse(validate_code('from string import Formatter\ndef reference(x): return x')['valid'])

    def test_cli_uses_no_target_file_and_never_executes_invalid_code(self):
        with tempfile.TemporaryDirectory() as directory:
            forbidden = Path(directory) / 'should-not-exist'
            code = f'def reference(x):\n    return open({str(forbidden)!r}, "w")'
            request = {'version': REQUEST_VERSION, 'samples': [{'index': 1, 'code': code}],
                'rows': [{'id': 'C1', 'args': '(1,)', 'kwargs': '{}'}], 'file': 'NEVER_READ_TARGET_SOURCE.py', 'actual': 'NEVER_USE_ACTUAL'}
            run = subprocess.run([sys.executable, '-B', str(Path(__file__).with_name('spec_reference_runner.py'))], input=json.dumps(request),
                text=True, encoding='utf-8', capture_output=True, timeout=10)
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertFalse(json.loads(run.stdout)['validations'][0]['valid'])
            self.assertFalse(forbidden.exists())

    @staticmethod
    def batch(code, rows, parameters=None):
        return run_batch({'version': REQUEST_VERSION, 'samples': [{'index': 1, 'code': code}], 'rows': rows,
            **({'parameters': parameters} if parameters is not None else {})})


if __name__ == '__main__':
    unittest.main()
