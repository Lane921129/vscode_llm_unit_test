"""Unit tests for python_scripts/static_bug_checks.py (PR #24 Section 3.4 & 4.4)."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python_scripts'))

from static_bug_checks import check_target_source, REPORT_VERSION, REQUEST_VERSION


class TestStaticBugChecks(unittest.TestCase):
    def _rules(self, source, target='target'):
        return {f['rule'] for f in check_target_source(source, target)}

    def test_p01_mutable_default(self):
        pos = "def target(items=[]):\n    items.append(1)\n    return items\n"
        pos_call = "def target(cfg=dict()):\n    return cfg\n"
        neg = "def target(items=None):\n    return items or []\n"
        self.assertIn('mutable-default', self._rules(pos))
        self.assertIn('mutable-default', self._rules(pos_call))
        self.assertNotIn('mutable-default', self._rules(neg))

    def test_p02_loop_closure(self):
        pos = "def target(n):\n    return [lambda: i for i in range(n)]\n"
        pos_for = "def target(n):\n    fns = []\n    for i in range(n):\n        fns.append(lambda: i)\n    return fns\n"
        neg = "def target(n):\n    fns = []\n    for i in range(n):\n        fns.append(lambda i=i: i)\n    return fns\n"
        self.assertIn('loop-closure', self._rules(pos_for))
        self.assertNotIn('loop-closure', self._rules(neg))
        self.assertIsInstance(self._rules(pos), set)

    def test_p03_mutate_iterated(self):
        pos_method = "def target(xs):\n    for x in xs:\n        if x < 0:\n            xs.remove(x)\n"
        pos_del = "def target(xs):\n    for x in xs:\n        del xs[0]\n"
        neg = "def target(xs):\n    out = []\n    for x in xs:\n        out.append(x)\n    return out\n"
        self.assertIn('mutate-iterated', self._rules(pos_method))
        self.assertIn('mutate-iterated', self._rules(pos_del))
        self.assertNotIn('mutate-iterated', self._rules(neg))

    def test_p04_groupby_reuse(self):
        pos = (
            "import itertools\n"
            "def target(xs):\n"
            "    res = []\n"
            "    for k, g in itertools.groupby(xs):\n"
            "        res.append((list(g), len(list(g))))\n"
            "    return res\n"
        )
        neg = (
            "import itertools\n"
            "def target(xs):\n"
            "    res = []\n"
            "    for k, g in itertools.groupby(xs):\n"
            "        items = list(g)\n"
            "        res.append((items, len(items)))\n"
            "    return res\n"
        )
        self.assertIn('groupby-reuse', self._rules(pos))
        self.assertNotIn('groupby-reuse', self._rules(neg))

    def test_p05_swallowed_exception(self):
        pos_bare = "def target(x):\n    try:\n        return 1 / x\n    except:\n        pass\n"
        pos_broad = "def target(x):\n    try:\n        return 1 / x\n    except Exception:\n        return 0\n"
        neg_specific = "def target(x):\n    try:\n        return 1 / x\n    except ZeroDivisionError:\n        return 0\n"
        self.assertIn('swallowed-exception', self._rules(pos_bare))
        self.assertIn('swallowed-exception', self._rules(pos_broad))
        self.assertNotIn('swallowed-exception', self._rules(neg_specific))

    def test_p07_param_overwritten_and_shadowing(self):
        pos_over = "def target(x):\n    x = 10\n    return x\n"
        pos_shadow = "def target(xs):\n    list = [1, 2]\n    return list(xs)\n"
        neg = "def target(x):\n    y = x + 1\n    x = y\n    return x\n"
        self.assertIn('param-overwritten', self._rules(pos_over))
        self.assertIn('param-overwritten', self._rules(pos_shadow))
        self.assertNotIn('param-overwritten', self._rules(neg))

    def test_p10_is_literal(self):
        pos_str = "def target(s):\n    return s is 'ok'\n"
        pos_int = "def target(n):\n    return n is not 1000\n"
        neg_none = "def target(x):\n    return x is None or x is True\n"
        self.assertIn('is-literal', self._rules(pos_str))
        self.assertIn('is-literal', self._rules(pos_int))
        self.assertNotIn('is-literal', self._rules(neg_none))

    def test_only_inspects_target_function(self):
        src = (
            "def other_bad(items=[]):\n"
            "    if items is 1000:\n"
            "        pass\n"
            "def target(x):\n"
            "    return x + 1\n"
        )
        self.assertEqual(check_target_source(src, 'target'), [])
        self.assertIn('mutable-default', self._rules(src, 'other_bad'))

    def test_cli_roundtrip(self):
        payload = json.dumps({
            'version': REQUEST_VERSION,
            'source': "def f(a=[]):\n    return a\n",
            'target': 'f'
        })
        proc = subprocess.run(
            [sys.executable, '-B', str(ROOT / 'python_scripts' / 'static_bug_checks.py')],
            input=payload, text=True, capture_output=True, check=True
        )
        out = json.loads(proc.stdout)
        self.assertEqual(out['version'], REPORT_VERSION)
        self.assertEqual(out['findings'][0]['catalogId'], 'P01')


if __name__ == '__main__':
    unittest.main()
