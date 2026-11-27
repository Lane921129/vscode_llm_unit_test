"""Predictions compare by literal value (isclose for floats) and exception class name with MRO."""
import unittest
import os as _os
import sys as _sys

# Make sibling scripts importable when this module runs alone (test:related), like the other test modules.
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))

from case_oracle_compare import compare, representation_only, main
import io
import json


def ret(value):
    return {'kind': 'return', 'value': value}


def exc(name):
    return {'kind': 'raise', 'value': name}


class OracleCompareTests(unittest.TestCase):
    def test_representation_only_string_or_numeric_string(self):
        for expected, actual in [('10', "'10'"), ('5.0', "'5'"), ("'005'", '5'), ('True', "'True'"), ('1+2j', "'1+2j'")]:
            with self.subTest(expected=expected, actual=actual):
                self.assertTrue(representation_only(ret(expected), ret(actual)))
                self.assertTrue(representation_only(ret(actual), ret(expected)))

    def test_representation_only_never_hides_different_values_or_nested_types(self):
        for expected, actual in [('10', "'11'"), ('5.000000001', "'5'"), ("'(1,2)'", '(1,2)'), ('[10]', "['10']"), ('True', "'1'"),
                                 ('9007199254740993', "'9007199254740992'")]:
            with self.subTest(expected=expected, actual=actual):
                self.assertFalse(representation_only(ret(expected), ret(actual)))

    def test_representation_only_requires_unequal_returns_and_keeps_raw_parse_fallback(self):
        self.assertFalse(representation_only(ret('10'), ret('10.0')))
        self.assertFalse(representation_only(ret('broken syntax'), ret("'broken syntax'")))
        self.assertFalse(representation_only(exc('ValueError'), ret("'ValueError'")))
        self.assertFalse(representation_only(exc('ValueError'), exc('TypeError')))

    def test_representation_operation_does_not_change_ordinary_comparison(self):
        request = {'operation': 'representation-only', 'expected': ret('5'), 'actual': ret("'5'")}
        output = io.StringIO()
        self.assertEqual(main(io.StringIO(json.dumps(request)), output), 0)
        self.assertEqual(json.loads(output.getvalue()), {'representationOnly': True})
        self.assertFalse(compare({'actual': ret("'5'"), 'predictions': [ret('5')]})['matchesActual'])

    def test_representation_operation_rejects_malformed_outcomes(self):
        output = io.StringIO()
        self.assertEqual(main(io.StringIO('{"operation":"representation-only","expected":null,"actual":{}}'), output), 1)
        self.assertEqual(json.loads(output.getvalue()), {'error': 'invalid-request'})

    def test_float_tolerance_and_containers(self):
        report = compare({'actual': ret('(0.30000000000000004, [1, 2])'), 'predictions': [ret('(0.3, [1, 2])')] * 3})
        self.assertEqual(report, {'parsed': True, 'consistent': True, 'matchesActual': True, 'actualLiteral': True})
        self.assertFalse(compare({'actual': ret('(1, 2)'), 'predictions': [ret('[1, 2]')]})['matchesActual'], 'tuple is not list')
        self.assertFalse(compare({'actual': ret('1'), 'predictions': [ret('True')]})['matchesActual'], 'bool is not int')

    def test_inconsistent_or_unparseable_predictions(self):
        self.assertFalse(compare({'actual': ret('5'), 'predictions': [ret('5'), ret('6'), ret('5')]})['consistent'])
        report = compare({'actual': ret('5'), 'predictions': [ret('five')]})
        self.assertEqual((report['parsed'], report['consistent']), (False, False))

    def test_exceptions_match_by_name_or_parent_class_never_by_message(self):
        mro = ['NotFound', 'LookupError', 'Exception', 'BaseException']
        self.assertTrue(compare({'actual': exc('NotFound'), 'actualMro': mro, 'predictions': [exc('LookupError')] * 3})['matchesActual'])
        self.assertTrue(compare({'actual': exc('NotFound'), 'actualMro': mro, 'predictions': [exc('errors.NotFound')]})['matchesActual'])
        self.assertFalse(compare({'actual': exc('NotFound'), 'actualMro': mro, 'predictions': [exc('ValueError')]})['matchesActual'])
        self.assertFalse(compare({'actual': ret('None'), 'predictions': [exc('ValueError')]})['matchesActual'])

    def test_non_literal_actual_is_never_a_mismatch(self):
        report = compare({'actual': ret('<object at 0x1>'), 'predictions': [ret('1')]})
        self.assertEqual((report['actualLiteral'], report['matchesActual']), (False, False))


if __name__ == '__main__':
    unittest.main()
