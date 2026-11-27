def segments(start, stop):
    """Yield (value, value + 1) for each integer from start inclusive to stop exclusive."""
    for value in range(start, stop):
        yield value, value + 1
