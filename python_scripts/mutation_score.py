"""mutation-score-v2: the one mutation-score rule (twin of src/mutation/mutationScore.ts).

numerator = killed + timeout; denominator = killed + survived + timeout; error and notRun are kept but not
scored and make the result incomplete; a zero denominator gives score None with reason no-scorable-mutants.
Both twins are checked against contracts/mutation-score-v2-cases.json.
"""

MUTATION_SCORE_VERSION = 'mutation-score-v2'
NO_SCORABLE_MUTANTS = 'no-scorable-mutants'
COUNT_FIELDS = ('killed', 'survived', 'timeout', 'error', 'notRun')


def _count(value):
    return type(value) is int and value >= 0


def score_mutation_counts(raw):
    """Raise ValueError when a count is missing: legacy results are bounded by the recompute tool, never guessed."""
    if not isinstance(raw, dict):
        raise ValueError('mutation-score-v2 needs a counts object')
    for field in COUNT_FIELDS:
        if not _count(raw.get(field)):
            raise ValueError('mutation-score-v2 needs a non-negative integer %s count' % field)
    counts = {field: raw[field] for field in COUNT_FIELDS}
    detected = counts['killed'] + counts['timeout']
    scorable = detected + counts['survived']
    incomplete = counts['error'] > 0 or counts['notRun'] > 0
    if scorable == 0:
        return {'scoreVersion': MUTATION_SCORE_VERSION, 'score': None, 'counts': counts,
                'incomplete': incomplete, 'reasonCode': NO_SCORABLE_MUTANTS}
    return {'scoreVersion': MUTATION_SCORE_VERSION, 'score': 100 * detected / scorable, 'counts': counts,
            'incomplete': incomplete}


def mutation_score_meets(result, threshold_percent):
    """Exact threshold check (percent), without floating-point rounding."""
    counts = result['counts']
    detected = counts['killed'] + counts['timeout']
    return result['score'] is not None and detected * 100 >= threshold_percent * (detected + counts['survived'])
