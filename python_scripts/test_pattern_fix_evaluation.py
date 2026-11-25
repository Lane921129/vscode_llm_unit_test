"""Source-hash-bound exact-repair evaluation on independent toy code."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

try:
    from .eval_seeded_bugs import evaluate_exact_fix
except ImportError:
    from eval_seeded_bugs import evaluate_exact_fix


class PatternFixEvaluationTests(unittest.TestCase):
    def test_evaluator_static_checks_load_as_package_and_standalone_module(self):
        root = Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'sample.py'
            source.write_text('def sample(value):\n    return value\n', encoding='utf-8')
            for module, cwd in [('python_scripts.eval_seeded_bugs', root), ('eval_seeded_bugs', root / 'python_scripts')]:
                code = ('import json,sys; from pathlib import Path; from ' + module
                        + ' import evaluate_static_detection; print(json.dumps(evaluate_static_detection(None,Path(sys.argv[1]),None,"sample")))')
                result = subprocess.run([sys.executable, '-B', '-c', code, str(source)], cwd=cwd,
                                        env={key:value for key,value in os.environ.items() if key != 'PYTHONPATH'},
                                        text=True, capture_output=True, check=True)
                self.assertEqual(json.loads(result.stdout), {'staticDetected':False, 'matchedRules':[]})

    def test_exact_ast_repair_and_wrong_hash_unapproved_nonexact(self):
        source = '# π🙂\ndef sample(a, b):\n    return a < b\n'
        clean = source.replace('<', '<=')
        data = source.encode('utf-8')
        start = data.index(b'<')
        edit = {'start':start, 'end':start+1, 'replacement':'<=', 'sourceSha256':hashlib.sha256(data).hexdigest()}
        with tempfile.TemporaryDirectory() as directory:
            report = Path(directory) / 'pattern_findings.json'
            def save(decision='alternative-supported', replacement=edit):
                report.write_text(json.dumps({'version':'pattern-findings-v1','findings':[{'decision':decision,'edit':replacement}]}),encoding='utf-8')
            save()
            self.assertTrue(evaluate_exact_fix(directory, source, clean, 'sample'))
            self.assertFalse(evaluate_exact_fix(directory, source, clean, 'Other.sample'))
            save('inconclusive')
            self.assertFalse(evaluate_exact_fix(directory, source, clean, 'sample'))
            save(replacement={**edit,'sourceSha256':'0'*64})
            self.assertFalse(evaluate_exact_fix(directory, source, clean, 'sample'))
            save(replacement={**edit,'replacement':'>'})
            self.assertFalse(evaluate_exact_fix(directory, source, clean, 'sample'))
            save(replacement={**edit,'start':-1})
            self.assertFalse(evaluate_exact_fix(directory, source, clean, 'sample'))
            for malformed in ([], {'version':'pattern-findings-v1','findings':None},
                              {'version':'pattern-findings-v1','findings':[None, {'decision':'alternative-supported','edit':[]}]}):
                report.write_text(json.dumps(malformed), encoding='utf-8')
                self.assertFalse(evaluate_exact_fix(directory, source, clean, 'sample'))


if __name__ == '__main__':
    unittest.main()
