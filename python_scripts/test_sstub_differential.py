"""Unit tests for python_scripts/sstub_differential.py (PR #23 Section 3.2 & 4.2)."""
import json
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python_scripts'))

from sstub_differential import REPORT_VERSION, REQUEST_VERSION, run_differential


class TestSstubDifferential(unittest.TestCase):
    def test_phase_deadline_discards_incomplete_candidate_but_keeps_completed_candidate(self):
        import sstub_differential as differential
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'phase.py'
            source = 'def f(x):\n    return x\n'
            file.write_text(source, encoding='utf-8')
            clock = [0.0]
            execute = differential._execute_row_on_module
            def timed(*args, **kwargs):
                result = execute(*args, **kwargs)
                clock[0] += 1
                return result
            request = {'version': REQUEST_VERSION, 'file': str(file), 'target': 'f', 'phaseTimeoutSeconds': 2.5,
                'rows': [{'id': f'C{x}', 'args': f'({x},)', 'mocks': [], 'actual': {'kind': 'return', 'value': str(x)}} for x in (1, 2)],
                'candidates': [{'id': f'P{x}', 'rank': x, 'source': source.replace('return x', f'return x + {x}')} for x in (1, 2)]}
            with patch.object(differential, '_execute_row_on_module', side_effect=timed):
                report = run_differential(request, now=lambda: clock[0])
            self.assertEqual({row['candidateId'] for row in report['differences']}, {'P1'})
            self.assertEqual(len(report['differences']), 2)
            self.assertEqual(report['execution']['completedCandidates'], 1)
            self.assertEqual(report['execution']['evaluatedPairs'], 3)
            self.assertEqual(report['execution']['notRunPairs'], 1)
            self.assertEqual(report['execution']['status'], 'partial')
            self.assertEqual(file.read_text(encoding='utf-8'), source)

    def test_phase_limits_are_bounded_and_compiled_code_is_reused_without_reusing_globals(self):
        import sstub_differential as differential
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'cache.py'
            source = 'COUNT = 0\ndef f():\n    global COUNT\n    COUNT += 1\n    return COUNT\n'
            file.write_text(source, encoding='utf-8')
            request = {'version': REQUEST_VERSION, 'file': str(file), 'target': 'f',
                'rows': [{'id': f'C{x}', 'args': '()', 'actual': {'kind': 'return', 'value': '1'}} for x in (1, 2)],
                'candidates': [{'id': 'P1', 'rank': 1, 'source': source.replace('return COUNT', 'return COUNT + 1')}]}
            for value in (0, -1, 121, float('inf'), float('nan')):
                self.assertEqual(run_differential({**request, 'phaseTimeoutSeconds': value})['error'], 'invalid-limits')
            load = differential._load_candidate_module
            compiled, namespaces = [], []
            def inspect_load(*args):
                compiled.append(args[3])
                module = load(*args)
                namespaces.append(module.__dict__)
                return module
            with patch.object(differential, '_load_candidate_module', side_effect=inspect_load):
                report = run_differential(request)
            self.assertEqual(report['execution']['status'], 'complete')
            self.assertIs(compiled[0], compiled[1])
            self.assertIsNot(namespaces[0], namespaces[1])
            self.assertEqual([row['candidateActual']['value'] for row in report['differences']], ['2', '2'])

    def test_generator_differences_use_materialized_values_and_ignore_oversized_candidates(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'sample.py'
            source = 'def values(x):\n    yield x\n'
            file.write_text(source, encoding='utf-8')
            request = {'version': REQUEST_VERSION, 'file': str(file), 'target': 'values',
                'rows': [{'id': 'C1', 'args': '(2,)', 'mocks': [], 'actual': {'kind': 'return', 'value': '[2]'}}],
                'candidates': [{'id': 'P1', 'rank': 1, 'source': source.replace('yield x', 'yield x + 1')},
                    {'id': 'P2', 'rank': 2, 'source': source.replace('yield x', 'yield from range(1001)')}]}
            run = subprocess.run([sys.executable, '-B', str(ROOT / 'python_scripts/sstub_differential.py')], input=json.dumps(request),
                text=True, encoding='utf-8', capture_output=True, timeout=30)
            self.assertEqual(run.returncode, 0, run.stderr)
            report = json.loads(run.stdout)
            self.assertEqual([item['candidateId'] for item in report['differences']], ['P1'])
            self.assertEqual(report['differences'][0]['candidateActual'], {'kind': 'return', 'value': '[3]'})

    def test_immutable_patch_is_not_a_candidate_exception_and_other_rows_still_compare(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'sample.py'
            source = "from datetime import datetime\ndef year(value):\n    return datetime.strptime(value, '%Y-%m-%d').year\n"
            file.write_text(source, encoding='utf-8')
            request = {'version': REQUEST_VERSION, 'file': str(file), 'target': 'year', 'importPaths': [directory],
                'dependencies': [{'name': 'datetime.strptime', 'patch': 'datetime.strptime', 'chain': []}],
                'rows': [{'id': 'C1', 'args': "('2024-01-02',)", 'mocks': [
                    {'dependency': 'datetime.strptime', 'behavior': 'return', 'value': 'None'}],
                    'actual': {'kind': 'return', 'value': '2024'}},
                    {'id': 'C2', 'args': "('2024-01-02',)", 'mocks': [], 'actual': {'kind': 'return', 'value': '2024'}}],
                'candidates': [{'id': 'P1', 'rank': 1, 'source': source.replace('.year', '.year + 1')}]}
            run = subprocess.run([sys.executable, '-B', str(ROOT / 'python_scripts/sstub_differential.py')],
                input=json.dumps(request), text=True, encoding='utf-8', capture_output=True, timeout=30)
            self.assertEqual(run.returncode, 0, run.stderr)
            report = json.loads(run.stdout)
            self.assertEqual([item['rowId'] for item in report['differences']], ['C2'])
            self.assertEqual(report['differences'][0]['candidateActual'], {'kind': 'return', 'value': '2025'})

    def test_nested_module_identity_and_import_precedence_match_capture(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            inner = root / 'inner'
            inner.mkdir()
            (inner / '__init__.py').write_text('', encoding='utf-8')
            (root / 'scoped_helper.py').write_text('NUMBER = 999\n', encoding='utf-8')
            (inner / 'scoped_helper.py').write_text('NUMBER = 2\n', encoding='utf-8')
            file = inner / 'scoped_sample.py'
            source = 'import scoped_helper\ndef measure(value):\n    return __name__, scoped_helper.NUMBER + value\n'
            file.write_text(source, encoding='utf-8')
            row = {'id':'C1', 'args':'(3,)', 'kwargs':'{}', 'mocks':[]}
            imports = [str(inner), str(root)]
            captured = subprocess.run([sys.executable, '-B', str(ROOT / 'python_scripts/case_capture_runner.py')],
                input=json.dumps({'version':'case-capture-request-v1', 'file':str(file), 'target':'measure',
                    'importPaths':imports, 'row':row, 'dependencies':[]}), text=True, capture_output=True, check=True)
            actual = json.loads(captured.stdout)['actual']
            self.assertEqual(actual, {'kind':'return','value':"('scoped_sample', 5)"})
            report = run_differential({'version':REQUEST_VERSION, 'file':str(file), 'target':'measure',
                'importPaths':imports, 'rows':[{**row, 'actual':actual}],
                'candidates':[{'id':'P1', 'rank':14, 'source':source.replace(' + value',' - value')}]})
            self.assertEqual(report['differences'][0]['candidateActual'],
                             {'kind':'return','value':"('scoped_sample', -1)"})

    def test_differential_supports_mocks_merges_same_outcome_and_filters_noise_and_timeout(self):
        with tempfile.TemporaryDirectory() as td:
            src_file = Path(td) / 'toy_diff.py'
            orig_src = (
                "def fetch(x):\n"
                "    return x\n"
                "def calc(x):\n"
                "    v = fetch(x)\n"
                "    if v < 10:\n"
                "        return v\n"
                "    return 10\n"
            )
            src_file.write_text(orig_src, encoding='utf-8')

            # Candidate 1 (rank 14): changes < to <= (returns 10 on v=10 -> same as orig; on v=10 wait: let's return v+1)
            cand_a = orig_src.replace('return 10', 'return 11')
            cand_b = orig_src.replace('return 10', 'return 10 + 1')  # same outcome 11, higher rank -> merged into P1
            cand_noise = orig_src.replace('return 10', 'return undefined_var')  # NameError -> filtered
            cand_timeout = orig_src.replace('return 10', 'while True:\n        pass')  # timeout -> filtered

            req = {
                'version': REQUEST_VERSION,
                'file': str(src_file),
                'target': 'calc',
                'importPaths': [td],
                'dependencies': [{'name': 'fetch', 'patch': 'fetch', 'chain': [], 'create': False}],
                'rows': [
                    {
                        'id': 'C1', 'args': '(5,)', 'kwargs': '{}',
                        'mocks': [{'dependency': 'fetch', 'behavior': 'return', 'value': '12'}],
                        'actual': {'kind': 'return', 'value': '10'},
                    }
                ],
                'candidates': [
                    {'id': 'P2', 'rank': 14, 'source': cand_b},
                    {'id': 'P1', 'rank': 7, 'source': cand_a},
                    {'id': 'P3', 'rank': 1, 'source': cand_noise},
                    {'id': 'P4', 'rank': 2, 'source': cand_timeout},
                ],
                'timeoutSeconds': 0.4,
            }
            rep = run_differential(req)
            self.assertEqual(rep['version'], REPORT_VERSION)
            self.assertEqual(rep['distinguishableCandidates'], 2)
            self.assertEqual(len(rep['differences']), 1)
            diff = rep['differences'][0]
            # P1 has lower rank (7 < 14), so P1 wins and P2 is merged into mergedCandidateIds
            self.assertEqual(diff['candidateId'], 'P1')
            self.assertEqual(diff['rowId'], 'C1')
            self.assertEqual(diff['originalActual'], {'kind': 'return', 'value': '10'})
            self.assertEqual(diff['candidateActual'], {'kind': 'return', 'value': '11'})
            self.assertEqual(set(diff['mergedCandidateIds']), {'P1', 'P2'})

    def test_cli_roundtrip(self):
      with tempfile.TemporaryDirectory() as directory:
        source = Path(directory) / 'sample.py'
        source.write_text('def f(x):\n    return x\n', encoding='utf-8')
        payload = json.dumps({
            'version': REQUEST_VERSION,
            'file': str(source),
            'target': 'f',
            'importPaths': [],
            'dependencies': [],
            'rows': [{'id': 'C1', 'args': '(5,)', 'kwargs': '{}', 'mocks': [], 'actual': {'kind': 'return', 'value': '5'}}],
            'candidates': [{'id': 'P1', 'rank': 7, 'source': 'def f(x):\n    return x + 1\n'}],
        })
        proc = subprocess.run(
            [sys.executable, '-B', str(ROOT / 'python_scripts' / 'sstub_differential.py')],
            input=payload, text=True, capture_output=True, check=True
        )
        out = json.loads(proc.stdout)
        self.assertEqual(out['version'], REPORT_VERSION)
        self.assertEqual(len(out['differences']), 1)
        self.assertEqual(out['differences'][0]['candidateActual'], {'kind': 'return', 'value': '6'})

    def test_fresh_module_for_each_row_and_source_scope_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'counter_sample.py'
            source = 'TOTAL = 0\ndef tick():\n    global TOTAL\n    TOTAL += 1\n    return TOTAL\n'
            file.write_text(source, encoding='utf-8')
            rows = [{'id': f'C{i}', 'args':'()', 'kwargs':'{}', 'mocks':[], 'actual':{'kind':'return','value':'1'}} for i in (1,2)]
            report = run_differential({'version':REQUEST_VERSION,'file':str(file),'target':'tick','rows':rows,
                'candidates':[{'id':'P1','rank':1,'source':source.replace('return TOTAL','return TOTAL + 1')},
                              {'id':'P2','rank':2,'source':source.replace('TOTAL = 0','TOTAL = 100')}]})
            self.assertEqual([d['candidateActual']['value'] for d in report['differences']], ['2','2'])
            self.assertEqual(report['rejectedCandidates'], 1)
            self.assertEqual(file.read_text(encoding='utf-8'), source)

    def test_guarded_effects_and_invalid_setup_are_not_application_outcomes(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'side_effect_sample.py'
            file.write_text('def action(x):\n    return x\n', encoding='utf-8')
            report = run_differential({'version':REQUEST_VERSION,'file':str(file),'target':'action',
                'rows':[{'id':'C1','args':'(1,)','kwargs':'{}','mocks':[],'actual':{'kind':'return','value':'1'}}],
                'candidates':[{'id':'P1','rank':1,'source':"def action(x):\n    return open('forbidden-output','w')\n"},
                              {'id':'P2','rank':2,'source':"def action(x):\n    raise ValueError()\n"}]})
            self.assertEqual(len(report['differences']), 1)
            self.assertEqual(report['differences'][0]['candidateActual'], {'kind':'raise','value':'ValueError'})
            self.assertFalse((Path.cwd() / 'forbidden-output').exists())

    def test_async_and_instance_setup_follow_capture_contract(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'async_sample.py'
            source = 'class Sample:\n    async def answer(self, x):\n        return x\n'
            file.write_text(source,encoding='utf-8')
            report = run_differential({'version':REQUEST_VERSION,'file':str(file),'target':'Sample.answer',
                'rows':[{'id':'C1','setup':'instance = target_module.Sample()\nargs = (2,)\nkwargs = {}','mocks':[],
                         'actual':{'kind':'return','value':'2'}}],
                'candidates':[{'id':'P1','rank':1,'source':source.replace('return x','return x + 1')}]})
            self.assertEqual(report['differences'][0]['candidateActual'], {'kind':'return','value':'3'})


if __name__ == '__main__':
    unittest.main()
