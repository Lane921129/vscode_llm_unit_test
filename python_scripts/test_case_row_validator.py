"""case-table-v1 rows are checked against the AST signature and dependency list, one row at a time."""
import io
import json
import unittest

import os as _os
import sys as _sys

# Make sibling scripts importable when this module runs alone (test:related), like the other test modules.
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from case_row_validator import REPORT_VERSION, REQUEST_VERSION, main, target_signature, validate_request

SOURCE = '''
import sqlite3

def bmi(weight, height, *, unit="metric"):
    return weight / (height / 100) ** 2

def only_positional(a, b=2, /, c=3):
    return a + b + c

def flexible(*args, **kwargs):
    return args, kwargs

class Garage:
    def find(self, vehicle_id, strict=False):
        return db.fetchone(vehicle_id)

    @staticmethod
    def normalize(plate):
        return plate.upper()

    @classmethod
    def build(cls, name):
        return cls()

    class Spot:
        def reserve(self, slot):
            return slot

def bmi(weight, height):
    return weight / height
'''


def request(target, rows, dependencies=('db.fetchone',), source=SOURCE):
    return {'version': REQUEST_VERSION, 'source': source, 'target': target,
            'dependencies': list(dependencies), 'rows': rows}


def row(row_id='C1', args='()', kwargs='{}', mocks=None):
    return {'id': row_id, 'args': args, 'kwargs': kwargs, 'mocks': mocks or []}


def verdicts(target, rows, **kwargs):
    report = validate_request(request(target, rows, **kwargs))
    assert report['version'] == REPORT_VERSION, report
    return [(item['id'], item['valid'], item.get('reason')) for item in report['results']]


class SignatureBindingTests(unittest.TestCase):
    def test_last_definition_wins_like_python(self):
        self.assertEqual(str(target_signature(SOURCE, 'bmi')), '(weight, height)')

    def test_args_and_kwargs_must_bind_to_the_signature(self):
        self.assertEqual(verdicts('bmi', [
            row('C1', '(70, 175)'),
            row('C2', '(70,)', "{'height': 175}"),
            row('C3', '(70, 175, 1)'),
            row('C4', '(70,)'),
            row('C5', '(70, 175)', "{'unit': 'imperial'}"),
            row('C6', '(70,)', "{'weight': 1, 'height': 2}"),
        ]), [('C1', True, None), ('C2', True, None), ('C3', False, 'signature-mismatch'),
             ('C4', False, 'signature-mismatch'), ('C5', False, 'signature-mismatch'),
             ('C6', False, 'signature-mismatch')])

    def test_positional_only_keyword_only_and_variadic_parameters(self):
        self.assertEqual(verdicts('only_positional', [
            row('C1', '(1,)'), row('C2', '(1, 2, 3)'), row('C3', '()', "{'a': 1}"), row('C4', '(1,)', "{'c': 9}"),
        ]), [('C1', True, None), ('C2', True, None), ('C3', False, 'signature-mismatch'), ('C4', True, None)])
        self.assertEqual(verdicts('flexible', [row('C1', '(1, 2, 3)', "{'any': None}")]), [('C1', True, None)])
        keyword_only = SOURCE.replace('def bmi(weight, height):\n    return weight / height\n', '')
        self.assertEqual(verdicts('bmi', [row('C1', '(70, 175)', "{'unit': 'imperial'}"), row('C2', '(70, 175, "x")')],
                                  source=keyword_only),
                         [('C1', True, None), ('C2', False, 'signature-mismatch')])

    def test_methods_drop_self_and_cls_but_not_for_staticmethods(self):
        self.assertEqual(str(target_signature(SOURCE, 'Garage.find')), '(vehicle_id, strict=None)')
        self.assertEqual(str(target_signature(SOURCE, 'Garage.normalize')), '(plate)')
        self.assertEqual(str(target_signature(SOURCE, 'Garage.build')), '(name)')
        self.assertEqual(str(target_signature(SOURCE, 'Garage.Spot.reserve')), '(slot)')
        self.assertEqual(verdicts('Garage.find', [row('C1', '(7,)'), row('C2', '(None, 7)', "{'strict': True}")]),
                         [('C1', True, None), ('C2', False, 'signature-mismatch')])

    def test_signature_is_built_without_running_the_module(self):
        hostile = 'raise SystemExit("module body ran")\n\ndef target(x=print("default ran")):\n    open("x", "w")\n'
        self.assertEqual(str(target_signature(hostile, 'target')), '(x=None)')
        self.assertEqual(verdicts('target', [row('C1', '()')], source=hostile), [('C1', True, None)])


class LiteralTests(unittest.TestCase):
    def test_args_must_be_literal_and_kwargs_a_string_keyed_dict(self):
        self.assertEqual(verdicts('bmi', [
            row('C2', '(make_weight(), 175)'), row('C3', '(70, 175)', '[1]'),
            row('C4', '(70, 175)', '{1: 2}'), row('C5', '(70, 175)', 'dict(a=1)'), row('C6', 'x' * 20001),
            row('C7', 'weight'),
        ]), [('C2', False, 'args-not-literal'), ('C3', False, 'kwargs-not-dict'),
             ('C4', False, 'kwargs-not-dict'), ('C5', False, 'kwargs-not-literal'), ('C6', False, 'args-too-long'),
             ('C7', False, 'args-not-literal')])

    def test_literal_containers_and_special_values_are_accepted(self):
        self.assertEqual(verdicts('flexible', [row('C1', "(-1.5, 'é', b'x', None, (1, [2]), {'k': {1, 2}})")]),
                         [('C1', True, None)])


class ArgsNormalizationTests(unittest.TestCase):
    def results(self, target, rows):
        return validate_request(request(target, rows))['results']

    def test_parenthesized_single_value_is_wrapped_and_binds(self):
        self.assertEqual(self.results('Garage.normalize', [row('C1', '(70)')]), [
            {'id': 'C1', 'valid': True, 'normalizedArgs': '(70,)', 'normalizations': ['args-wrapped-single']}])

    def test_bare_scalar_and_list_are_wrapped_too(self):
        self.assertEqual(self.results('Garage.normalize', [row('C1', '70'), row('C2', '[1,2]'), row('C3', "'ABC-123'")]), [
            {'id': 'C1', 'valid': True, 'normalizedArgs': '(70,)', 'normalizations': ['args-wrapped-single']},
            {'id': 'C2', 'valid': True, 'normalizedArgs': '([1, 2],)', 'normalizations': ['args-wrapped-single']},
            {'id': 'C3', 'valid': True, 'normalizedArgs': "('ABC-123',)", 'normalizations': ['args-wrapped-single']}])

    def test_tuples_are_left_untouched(self):
        self.assertEqual(self.results('Garage.normalize', [row('C1', '(70,)'), row('C2', '((1, 2),)')]),
                         [{'id': 'C1', 'valid': True}, {'id': 'C2', 'valid': True}])

    def test_wrapped_args_that_still_do_not_bind_are_rejected(self):
        self.assertEqual(verdicts('bmi', [row('C1', '(70)'), row('C2', '[70, 175]')]),
                         [('C1', False, 'signature-mismatch'), ('C2', False, 'signature-mismatch')])
        self.assertNotIn('normalizedArgs', self.results('bmi', [row('C1', '(70)')])[0])


class DecoratedTargetTests(unittest.TestCase):
    DECORATED = '''
import functools

def validator(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs)
    return wrapper

@validator
def iban(value, /):
    return value

@functools.lru_cache(maxsize=8)
def cached(n):
    return n

def plain(x):
    return x

class Box:
    @staticmethod
    def make(x):
        return x

    @classmethod
    def build(cls, x):
        return cls()

    @validator
    def check(self, x):
        return x
'''

    def report(self, target, rows=None):
        return validate_request(request(target, rows or [row('C1', '(1,)')], source=self.DECORATED))

    def test_decorated_targets_are_flagged_and_still_checked_against_the_def(self):
        for target in ('iban', 'cached', 'Box.check'):
            with self.subTest(target=target):
                report = self.report(target, [row('C1', '(1,)'), row('C2', '(1, 2)')])
                self.assertIs(report['decorated'], True)
                self.assertEqual([item['valid'] for item in report['results']], [True, False])
        self.assertNotIn('validator', json.dumps(self.report('iban')), 'decorator names are not reported')

    def test_plain_static_and_class_methods_are_not_flagged(self):
        for target in ('plain', 'Box.make', 'Box.build'):
            with self.subTest(target=target):
                self.assertIs(self.report(target)['decorated'], False)


class DependencyTests(unittest.TestCase):
    def test_mocks_may_only_name_dependencies_from_the_ast_list(self):
        self.assertEqual(verdicts('Garage.find', [
            row('C1', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'return', 'value': 'None'}]),
            row('C2', '(1,)', mocks=[{'dependency': 'db.execute', 'behavior': 'return', 'value': 'None'}]),
            row('C3', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'raise', 'value': 'sqlite3.Error'}]),
        ]), [('C1', True, None), ('C2', False, 'unknown-dependency'), ('C3', True, None)])
        self.assertEqual(verdicts('Garage.find', [
            row('C1', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'return', 'value': 'None'}])
        ], dependencies=()), [('C1', False, 'unknown-dependency')])

    def test_mock_values_must_be_literals_and_raised_names_must_be_dotted_names(self):
        self.assertEqual(verdicts('Garage.find', [
            row('C1', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'return', 'value': 'Vehicle()'}]),
            row('C2', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'raise', 'value': 'ValueError("x")'}]),
            row('C3', '(1,)', mocks=[{'dependency': 'db.fetchone', 'behavior': 'patch', 'value': 'None'}]),
        ]), [('C1', False, 'mock-value-not-literal'), ('C2', False, 'mock-exception-invalid'), ('C3', False, 'invalid-row')])


class ChainGlueNormalizationTests(unittest.TestCase):
    dependencies = ('_connect', 'conn.cursor', 'cur.fetchone')

    def check(self, mocks, args='(1,)', **fields):
        item = row(args=args, mocks=mocks)
        item.update(fields)
        return validate_request(request('Garage.find', [item], dependencies=self.dependencies))['results'][0]

    def test_chain_glue_is_dropped_and_terminal_mock_preserved_without_mutation(self):
        mocks = [dict(dependency='_connect', behavior='return', value=' conn '),
                 dict(dependency='conn.cursor', behavior='return', value='cur'),
                 dict(dependency='cur.fetchone', behavior='return', value='(1,)')]
        original = json.loads(json.dumps(mocks))
        result = self.check(mocks)
        self.assertEqual(result, {'id': 'C1', 'valid': True, 'normalizedMocks': [mocks[2]],
                                  'normalizations': ['chain-glue-mock-dropped']})
        self.assertEqual(mocks, original)
        self.assertEqual(self.check(result['normalizedMocks']), {'id': 'C1', 'valid': True})

    def test_a_terminal_object_name_without_an_ast_prefix_is_still_rejected(self):
        self.assertEqual(self.check([dict(dependency='cur.fetchone', behavior='return', value='row')])['reason'],
                         'mock-value-not-literal')

    def test_none_true_and_false_are_never_glue_even_with_matching_prefixes(self):
        for value in ('None', 'True', 'False'):
            mocks = [dict(dependency='x', behavior='return', value=value)]
            report = validate_request(request('Garage.find', [row(args='(1,)', mocks=mocks)],
                                              dependencies=('x', value + '.child')))
            self.assertEqual(report['results'], [{'id': 'C1', 'valid': True}])

    def test_only_a_single_ascii_identifier_with_a_dot_prefix_can_be_glue(self):
        for value in ('missing', 'connection', 'conn.cursor', 'conn()', '連線'):
            with self.subTest(value=value):
                self.assertEqual(self.check([dict(dependency='_connect', behavior='return', value=value)])['reason'],
                                 'mock-value-not-literal')
        report = validate_request(request('Garage.find', [row(args='(1,)', mocks=[
            dict(dependency='_connect', behavior='return', value='conn')])], dependencies=('_connect', 'connection.cursor')))
        self.assertEqual(report['results'][0]['reason'], 'mock-value-not-literal')

    def test_raise_and_quoted_literals_keep_original_validation(self):
        for behavior, value in [('raise', 'conn'), ('return', "'conn'")]:
            self.assertEqual(self.check([dict(dependency='_connect', behavior=behavior, value=value)]), {'id': 'C1', 'valid': True})

    def test_remaining_invalid_mock_rejects_row_without_partial_normalization(self):
        mocks = [dict(dependency='_connect', behavior='return', value='conn'),
                 dict(dependency='unknown', behavior='return', value='1')]
        result = self.check(mocks)
        self.assertEqual(result['reason'], 'unknown-dependency')
        self.assertNotIn('normalizedMocks', result)

    def test_args_and_glue_normalizations_compose_and_empty_mocks_are_reported(self):
        result = self.check([dict(dependency='_connect', behavior='return', value='conn')], args='1')
        self.assertEqual(result, {'id': 'C1', 'valid': True, 'normalizedArgs': '(1,)', 'normalizedMocks': [],
                                 'normalizations': ['args-wrapped-single', 'chain-glue-mock-dropped']})
        result = self.check([dict(dependency='_connect', behavior='return', value='conn')], needsSetup='connection fixture')
        self.assertEqual(result['normalizedMocks'], [])
        self.assertNotIn('normalizedArgs', result)


class RowIsolationTests(unittest.TestCase):
    def test_one_bad_row_never_changes_the_verdict_of_the_others(self):
        good = row('C1', '(70, 175)')
        alone = verdicts('bmi', [good])
        mixed = verdicts('bmi', [row('C0', 'oops('), good, 'not a row', {'id': 'C3', 'args': 5}, row('C4', '(1, 2)')])
        self.assertEqual(alone, [('C1', True, None)])
        self.assertEqual(mixed, [('C0', False, 'args-not-literal'), ('C1', True, None), (None, False, 'invalid-row'),
                                 ('C3', False, 'invalid-row'), ('C4', True, None)])

    def test_needs_setup_rows_skip_binding_but_still_check_mocks(self):
        self.assertEqual(verdicts('Garage.find', [
            {'id': 'C1', 'needsSetup': '已連線的 sqlite3 Connection', 'mocks': []},
            {'id': 'C2', 'needsSetup': '已連線的 sqlite3 Connection',
             'mocks': [{'dependency': 'cursor.execute', 'behavior': 'return', 'value': 'None'}]},
            {'id': 'C3', 'needsSetup': '   ', 'mocks': []},
        ]), [('C1', True, None), ('C2', False, 'unknown-dependency'), ('C3', False, 'invalid-row')])


class RequestTests(unittest.TestCase):
    def test_request_level_problems_are_reported_as_errors_not_row_verdicts(self):
        cases = [
            (request('missing', [row()]), 'target-not-found'),
            (request('Garage.missing', [row()]), 'target-not-found'),
            (request('bmi.inner', [row()]), 'target-not-found'),
            (request('bmi; import os', [row()]), 'invalid-target'),
            (request('bmi', [row()], source='def bmi(:\n'), 'source-syntax-error'),
            ({**request('bmi', [row()]), 'version': 'v0'}, 'invalid-request'),
            ({**request('bmi', [row()]), 'rows': {}}, 'invalid-request'),
            ({**request('bmi', [row()]), 'dependencies': [1]}, 'invalid-request'),
        ]
        for payload, error in cases:
            with self.subTest(error=error, target=payload.get('target')):
                self.assertEqual(validate_request(payload), {'version': REPORT_VERSION, 'error': error})

    def test_main_reads_stdin_and_writes_one_json_report(self):
        stdout = io.StringIO()
        code = main(io.StringIO(json.dumps(request('bmi', [row('C1', '(1, 2)')]), ensure_ascii=False)), stdout)
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(stdout.getvalue()),
                         {'version': REPORT_VERSION, 'target': 'bmi', 'decorated': False,
                          'results': [{'id': 'C1', 'valid': True}]})
        broken = io.StringIO()
        self.assertEqual(main(io.StringIO('{not json'), broken), 1)
        self.assertEqual(json.loads(broken.getvalue()), {'version': REPORT_VERSION, 'error': 'invalid-json'})


if __name__ == '__main__':
    unittest.main()
