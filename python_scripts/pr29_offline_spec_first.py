"""One-off PR29 demo. No model, target import, mutation, or recorded oracle reuse.

Supply --cases, --spec and --output; no local absolute paths are embedded.
The three hand-written implementations below were written from the explicitly
authored BMI specification in the demo spec JSON, not from the implementation.
"""
import argparse
import hashlib
import json
from pathlib import Path

from case_oracle_compare import reference_consensus
from spec_reference_runner import REQUEST_VERSION, run_batch

FORMULA = 'Compute BMI = weight_kg / (height_cm / 100) ** 2 and return (BMI rounded to 2 decimals, category).'
BOUNDARIES = 'For positive height: BMI < 18.5 means 體重過輕; 18.5 <= BMI < 24 means 健康體位; 24 <= BMI < 27 means 體重過重; BMI >= 27 means 肥胖.'
GUARD = '''    if not isinstance(weight_kg, (int, float)) or not isinstance(height_cm, (int, float)) or height_cm <= 0:
        raise SpecSilent()
'''
REFERENCES = [
    'def reference(weight_kg, height_cm):\n' + GUARD + '''    bmi = weight_kg / (height_cm / 100) ** 2
    if bmi < 18.5:
        category = '體重過輕'
    elif bmi < 24:
        category = '健康體位'
    elif bmi < 27:
        category = '體重過重'
    else:
        category = '肥胖'
    return round(bmi, 2), category
''',
    'def reference(weight_kg, height_cm):\n' + GUARD + '''    value = weight_kg * 10000 / height_cm ** 2
    if value >= 27:
        label = '肥胖'
    elif value >= 24:
        label = '體重過重'
    elif value >= 18.5:
        label = '健康體位'
    else:
        label = '體重過輕'
    return round(value, 2), label
''',
    'def reference(weight_kg, height_cm):\n' + GUARD + '''    meters = height_cm / 100
    value = weight_kg / (meters * meters)
    labels = ('體重過輕', '健康體位', '體重過重', '肥胖')
    index = sum(value >= threshold for threshold in (18.5, 24, 27))
    return round(value, 2), labels[index]
'''
]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cases', required=True, type=Path)
    parser.add_argument('--spec', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    options = parser.parse_args()
    before = digest(options.cases)
    specification = json.loads(options.spec.read_text(encoding='utf-8'))
    # These quotes authorize the hand-written demo; the production host uses basisSource.
    if not all(quote in specification['text'] for quote in (FORMULA, BOUNDARIES)):
        raise ValueError('This hand-written demo requires its explicitly authored BMI specification.')
    table = json.loads(options.cases.read_text(encoding='utf-8'))
    captured = [row for row in table['rows'] if row.get('actual', {}).get('kind') in ('return', 'raise')]
    samples = [{'index': index + 1, 'code': code} for index, code in enumerate(REFERENCES)]
    parameters = [{'name': name, 'kind': 'positional_or_keyword', 'default': None}
                  for name in ('weight_kg', 'height_cm')]
    # Only reference source + signature + inputs enter the isolated workers.
    execution = run_batch({'version': REQUEST_VERSION, 'samples': samples, 'parameters': parameters,
        'rows': [{'id': row['id'], **row['call']} for row in captured], 'phaseTimeoutSeconds': 110})
    if not all(sample['valid'] for sample in execution['validations']):
        raise ValueError('Hand-written reference failed AST validation.')
    by_id = {row['rowId']: row['results'] for row in execution['rows']}
    rows = []
    for row in table['rows']:
        actual = row.get('actual')
        if row['id'] not in by_id:
            rows.append({'rowId': row['id'], 'call': row['call'], 'classification': 'skipped-no-capture'})
            continue
        results = by_id[row['id']]
        comparison = reference_consensus({'results': results, 'actual': actual})
        rows.append({'rowId': row['id'], 'call': row['call'], 'actual': actual, 'references': results, **comparison})
    counts = {key: sum(row['classification'] == key for row in rows)
              for key in ('spec-matched', 'escalate', 'spec-ambiguous', 'skipped-no-capture')}
    if digest(options.cases) != before:
        raise RuntimeError('Recorded input changed during the read-only demo.')
    report = {'version': 'pr29-offline-demo-v1', 'caseTableSha256': before,
        'specificationSha256': digest(options.spec), 'specification': specification,
        'liveModelRequests': 0, 'targetImports': 0, 'usesRecordedOracleDecisions': False,
        'references': [{'sample': sample['index'], 'code': sample['code'], 'rules': [
            {'id': 'R1', 'quote': FORMULA}, {'id': 'R2', 'quote': BOUNDARIES}]} for sample in samples],
        'validSamples': 3, 'execution': execution['execution'], 'counts': counts, 'rows': rows,
        'note': 'escalate is pending existing pairwise confirmation, never a confirmed mismatch. '
                'This authored demo specification supplements the older generic docstring; no target body was used.'}
    options.output.parent.mkdir(parents=True, exist_ok=True)
    options.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(counts))


if __name__ == '__main__':
    main()
