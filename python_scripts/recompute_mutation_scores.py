"""Recompute mutation scores of existing result folders with mutation-score-v2 (read-only).

Usage: python recompute_mutation_scores.py <result folder> [...] [--json OUT] [--markdown OUT]

Every batch_manifest.json below the given folders is one batch; its targets are "all functions".
Per function the old recorded score and the mutation-score-v2 score are reported:

- exact: the stored counts include timeout/error/notRun (v1 quality_baseline.json, plain-LLM knowledge,
  v2_result.json written after PR #30);
- bounded: v2_result.json from before PR #30 keeps only killed/survived/executed, so executed-killed-survived
  mutants are unknown (timeout or error). Two values are reported and labelled, never one:
  conservative = every unknown counted as survived; upper = every unknown counted as timeout (killed);
- no mutation result: the function failed before mutation testing, or was not measured -> no score.

Averages: all functions, a function without a score counts as 0, a function whose denominator is 0
(no scorable mutants) is excluded and the number excluded is reported. An executed=0 record that cannot tell
"no candidates" from "baseline failed" is ambiguous: 0 in the conservative average, excluded from the upper one.
"""
import argparse
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mutation_score import MUTATION_SCORE_VERSION, score_mutation_counts  # noqa: E402

FULL_COUNTS = ('killed', 'survived', 'timeout', 'error', 'notRun')


def _read(path):
    try:
        with open(path, encoding='utf-8') as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return None


def _number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _count(value):
    return type(value) is int and value >= 0


def _first(directory, pattern):
    matches = sorted(glob.glob(os.path.join(directory, pattern), recursive=True))
    return matches[0] if matches else None


def _exact(counts):
    scored = score_mutation_counts(counts)
    return {'basis': 'exact', 'counts': scored['counts'], 'incomplete': scored['incomplete'],
            'conservative': scored['score'], 'upper': scored['score'],
            'excludedConservative': scored['score'] is None, 'excludedUpper': scored['score'] is None}


def _bounded(killed, survived, executed):
    unknown = executed - killed - survived
    conservative = score_mutation_counts({'killed': killed, 'survived': survived + unknown, 'timeout': 0, 'error': 0, 'notRun': 0})
    upper = score_mutation_counts({'killed': killed, 'survived': survived, 'timeout': unknown, 'error': 0, 'notRun': 0})
    return {'basis': 'bounded', 'counts': {'killed': killed, 'survived': survived, 'executed': executed, 'unknown': unknown},
            'conservative': conservative['score'], 'upper': upper['score'],
            'excludedConservative': conservative['score'] is None, 'excludedUpper': upper['score'] is None}


NO_RESULT = {'basis': 'no-mutation-result', 'conservative': None, 'upper': None,
             'excludedConservative': False, 'excludedUpper': False}
AMBIGUOUS = {'basis': 'ambiguous-zero-executed', 'conservative': None, 'upper': None,
             'excludedConservative': False, 'excludedUpper': True}


def _from_counts(counts, baseline_passed=None):
    """Exact when all five counts exist; executed=0 with an unknown baseline is ambiguous."""
    if not isinstance(counts, dict) or not all(_count(counts.get(field)) for field in FULL_COUNTS):
        return None
    if baseline_passed is False:
        return dict(NO_RESULT)
    if baseline_passed is None and counts.get('executed') == 0:
        return dict(AMBIGUOUS, counts={field: counts[field] for field in FULL_COUNTS})
    return _exact(counts)


def recompute_target(directory):
    """Return (method, old score, recomputed record) for one function's report directory."""
    v2 = _read(os.path.join(directory, 'v2_result.json'))
    if isinstance(v2, dict):
        mutation = v2.get('mutation') if isinstance(v2.get('mutation'), dict) else {}
        old = mutation.get('score') if _number(mutation.get('score')) else None
        if mutation.get('scoreVersion') == MUTATION_SCORE_VERSION and isinstance(mutation.get('counts'), dict):
            return 'v2', old, _from_counts(mutation['counts'], True) or dict(NO_RESULT)
        killed, survived, executed = mutation.get('killed'), mutation.get('survived'), mutation.get('executed')
        if all(_count(value) for value in (killed, survived, executed)) and killed + survived <= executed:
            if executed == 0:
                return 'v2', old, dict(AMBIGUOUS, counts={'killed': 0, 'survived': 0, 'executed': 0, 'unknown': 0})
            return 'v2', old, _bounded(killed, survived, executed)
        return 'v2', old, dict(NO_RESULT)
    knowledge_path = _first(directory, os.path.join('**', 'loop', '_run', 'function_knowledge.json')) \
        or _first(directory, 'function_knowledge.json') or _first(directory, os.path.join('**', 'function_knowledge.json'))
    knowledge = _read(knowledge_path) if knowledge_path else None
    knowledge = knowledge if isinstance(knowledge, dict) else {}
    old = knowledge.get('mutationScore') if _number(knowledge.get('mutationScore')) else None
    if 'qualityPolicy' in knowledge or _first(directory, os.path.join('**', 'quality_baseline.json')):
        baseline = _read(_first(directory, os.path.join('**', 'quality_baseline.json')) or '')
        run = baseline.get('mutation') if isinstance(baseline, dict) and isinstance(baseline.get('mutation'), dict) else None
        record = _from_counts(run.get('counts'), run.get('baselinePassed')) if run else None
        return 'v1', old, record or dict(NO_RESULT)
    mutation = knowledge.get('mutation') if isinstance(knowledge.get('mutation'), dict) else None
    if mutation is not None or knowledge.get('method') == 'plain-llm':
        return 'plain', old, (_from_counts(mutation.get('counts')) if mutation else None) or dict(NO_RESULT)
    return 'unknown', old, dict(NO_RESULT)


def _average(values):
    return sum(values) / len(values) if values else None


def recompute_batch(manifest_path):
    manifest = _read(manifest_path)
    if not isinstance(manifest, dict) or not isinstance(manifest.get('targets'), list):
        return None
    root = os.path.dirname(manifest_path)
    functions = []
    for target in manifest['targets']:
        report = target.get('reportDirectory')
        directory = os.path.join(root, report) if isinstance(report, str) and report else None
        method, old, record = recompute_target(directory) if directory and os.path.isdir(directory) else ('missing', None, dict(NO_RESULT))
        functions.append({'file': target.get('file'), 'target': target.get('target'), 'terminalStatus': target.get('terminalStatus'),
                          'method': method, 'oldScore': old, **record})
    def summary(key, excluded_key):
        kept = [item for item in functions if not item[excluded_key]]
        return {'average': _average([item[key] if item[key] is not None else 0 for item in kept]),
                'functions': len(kept), 'excluded': len(functions) - len(kept),
                'scored': sum(1 for item in kept if item[key] is not None)}
    old_kept = [item for item in functions if not item['excludedUpper'] or item['basis'] != 'exact']
    methods = sorted({item['method'] for item in functions})
    return {'manifest': manifest_path, 'methods': methods, 'functions': functions, 'total': len(functions),
            'old': {'average': _average([item['oldScore'] if item['oldScore'] is not None else 0 for item in functions]),
                    'scored': sum(1 for item in functions if item['oldScore'] is not None), 'functions': len(old_kept)},
            'conservative': summary('conservative', 'excludedConservative'), 'upper': summary('upper', 'excludedUpper'),
            'bounded': any(item['basis'] in ('bounded', 'ambiguous-zero-executed') for item in functions)}


def discover(paths):
    manifests = []
    for path in paths:
        if os.path.isfile(path) and os.path.basename(path) == 'batch_manifest.json':
            manifests.append(os.path.abspath(path))
        else:
            manifests.extend(os.path.abspath(item) for item in glob.glob(os.path.join(path, '**', 'batch_manifest.json'), recursive=True))
    return sorted(set(manifests))


def _pct(value):
    return '—' if value is None else f'{value:.2f}%'


def _cell(item, key):
    return '排除（分母 0）' if item['excluded' + key.capitalize()] else _pct(item[key])


def format_markdown(batches, base=None):
    lines = ['# 突變分數離線重算（mutation-score-v2）', '',
             '規則：分子＝killed＋timeout；分母＝killed＋survived＋timeout；error 與 notRun 不計分。'
             '平均＝所有函式（沒有分數算 0），分母為 0 的函式排除並列出題數。', '',
             '舊的 v2_result.json 只有 killed／survived／executed，無法分出逾時與錯誤：**保守值**＝未知全部算存活；'
             '**上限**＝未知全部算逾時（被殺）。兩個值都列出。', '',
             '| 批次 | 方法 | 函式 | 舊平均（失敗算 0） | 新平均・保守值 | 新平均・上限 | 排除（保守／上限） | 舊有分數／新有分數（保守） |',
             '| --- | --- | ---: | ---: | ---: | ---: | --- | --- |']
    for batch in batches:
        name = os.path.relpath(os.path.dirname(batch['manifest']), base) if base else os.path.dirname(batch['manifest'])
        lines.append(f"| `{name}` | {', '.join(batch['methods'])} | {batch['total']} | {_pct(batch['old']['average'])} | "
                     f"{_pct(batch['conservative']['average'])} | {_pct(batch['upper']['average'])} | "
                     f"{batch['conservative']['excluded']}／{batch['upper']['excluded']} | {batch['old']['scored']}／{batch['conservative']['scored']} |")
    for batch in batches:
        name = os.path.relpath(os.path.dirname(batch['manifest']), base) if base else os.path.dirname(batch['manifest'])
        changed = [item for item in batch['functions'] if item['oldScore'] != item['conservative'] or item['conservative'] != item['upper']
                   or item['excludedConservative'] or item['excludedUpper']]
        lines += ['', f'## `{name}`：分數有變或排除的函式（{len(changed)}／{batch["total"]}）', '',
                  '| 函式 | 舊終態 | 舊分數 | 新・保守值 | 新・上限 | 依據 | 計數 |', '| --- | --- | ---: | ---: | ---: | --- | --- |']
        for item in changed:
            counts = item.get('counts') or {}
            lines.append(f"| `{os.path.basename(str(item['file'] or ''))}` :: `{item['target']}` | {item['terminalStatus']} | {_pct(item['oldScore'])} | {_cell(item, 'conservative')} | "
                         f"{_cell(item, 'upper')} | {item['basis']} | {', '.join(f'{k} {v}' for k, v in counts.items())} |")
    return '\n'.join(lines) + '\n'


def main(argv=None):
    parser = argparse.ArgumentParser(description='Recompute mutation scores with mutation-score-v2 (read-only).')
    parser.add_argument('paths', nargs='+')
    parser.add_argument('--json')
    parser.add_argument('--markdown')
    args = parser.parse_args(argv)
    batches = [batch for batch in (recompute_batch(path) for path in discover(args.paths)) if batch]
    base = os.path.commonpath([os.path.abspath(path) for path in args.paths]) if args.paths else None
    if args.json:
        # Paths relative to the common folder: the report must not depend on this machine's absolute paths.
        portable = [{**batch, 'manifest': os.path.relpath(batch['manifest'], base).replace(os.sep, '/') if base else batch['manifest']}
                    for batch in batches]
        with open(args.json, 'w', encoding='utf-8') as handle:
            json.dump({'scoreVersion': MUTATION_SCORE_VERSION, 'batches': portable}, handle, ensure_ascii=False, indent=2)
    text = format_markdown(batches, base)
    if args.markdown:
        with open(args.markdown, 'w', encoding='utf-8') as handle:
            handle.write(text)
    else:
        sys.stdout.write(text)
    return 0


if __name__ == '__main__':
    sys.exit(main())
