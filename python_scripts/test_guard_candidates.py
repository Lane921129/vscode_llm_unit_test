"""Unit tests for python_scripts/guard_candidates.py (PR #24 Section 3.6 & 4.6)."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python_scripts'))

from guard_candidates import generate_guard_candidates, REPORT_VERSION


class TestGuardCandidates(unittest.TestCase):
    def test_inserts_after_docstring_and_caps_at_12(self):
        src = (
            'def compute(a, b, c, d, e):\n'
            '    """Compute something.\n'
            '    Multi-line docstring.\n'
            '    """\n'
            '    return a + b\n'
        )
        cands = generate_guard_candidates(src, 'compute')
        self.assertEqual(len(cands), 12)
        for cand in cands:
            self.assertEqual(cand['patternId'], 'missing-if-guard')
            self.assertEqual(cand['catalogId'], 'O01')
            # Must be inserted AFTER line 4 (docstring closing), so at line 5
            self.assertEqual(cand['line'], 5)
            lines = cand['source'].splitlines()
            self.assertIn('"""', lines[3])
            self.assertTrue(lines[4].startswith('    if '))
            compile(cand['source'], '<test>', 'exec')

    def test_inserts_at_body_start_without_docstring(self):
        src = 'def inc(x):\n    return x + 1\n'
        cands = generate_guard_candidates(src, 'inc')
        self.assertEqual(len(cands), 6)
        self.assertEqual(cands[0]['line'], 2)
        self.assertEqual(cands[0]['inserted'], 'if x is None: return None')

    def test_skips_invalid_syntax_source(self):
        self.assertEqual(generate_guard_candidates('def broken(:\n', 'broken'), [])

    def test_cli_roundtrip(self):
        payload = json.dumps({'source': 'def f(x):\n    return x\n', 'target': 'f'})
        proc = subprocess.run(
            [sys.executable, '-B', str(ROOT / 'python_scripts' / 'guard_candidates.py')],
            input=payload, text=True, capture_output=True, check=True
        )
        out = json.loads(proc.stdout)
        self.assertEqual(out['version'], REPORT_VERSION)
        self.assertEqual(len(out['candidates']), 6)


if __name__ == '__main__':
    unittest.main()
