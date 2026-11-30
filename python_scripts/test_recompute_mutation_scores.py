"""Offline mutation-score-v2 recompute over v1, v2 (old and new v2_result.json) and plain-LLM result folders."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from recompute_mutation_scores import format_markdown, main, recompute_batch  # noqa: E402


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding='utf-8')


def counts(killed, survived, timeout=0, error=0, not_run=0):
    executed = killed + survived + timeout + error
    return {'available': executed + not_run, 'selected': executed + not_run, 'executed': executed, 'notRun': not_run,
            'killed': killed, 'survived': survived, 'timeout': timeout, 'error': error}


class RecomputeTests(unittest.TestCase):
    def batch(self, root, targets):
        manifest = root / 'batch_manifest.json'
        write(manifest, {'targets': [{'file': 'f.py', 'target': name, 'terminalStatus': status, 'reportDirectory': name}
                                     for name, status in targets]})
        return manifest

    def test_old_v2_result_gives_both_bounds_and_ambiguous_zero_executed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write(root / 'is_prime' / 'v2_result.json', {'mutation': {'engine': 'mutatest', 'score': None, 'killed': 27, 'survived': 4, 'executed': 32}})
            write(root / 'below_zero' / 'v2_result.json', {'mutation': {'engine': 'builtin', 'score': 50, 'killed': 1, 'survived': 1, 'executed': 2}})
            write(root / 'no_cands' / 'v2_result.json', {'mutation': {'engine': 'builtin', 'score': None, 'killed': 0, 'survived': 0, 'executed': 0}})
            write(root / 'no_tests' / 'v2_result.json', {'mutation': {'score': None, 'failure': None}})
            batch = recompute_batch(str(self.batch(root, [('is_prime', 'failed'), ('below_zero', 'usable'),
                                                          ('no_cands', 'failed'), ('no_tests', 'failed')])))
            by = {item['target']: item for item in batch['functions']}
            self.assertEqual(by['is_prime']['basis'], 'bounded')
            self.assertEqual(by['is_prime']['conservative'], 100 * 27 / 32)
            self.assertEqual(by['is_prime']['upper'], 87.5)
            self.assertEqual(by['below_zero']['conservative'], 50)
            self.assertEqual(by['no_cands']['basis'], 'ambiguous-zero-executed')
            self.assertEqual(by['no_tests']['basis'], 'no-mutation-result')
            self.assertEqual(batch['conservative']['excluded'], 0)
            self.assertEqual(batch['conservative']['average'], (100 * 27 / 32 + 50 + 0 + 0) / 4)
            self.assertEqual(batch['upper']['excluded'], 1)
            self.assertEqual(batch['upper']['average'], (87.5 + 50 + 0) / 3)
            self.assertEqual(batch['old']['average'], 50 / 4)
            text = format_markdown([batch])
            self.assertIn('保守值', text)
            self.assertIn('上限', text)

    def test_new_v2_result_v1_baseline_and_plain_knowledge_are_exact(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write(root / 'v2new' / 'v2_result.json', {'mutation': {'engine': 'builtin', 'score': 87.5, 'scoreVersion': 'mutation-score-v2',
                                                                   'counts': {'killed': 27, 'survived': 4, 'timeout': 1, 'error': 0, 'notRun': 0}}})
            write(root / 'v1' / 'loop' / '_run' / 'function_knowledge.json', {'qualityPolicy': {}, 'mutationScore': None})
            write(root / 'v1' / 'loop' / '_run' / 'quality_baseline.json', {'mutation': {'baselinePassed': True, 'counts': counts(6, 2, error=1, not_run=3)}})
            write(root / 'v1none' / 'loop' / '_run' / 'function_knowledge.json', {'qualityPolicy': {}, 'mutationScore': None})
            write(root / 'v1none' / 'loop' / '_run' / 'quality_baseline.json', {'mutation': {'baselinePassed': True, 'counts': counts(0, 0)}})
            write(root / 'plain' / 'function_knowledge.json', {'method': 'plain-llm', 'mutationScore': None,
                                                               'mutation': {'score': None, 'counts': counts(3, 1, timeout=1)}})
            write(root / 'plainfail' / 'function_knowledge.json', {'method': 'plain-llm', 'mutationScore': None})
            batch = recompute_batch(str(self.batch(root, [('v2new', 'usable'), ('v1', 'failed'), ('v1none', 'no-mutation-candidates'),
                                                          ('plain', 'failed'), ('plainfail', 'failed')])))
            by = {item['target']: item for item in batch['functions']}
            self.assertEqual([by[name]['basis'] for name in ('v2new', 'v1', 'plain')], ['exact'] * 3)
            self.assertEqual(by['v2new']['conservative'], 87.5)
            self.assertEqual((by['v1']['conservative'], by['v1']['incomplete']), (75, True))
            self.assertEqual(by['plain']['upper'], 80)
            self.assertTrue(by['v1none']['excludedConservative'] and by['v1none']['excludedUpper'])
            self.assertEqual((by['plainfail']['method'], by['plainfail']['basis']), ('plain', 'no-mutation-result'))
            self.assertEqual(batch['conservative']['excluded'], 1)
            self.assertEqual(batch['conservative']['average'], (87.5 + 75 + 80 + 0) / 4)

    def test_cli_writes_json_and_markdown(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'run'
            write(root / 'a' / 'v2_result.json', {'mutation': {'engine': 'builtin', 'score': 100, 'killed': 2, 'survived': 0, 'executed': 2}})
            self.batch(root, [('a', 'usable')])
            out_json, out_md = Path(tmp) / 'r.json', Path(tmp) / 'r.md'
            self.assertEqual(main([str(root), '--json', str(out_json), '--markdown', str(out_md)]), 0)
            self.assertEqual(json.loads(out_json.read_text(encoding='utf-8'))['batches'][0]['conservative']['average'], 100)
            self.assertIn('mutation-score-v2', out_md.read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
