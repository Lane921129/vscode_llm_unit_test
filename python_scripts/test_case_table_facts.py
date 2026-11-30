"""case_table_facts reads the target statically and names only patchable dependencies."""
import io
import json
import unittest

import os as _os
import sys as _sys

# Make sibling scripts importable when this module runs alone (test:related), like the other test modules.
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from case_table_facts import collect_facts, main, FactsError

SOURCE = '''
import os.path
import sqlite3 as db
from json import loads
from .store import Repository

LIMIT = 10

def helper():
    return 1

def target(path: str, retries: int = 3, *, strict=False) -> dict:
    """Read a record."""
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    elif retries < 0:
        raise ValueError("retries")
    conn = db.connect(path)
    cur = conn.cursor()
    row = cur.fetchone()
    with open(path) as handle:
        text = handle.read()
    while retries > LIMIT:
        retries -= 1
    data = loads(text) if text else {}
    assert isinstance(data, dict)
    value = len(str(path).strip()) + helper()
    repo = Repository()
    repo.save(row)
    path.upper()
    def inner():
        return db.never_called()
    return data

class Box:
    def method(self, item):
        self.items.append(item)
        return helper()

    @staticmethod
    def make(x):
        return x

    @classmethod
    def build(cls, x):
        return cls(x)
'''


class FactsTests(unittest.TestCase):
    def setUp(self):
        self.facts = collect_facts(SOURCE, 'target')

    def test_signature_parameters_docstring_and_raises(self):
        self.assertEqual(self.facts['signature'], 'target(path: str, retries: int = 3, strict=False) -> dict')
        self.assertEqual([p['kind'] for p in self.facts['parameters']],
                         ['positional_or_keyword', 'positional_or_keyword', 'keyword_only'])
        self.assertEqual(self.facts['docstring'], 'Read a record.')
        self.assertEqual(self.facts['raises'], ['FileNotFoundError', 'ValueError'])
        self.assertEqual(self.facts['methodKind'], 'module')

    def test_filtered_comments_only_target_tokens_in_source_order(self):
        source = '''# Outside target.
def target(x):
    # Keep the upper endpoint inclusive.
    # result = x + 1
    # return x
    # f(x)
    # type: ignore
    # noqa: E123
    # pragma: no cover
    # pylint: disable=unused
    # fmt: off
    #
    # marker
    # 42
    text = "# inside a string"
    return x  # Preserve the input value.
def other():
    # Outside this function.
    pass
'''
        facts = collect_facts(source, 'target')
        self.assertEqual(facts['comments'], ['Keep the upper endpoint inclusive.', 'marker', '42', 'Preserve the input value.'])
        self.assertFalse(facts['commentsTruncated'])

    def test_comments_limit_counts_unicode_and_truncates_the_tail(self):
        text = '🙂' * 590
        source = f'def target():\n    # {text}\n    # another intent sentence\n    # last intent sentence\n    pass\n'
        facts = collect_facts(source, 'target')
        self.assertEqual(facts['comments'], [text, 'another in'])
        self.assertTrue(facts['commentsTruncated'])
        self.assertEqual(sum(map(len, facts['comments'])), 600)
        exact = collect_facts(f'def target():\n    # {"字" * 600}\n    pass\n', 'target')
        self.assertFalse(exact['commentsTruncated'])

    def test_branch_conditions_cover_if_elif_while_ifexp_and_assert(self):
        self.assertEqual([(b['kind'], b['condition']) for b in self.facts['branches']], [
            ('if', 'not os.path.exists(path)'), ('elif', 'retries < 0'), ('while', 'retries > LIMIT'),
            ('conditional-expression', 'text'), ('assert', 'isinstance(data, dict)')])

    def test_dependencies_are_module_names_imports_and_local_chains(self):
        by_name = {d['name']: d for d in self.facts['dependencies']}
        self.assertEqual(by_name['os.path.exists'], {'name': 'os.path.exists', 'patch': 'os.path.exists', 'chain': []})
        self.assertEqual(by_name['db.connect'], {'name': 'db.connect', 'patch': 'db.connect', 'chain': []})
        self.assertEqual(by_name['cur.fetchone'], {'name': 'cur.fetchone', 'patch': 'db.connect',
                                                   'chain': ['()', 'cursor', '()', 'fetchone']})
        self.assertEqual(by_name['handle.read'], {'name': 'handle.read', 'patch': 'open', 'chain': ['()', '__enter__', '()', 'read']})
        self.assertEqual(by_name['open'], {'name': 'open', 'patch': 'open', 'chain': [], 'create': True})
        self.assertEqual(by_name['repo.save']['patch'], 'Repository')
        for name in ('loads', 'helper', 'Repository'):
            self.assertIn(name, by_name)
        for absent in ('len', 'str', 'isinstance', 'path.upper', 'db.never_called', 'FileNotFoundError', 'ValueError'):
            self.assertNotIn(absent, by_name, absent)

    def test_methods_drop_self_and_cls(self):
        method = collect_facts(SOURCE, 'Box.method')
        self.assertEqual((method['signature'], method['methodKind'], method['className']), ('method(item)', 'instance', 'Box'))
        self.assertEqual([d['name'] for d in method['dependencies']], ['helper'])
        self.assertEqual(collect_facts(SOURCE, 'Box.make')['signature'], 'make(x)')
        self.assertEqual(collect_facts(SOURCE, 'Box.build')['signature'], 'build(x)')

    def test_start_line_is_the_def_line_in_the_file(self):
        source = 'import os\n\n\nclass Box:\n    @staticmethod\n    def build(x):\n        return x\n\n\ndef top(a):\n    return a\n'
        self.assertEqual(collect_facts(source, 'top')['startLine'], 10)
        build = collect_facts(source, 'Box.build')
        self.assertEqual(build['startLine'], 6, 'the def line, not the decorator')
        self.assertEqual(source.splitlines()[build['startLine'] - 1].strip(), build['source'].splitlines()[0].strip())

    def test_class_context_has_the_class_line_and_init_or_the_field_declarations(self):
        source = ('from dataclasses import dataclass\n\n\n@dataclass\nclass Point:\n    """A point."""\n    x: int\n    y: int = 0\n'
                  '    LIMIT = 3\n\n    def norm(self):\n        return abs(self.x) + abs(self.y)\n\n\n'
                  'class Box(Base,\n          metaclass=Meta):\n    def __init__(self, size):\n        self.size = size\n\n'
                  '    def grow(self, extra):\n        return self.size + extra\n\n\ndef top(a):\n    return a\n')
        self.assertEqual(collect_facts(source, 'Point.norm')['classContext'],
                         '@dataclass\nclass Point:\n    x: int\n    y: int = 0\n    LIMIT = 3')
        self.assertEqual(collect_facts(source, 'Box.grow')['classContext'],
                         'class Box(Base,\n          metaclass=Meta):\n    def __init__(self, size):\n        self.size = size')
        self.assertIsNone(collect_facts(source, 'top')['classContext'])

    def test_recursive_self_call_is_not_a_dependency(self):
        source = '''
def gcd(a: int, b: int) -> int:
    """Return greatest common divisor of a and b."""
    if b == 0:
        return a
    return gcd(b, a % b)

def helper(x):
    return x + 1

def calls_other(x):
    """Calls external helper."""
    return helper(x)

class Calc:
    @staticmethod
    def fact(n: int) -> int:
        return 1 if n <= 1 else n * Calc.fact(n - 1)
'''
        self.assertEqual(collect_facts(source, 'gcd')['dependencies'], [])
        self.assertEqual([d['name'] for d in collect_facts(source, 'calls_other')['dependencies']], ['helper'])
        self.assertEqual(collect_facts(source, 'Calc.fact')['dependencies'], [])

    def test_errors_and_cli(self):
        with self.assertRaises(FactsError):
            collect_facts(SOURCE, 'missing')
        with self.assertRaises(FactsError):
            collect_facts('def broken(:\n', 'broken')
        out = io.StringIO()
        self.assertEqual(main(['/nonexistent/file.py', 'target'], out), 1)
        self.assertEqual(json.loads(out.getvalue())['error'], 'source-unreadable')
        out = io.StringIO()
        self.assertEqual(main(['only-one'], out), 2)


if __name__ == '__main__':
    unittest.main()
