"""case_capture_runner patches row mocks where the target looks them up and records the real outcome.

Each case runs the runner in a subprocess: the runtime guard installs audit hooks
that must not leak into the rest of the Python test process.
"""
import json
import ast
import os
import subprocess
import sys
import tempfile
import unittest
import os as _os
import sys as _sys

# Make sibling scripts importable when this module runs alone (test:related), like the other test modules.
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))

RUNNER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'case_capture_runner.py')
MODULE = '''
import sqlite3
from datetime import datetime
import re

_SLUG_REGEXP = re.compile(r'[a-z]+')


def parse_datetime(value):
    return datetime.strptime(value, '%Y-%m-%d').year


def slug(value):
    return bool(_SLUG_REGEXP.fullmatch(value))


def target_type_error():
    raise TypeError('real target error')


def values(count):
    yield from range(count)


def failing_values():
    yield 1
    raise ValueError('iteration failed')


def overflowing_cleanup():
    try:
        yield from range(1001)
    finally:
        raise TypeError('cleanup failed')


def guarded_cleanup():
    try:
        yield from range(1001)
    finally:
        open('generator-cleanup-must-not-write', 'w').write('blocked')


def mocked_values():
    yield _connect().cursor().fetchone()


async def async_values():
    yield 1


class NotFound(LookupError):
    pass


def _connect():
    return sqlite3.connect("real.db")


def lookup(key, default=None):
    conn = _connect()
    cur = conn.cursor()
    row = cur.fetchone()
    if row is None:
        if default is None:
            raise NotFound(key)
        return default
    return {"key": key, "value": row[0]}


def ratio(a, b):
    return round(a / b, 2)


def make_object():
    return object()


class Box:
    def __init__(self, size):
        self.size = size

    def grow(self, extra):
        return self.size + extra
'''
DEPENDENCIES = [
    {'name': 'datetime.strptime', 'patch': 'datetime.strptime', 'chain': []},
    {'name': '_SLUG_REGEXP.fullmatch', 'patch': '_SLUG_REGEXP.fullmatch', 'chain': []},
    {'name': '_connect', 'patch': '_connect', 'chain': []},
    {'name': 'cur.fetchone', 'patch': '_connect', 'chain': ['()', 'cursor', '()', 'fetchone']},
]


class CaptureRunnerTests(unittest.TestCase):
    def test_generators_are_materialized_with_a_strict_thousand_item_boundary(self):
        small = self.capture('values', {'args': '(3,)'})
        self.assertEqual(small['actual'], {'kind': 'return', 'value': '[0, 1, 2]'})
        self.assertEqual(small['materialized'], 'list')
        exact = self.capture('values', {'args': '(1000,)'})
        self.assertEqual(len(ast.literal_eval(exact['actual']['value'])), 1000)
        oversized = self.capture('values', {'args': '(1001,)'})
        self.assertEqual((oversized['status'], oversized['reason']), ('capture-failed', 'generator-too-long'))
        cleanup = self.capture('overflowing_cleanup', {'args': '()'})
        self.assertEqual(cleanup['reason'], 'generator-too-long')

    def test_iteration_exception_retains_materialization_and_mock_scope(self):
        failed = self.capture('failing_values', {'args': '()'})
        self.assertEqual(failed['actual'], {'kind': 'raise', 'value': 'ValueError'})
        self.assertEqual(failed['materialized'], 'list')
        mocked = self.capture('mocked_values', {'args': '()', 'mocks': [
            {'dependency': 'cur.fetchone', 'behavior': 'return', 'value': '(3,)'}]})
        self.assertEqual(mocked['actual'], {'kind': 'return', 'value': '[(3,)]'})

    def test_generator_cleanup_stays_guarded_and_async_generators_remain_unsupported(self):
        blocked = self.capture('guarded_cleanup', {'args': '()'})
        self.assertEqual(blocked['reason'], 'isolation-blocked')
        self.assertFalse(os.path.exists(os.path.join(self.directory, 'generator-cleanup-must-not-write')))
        asynchronous = self.capture('async_values', {'args': '()'})
        self.assertEqual(asynchronous['reason'], 'return-not-literal')
        self.assertNotIn('materialized', asynchronous)

    def test_immutable_patch_only_fails_its_row_and_keeps_the_dependency_name(self):
        for target, dependency, args, expected in [
                ('parse_datetime', 'datetime.strptime', "('2024-01-02',)", '2024'),
                ('slug', '_SLUG_REGEXP.fullmatch', "('name',)", 'True')]:
            with self.subTest(target=target):
                broken = self.capture(target, {'args': args, 'mocks': [
                    {'dependency': dependency, 'behavior': 'return', 'value': 'None'}]})
                self.assertEqual(broken['status'], 'capture-failed')
                self.assertEqual(broken['reason'], 'patch-target-immutable')
                self.assertEqual(broken['detail'], dependency)
                self.assertNotIn('error', broken)
                following = self.capture(target, {'id': 'C2', 'args': args})
                self.assertEqual(following['actual'], {'kind': 'return', 'value': expected})

    def test_a_real_target_type_error_is_an_observed_exception_not_an_immutable_patch(self):
        result = self.capture('target_type_error', {'args': '()'})
        self.assertEqual(result['status'], 'captured')
        self.assertEqual(result['actual'], {'kind': 'raise', 'value': 'TypeError'})

    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.mkdtemp()
        with open(os.path.join(cls.directory, 'sample_store.py'), 'w', encoding='utf-8') as handle:
            handle.write(MODULE)

    def capture(self, target, row):
        request = {'version': 'case-capture-request-v1', 'file': os.path.join(self.directory, 'sample_store.py'),
                   'target': target, 'importPaths': [self.directory], 'dependencies': DEPENDENCIES,
                   'row': {'id': 'C1', 'mocks': [], **row}}
        run = subprocess.run([sys.executable, '-E', '-B', RUNNER], input=json.dumps(request), capture_output=True,
                             text=True, encoding='utf-8', cwd=self.directory, timeout=60)
        return json.loads(run.stdout)

    def test_forbidden_setup_is_rejected_before_execution_and_the_next_row_is_independent(self):
        executable, frozen = sys.executable, getattr(sys, 'frozen', None)
        for setup in ['import sys\nsys.frozen = True\nsys.executable = None\nargs = (1, 2)\nkwargs = {}',
                      'target_module.ratio = lambda a, b: 7\nargs = (1, 2)\nkwargs = {}']:
            report = self.capture('ratio', {'setup': setup})
            self.assertEqual(report['status'], 'capture-failed')
            self.assertEqual(report['reason'], 'setup-forbidden-mutation')
        following = self.capture('ratio', {'args': '(1, 2)'})
        self.assertEqual(following['actual'], {'kind': 'return', 'value': '0.5'})
        self.assertEqual((sys.executable, getattr(sys, 'frozen', None)), (executable, frozen))

    def test_return_value_is_recorded_as_a_literal(self):
        report = self.capture('ratio', {'args': '(1, 3)', 'kwargs': '{}'})
        self.assertEqual((report['status'], report['actual']), ('captured', {'kind': 'return', 'value': '0.33'}))

    def test_builtin_and_module_exceptions_have_references(self):
        report = self.capture('ratio', {'args': '(1, 0)'})
        self.assertEqual(report['exception']['reference'], {'kind': 'builtin', 'path': 'ZeroDivisionError'})
        report = self.capture('lookup', {'args': "('k',)", 'mocks': [{'dependency': 'cur.fetchone', 'behavior': 'return', 'value': 'None'}]})
        self.assertEqual(report['actual'], {'kind': 'raise', 'value': 'NotFound'})
        self.assertEqual(report['exception']['reference'], {'kind': 'module', 'path': 'NotFound'})
        self.assertIn('LookupError', report['exception']['mro'])

    def test_chain_and_direct_mocks_and_raised_dependency(self):
        report = self.capture('lookup', {'args': "('k',)", 'mocks': [{'dependency': 'cur.fetchone', 'behavior': 'return', 'value': "('v',)"}]})
        self.assertEqual(report['actual'], {'kind': 'return', 'value': "{'key': 'k', 'value': 'v'}"})
        report = self.capture('lookup', {'args': "('k',)", 'mocks': [{'dependency': '_connect', 'behavior': 'raise', 'value': 'sqlite3.OperationalError'}]})
        self.assertEqual(report['exception']['reference'], {'kind': 'module', 'path': 'sqlite3.OperationalError'})

    def test_unmocked_external_access_is_blocked_for_that_row_only(self):
        self.assertEqual(self.capture('lookup', {'args': "('k',)"}), {'version': 'case-capture-v1', 'id': 'C1',
                                                                     'status': 'capture-failed', 'reason': 'isolation-blocked'})

    def test_row_problems_become_capture_failures(self):
        cases = [
            ('make_object', {'args': '()'}, 'return-not-literal'),
            ('lookup', {'args': "('k',)", 'mocks': [{'dependency': 'db.other', 'behavior': 'return', 'value': '1'}]}, 'unknown-dependency'),
            ('lookup', {'args': "('k',)", 'mocks': [{'dependency': '_connect', 'behavior': 'return', 'value': '1'},
                                                     {'dependency': 'cur.fetchone', 'behavior': 'return', 'value': 'None'}]}, 'mock-conflict'),
            ('lookup', {'args': "('k',)", 'mocks': [{'dependency': '_connect', 'behavior': 'raise', 'value': 'NoSuchError'}]}, 'mock-exception-unknown'),
            ('Box.grow', {'args': '(1,)'}, 'instance-required'),
            ('ratio', {'setup': 'args = [1, 2]'}, 'setup-invalid'),
            ('ratio', {'setup': 'raise RuntimeError("x")'}, 'setup-failed'),
        ]
        for target, row, reason in cases:
            with self.subTest(reason=reason):
                report = self.capture(target, row)
                self.assertEqual((report['status'], report['reason']), ('capture-failed', reason))

    def test_setup_builds_instance_and_args_and_bare_values_are_wrapped(self):
        report = self.capture('Box.grow', {'setup': 'instance = target_module.Box(2)\nargs = (3,)\nkwargs = {}'})
        self.assertEqual(report['actual'], {'kind': 'return', 'value': '5'})
        self.assertEqual(self.capture('lookup', {'args': "'k'", 'kwargs': "{'default': 7}",
                                                 'mocks': [{'dependency': 'cur.fetchone', 'behavior': 'return', 'value': 'None'}]})['actual'],
                         {'kind': 'return', 'value': '7'})



class PatchLocationTests(unittest.TestCase):
    """`from pkg import dep` is looked up in the target module; `import pkg` looks up pkg.dep at call time."""

    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.mkdtemp()
        os.mkdir(os.path.join(cls.directory, 'pkg'))
        files = {
            os.path.join('pkg', '__init__.py'): 'def dep(value):\n    raise RuntimeError("real dependency was called")\n',
            'uses_from.py': 'from pkg import dep\n\n\ndef run(value):\n    return dep(value) + 1\n',
            'uses_import.py': 'import pkg\n\n\ndef run(value):\n    return pkg.dep(value) + 1\n',
        }
        for name, text in files.items():
            with open(os.path.join(cls.directory, name), 'w', encoding='utf-8') as handle:
                handle.write(text)

    def capture(self, module, mocks):
        from case_table_facts import collect_facts
        path = os.path.join(self.directory, module)
        with open(path, encoding='utf-8') as handle:
            dependencies = collect_facts(handle.read(), 'run')['dependencies']
        request = {'version': 'case-capture-request-v1', 'file': path, 'target': 'run', 'importPaths': [self.directory],
                   'dependencies': dependencies, 'row': {'id': 'C1', 'args': '(1,)', 'kwargs': '{}', 'mocks': mocks}}
        run = subprocess.run([sys.executable, '-E', '-B', RUNNER], input=json.dumps(request), capture_output=True,
                             text=True, encoding='utf-8', cwd=self.directory, timeout=60)
        return dependencies, json.loads(run.stdout)

    def test_from_import_is_patched_in_the_target_module(self):
        dependencies, report = self.capture('uses_from.py', [{'dependency': 'dep', 'behavior': 'return', 'value': '41'}])
        self.assertEqual(dependencies, [{'name': 'dep', 'patch': 'dep', 'chain': []}])
        self.assertEqual(report['actual'], {'kind': 'return', 'value': '42'}, 'the real pkg.dep would have raised')

    def test_module_import_is_patched_on_the_imported_module_attribute(self):
        dependencies, report = self.capture('uses_import.py', [{'dependency': 'pkg.dep', 'behavior': 'return', 'value': '41'}])
        self.assertEqual(dependencies, [{'name': 'pkg.dep', 'patch': 'pkg.dep', 'chain': []}])
        self.assertEqual(report['actual'], {'kind': 'return', 'value': '42'})

    def test_unmocked_dependency_really_runs(self):
        _, report = self.capture('uses_from.py', [])
        self.assertEqual(report['actual'], {'kind': 'raise', 'value': 'RuntimeError'})


if __name__ == '__main__':
    unittest.main()
