"""Unit tests for python_scripts/sstub_candidates.py (PR #23 Section 3.1 & 4.1)."""
import json
import ast
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python_scripts'))

from sstub_candidates import (
    PATTERN_RANKS,
    REPORT_VERSION,
    REQUEST_VERSION,
    DEFAULT_LIMIT,
    damerau_levenshtein,
    generate_sstub_candidates,
    _collect_scope_info,
    _find_target_node,
    _iter_expr_paths,
    _mutations_for_node,
    _walk_statements,
)


class TestSstubCandidates(unittest.TestCase):
    def test_damerau_levenshtein_threshold(self):
        self.assertEqual(damerau_levenshtein('ab', 'ba'), 1)
        self.assertEqual(damerau_levenshtein('count', 'cont'), 1)
        self.assertEqual(damerau_levenshtein('alpha', 'alpah'), 1)
        self.assertGreater(damerau_levenshtein('alpha', 'omega'), 2)

    def test_catalog_has_exact_20_patterns(self):
        catalog = json.loads((ROOT / 'data' / 'bug_patterns' / 'sstub_catalog.json').read_text(encoding='utf-8'))
        self.assertEqual(catalog['version'], 'sstub-catalog-v1')
        self.assertEqual(len(catalog['patterns']), 20)
        ids = {p['id']: p['rank'] for p in catalog['patterns']}
        self.assertEqual(ids, PATTERN_RANKS)

    def test_transforms_cover_patterns_and_skip_invalid(self):
        src = (
            "def helper(a, b=1):\n"
            "    return a + b\n"
            "def sibling_caller():\n"
            "    return helper(1, 2)\n"
            "def target(val, val2, flag, items, obj, text):\n"
            "    if val < 10 and flag:\n"
            "        x = int(val) + 1\n"
            "        y = min(val, val2)\n"
            "        z = text.lower()\n"
            "        w = obj.foo + obj.foe\n"
            "        h = helper(val)\n"
            "        arr = [1, 2]\n"
            "        d = {'a': 1}\n"
            "        k = not flag\n"
            "        return True if k else None\n"
            "    return val - val2\n"
        )
        cands = generate_sstub_candidates(src, 'target', limit=200)
        patterns_seen = {c['patternId'] for c in cands}
        for expected in (
            'change-identifier-used',
            'change-binary-operand',
            'same-function-more-args',
            'wrong-function-name',
            'add-function-around-expression',
            'change-attribute-used',
            'change-numeric-literal',
            'more-specific-if',
            'add-method-call',
            'add-elements-to-iterable',
            'same-function-less-args',
            'change-boolean-literal',
            'add-attribute-access',
            'change-binary-operator',
            'less-specific-if',
            'change-unary-operator',
            'same-function-swap-args',
            'change-constant-type',
        ):
            self.assertIn(expected, patterns_seen, f'missing pattern {expected}')

        # Each round visits all nonempty patterns in rank order; within a
        # pattern, source order is retained even after other patterns exhaust.
        patterns = sorted(patterns_seen, key=PATTERN_RANKS.__getitem__)
        buckets = {pattern: [c for c in cands if c['patternId'] == pattern] for pattern in patterns}
        expected = [bucket[i]['id'] for i in range(max(map(len, buckets.values())))
                    for bucket in buckets.values() if i < len(bucket)]
        self.assertEqual([c['id'] for c in cands], expected)
        for bucket in buckets.values():
            positions = [(c['line'], c['column'], c['transform']) for c in bucket]
            self.assertEqual(positions, sorted(positions))

        # Every candidate must compile cleanly
        for c in cands:
            compile(c['source'], '<cand>', 'exec')

    def test_wrong_caller_and_keyword_arg_and_target_only_scope(self):
        src = (
            "def other_fn(x):\n"
            "    return x + 1\n"
            "def caller_ref(fn):\n"
            "    return fn(mode=1, mods=2)\n"
            "def target(a, b, fn):\n"
            "    x = a.strip()\n"
            "    return fn(mode=x)\n"
        )
        cands = generate_sstub_candidates(src, 'target', limit=100)
        patterns = {c['patternId'] for c in cands}
        # The receiver edit is also an identifier edit; dedup keeps rank 1.
        receivers = [c for c in cands if 'b.strip()' in ast.unparse(ast.parse(c['source']))]
        self.assertTrue(receivers)
        self.assertEqual({c['rank'] for c in receivers}, {1})
        self.assertIn('change-keyword-argument-used', patterns)
        # No candidate may modify lines outside target (lines 1-4)
        for c in cands:
            self.assertGreaterEqual(c['line'], 5)
            self.assertIn('def other_fn(x):\n    return x + 1\n', c['source'])

    def test_limit_and_syntax_error_returns_empty(self):
        self.assertEqual(generate_sstub_candidates('def bad(:\n', 'bad'), [])
        src = "def f(a, b):\n    if a < b:\n        return a + 1\n    return b - 1\n"
        limited = generate_sstub_candidates(src, 'f', limit=5)
        self.assertEqual(len(limited), 5)
        self.assertEqual([c['id'] for c in limited], ['P1', 'P2', 'P3', 'P4', 'P5'])

    def test_round_robin_retains_later_patterns_under_large_identifier_pressure(self):
        source = 'def target(value, ceiling, other, another):\n' + ''.join(f'    local_{i} = value\n' for i in range(75)) + '    return value < ceiling\n'
        full = generate_sstub_candidates(source, 'target', 1000)
        self.assertGreater(sum(c['rank'] == 1 for c in full), 200)
        selected = generate_sstub_candidates(source, 'target')
        self.assertEqual(DEFAULT_LIMIT, 200)
        self.assertEqual(len(selected), 200)
        self.assertTrue(any(c['rank'] == 14 for c in selected))
        first = []
        for candidate in selected:
            if candidate['patternId'] in first:
                break
            first.append(candidate['patternId'])
        self.assertEqual(first, sorted({c['patternId'] for c in full}, key=PATTERN_RANKS.__getitem__))
        self.assertEqual(selected, generate_sstub_candidates(source, 'target'))

    def test_cli_roundtrip(self):
        payload = json.dumps({
            'version': REQUEST_VERSION,
            'source': 'def f(x):\n    return x < 5\n',
            'target': 'f',
            'limit': 5
        })
        proc = subprocess.run(
            [sys.executable, '-B', str(ROOT / 'python_scripts' / 'sstub_candidates.py')],
            input=payload, text=True, capture_output=True, check=True
        )
        out = json.loads(proc.stdout)
        self.assertEqual(out['version'], REPORT_VERSION)
        self.assertEqual(len(out['candidates']), 5)

    def test_every_registered_transform_has_positive_and_inapplicable_scope(self):
        fixtures = [
            'def target(val, val2, obj, obk, fn):\n    v = obj.foo + obj.foe\n    a = obj.lower()\n    b = fn(mode=1)\n    c = val + val2\n    return val\n'
            'def ref(fn):\n    fn(1,2,mods=2)\n',
            'def target(x, y):\n    constant = 5\n    if x < 1 and y:\n        return min(x, y)\n    return int(x) - 1\n',
            'def helper(a,b=1,c=2):\n    return a\ndef ref():\n    return helper(1)\ndef target(x):\n    return helper(x,2,3)\n',
            'def target(x):\n    c = 3\n    name = "spare"\n    return [1,2], (1,2), {"item":1}, {1,2}, True, None, 1.0, "10", "", []\n',
            'def target(x):\n    return not x, -x\n'
        ]
        seen = set()
        for source in fixtures:
            tree = ast.parse(source)
            target = _find_target_node(tree, 'target')
            scope = _collect_scope_info(tree, target, False)
            for stmt in _walk_statements(target.body):
                for path, node in _iter_expr_paths(stmt):
                    if not path:
                        continue
                    for _, transform, replacement in _mutations_for_node(node, path, stmt, scope):
                        # Exercise each rule before aliases are collapsed into the
                        # same AST edit (for example 1 -> 0 and receiver changes).
                        self.assertNotEqual(ast.dump(node), ast.dump(replacement))
                        compile(ast.fix_missing_locations(ast.Expression(replacement)), '<rule>', 'eval')
                        seen.add(transform)
            generated = generate_sstub_candidates(source, 'target', 1000)
            for candidate in generated:
                compile(candidate['source'], '<alternative>', 'exec')
            dumps = [ast.dump(_find_target_node(ast.parse(c['source']), 'target')) for c in generated]
            self.assertEqual(len(dumps), len(set(dumps)))
        catalog = json.loads((ROOT / 'data/bug_patterns/sstub_catalog.json').read_text(encoding='utf-8'))
        for pattern in catalog['patterns']:
            for transform in pattern['transforms']:
                with self.subTest(transform=transform):
                    self.assertIn(transform, seen)
                    self.assertNotIn(transform, {c['transform'] for c in generate_sstub_candidates('def target():\n    pass\n', 'target', 1000)})

    def test_expression_splice_preserves_other_statements_unicode_crlf_and_nested_scopes(self):
        source = '# π🙂\r\ndef outside():\r\n    return 44\r\ndef target(value, valuf):\r\n    def hidden():\r\n        private = 91\r\n        return private\r\n    café = value + 1; sentinel = 33  # keep\r\n    return café\r\n'
        original = ast.parse(source)
        for candidate in generate_sstub_candidates(source, 'target', 1000):
            self.assertIn('    def hidden():\r\n        private = 91\r\n        return private\r\n', candidate['source'])
            self.assertTrue(candidate['source'].startswith('# π🙂\r\ndef outside():\r\n    return 44\r\n'))
            modified = ast.parse(candidate['source'])
            self.assertEqual(ast.dump(original.body[0]), ast.dump(modified.body[0]))
            self.assertEqual(sum(ast.dump(a) != ast.dump(b) for a, b in zip(original.body[1].body, modified.body[1].body)), 1)
            self.assertNotIn('private', candidate['after'])
        self.assertEqual(generate_sstub_candidates('def f():\n    return 1\ndef f():\n    return 2\n', 'f'), [])
        self.assertEqual(damerau_levenshtein('CA', 'ABC'), 2)

    def test_chained_comparisons_edit_each_link_and_keep_source_line(self):
        source = 'def target(a, x, b):\n    return a <= x <= b  # retain intent\n'
        candidates = generate_sstub_candidates(source, 'target', 1000)
        operators = [c for c in candidates if c['transform'] == 'swap-compare-op']
        for after in ('    return a < x <= b  # retain intent', '    return a <= x < b  # retain intent'):
            candidate = next(c for c in operators if c['after'] == after)
            self.assertEqual(candidate['before'], source.splitlines()[1])
            self.assertEqual(candidate['line'], 2)
            self.assertEqual(sum(type(a) != type(b) for a, b in zip(ast.parse(source).body[0].body[0].value.ops,
                              ast.parse(candidate['source']).body[0].body[0].value.ops)), 1)
        tree = ast.parse(source)
        fn = tree.body[0]
        edits = list(_mutations_for_node(fn.body[0].value, ('value',), fn.body[0], _collect_scope_info(tree, fn, False)))
        self.assertNotIn('swap-binop-operands', {transform for _, transform, _ in edits})
        operand_sources = [ast.unparse(c) for _, transform, c in edits if transform == 'replace-compare-operand']
        for expected in ('x <= x <= b', 'a <= a <= b', 'a <= x <= a'):
            self.assertIn(expected, operand_sources)

    def test_chained_comparisons_preserve_multiline_comments_unicode_and_crlf(self):
        source = 'def target(a, x, b):\r\n    café = 1; result = (a <=  # first\r\n        x <= b)  # second\r\n    return result\r\n'
        candidates = generate_sstub_candidates(source, 'target', 1000)
        for line, before, after in ((2, '    café = 1; result = (a <=  # first', '    café = 1; result = (a <  # first'),
                                    (3, '        x <= b)  # second', '        x < b)  # second')):
            candidate = next(c for c in candidates if c['transform'] == 'swap-compare-op' and c['after'] == after)
            self.assertEqual((candidate['line'], candidate['before']), (line, before))
            self.assertEqual(candidate['source'], source.replace(before, after))
        keyword_source = 'def target(a, x, b):\n    return (a is  # keep\n        not x is not b)\n'
        keyword_candidates = generate_sstub_candidates(keyword_source, 'target', 1000)
        self.assertTrue(any('a is  # keep\n         x is not b' in c['source'] for c in keyword_candidates))

    def test_name_distance_and_constants_do_not_create_domain_specific_rewrites(self):
        source = 'def target(obj):\n    return obj.alpha + obj.omega\n'
        generated = generate_sstub_candidates(source, 'target', 1000)
        self.assertFalse(any(c['patternId'] == 'change-attribute-used' for c in generated))
        self.assertFalse(any(c['patternId'] == 'change-numeric-literal' for c in generate_sstub_candidates('def target():\n    return True\n','target',1000)))
        for value in ('²', 'text', '-2.5'):
            generate_sstub_candidates(f'def target():\n    return {value!r}\n', 'target', 1000)


if __name__ == '__main__':
    unittest.main()
