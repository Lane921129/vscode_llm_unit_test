import unittest

from case_docstring_examples import extract_docstring_examples
from case_oracle_compare import compare


class TestCaseDocstringExamples(unittest.TestCase):
    def test_extracts_doctest_literals_and_validation_error(self):
        doc = '''Validate a MAC address.

        Examples::

            >>> mac_address('01:23:45:67:ab:CD')
            True
            >>> mac_address('00:00:00:00:00')
            ValidationError(func=mac_address, args={'value': '00:00:00:00:00'})
        '''
        examples = extract_docstring_examples('mac_address', doc)
        self.assertEqual(len(examples), 2)
        self.assertEqual(examples[0]['args'], "('01:23:45:67:ab:CD',)")
        self.assertEqual(examples[0]['expected'], {'kind': 'return', 'value': 'True'})
        self.assertEqual(examples[0]['category'], 'normal')
        self.assertEqual(examples[1]['args'], "('00:00:00:00:00',)")
        self.assertEqual(examples[1]['expected'], {
            'kind': 'return',
            'value': "ValidationError(func=mac_address, args={'value': '00:00:00:00:00'})"
        })
        self.assertEqual(examples[1]['category'], 'error')

    def test_extracts_traceback_and_examples_section_arrows(self):
        doc = '''Parse item.

        >>> parse('bad')
        Traceback (most recent call last):
            ...
        ValueError: invalid

        Examples:
        parse('ok') -> 42
        parse('ok') -> 42
        '''
        examples = extract_docstring_examples('parse', doc)
        self.assertEqual(len(examples), 2)
        self.assertEqual(examples[0]['expected'], {'kind': 'raise', 'value': 'ValueError'})
        self.assertEqual(examples[1]['expected'], {'kind': 'return', 'value': '42'})

    def test_compare_validation_error_type_and_args(self):
        actual = {'kind': 'return', 'value': "ValidationError(func=mac_address, args={'value': '00'})"}
        same = {'kind': 'return', 'value': "ValidationError(func=mac_address, args={'value': '00'})"}
        diff = {'kind': 'return', 'value': "ValidationError(func=mac_address, args={'value': '11'})"}
        self.assertTrue(compare({'actual': actual, 'actualMro': [], 'predictions': [same]})['matchesActual'])
        self.assertFalse(compare({'actual': actual, 'actualMro': [], 'predictions': [diff]})['matchesActual'])


if __name__ == '__main__':
    unittest.main()
