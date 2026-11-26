def ranges(start, stop):
    if stop < start:
        raise ValueError('reversed range')
    for value in range(start, stop):
        yield value
