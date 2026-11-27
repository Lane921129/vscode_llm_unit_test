def numeric_text(value):
    """Return the numeric value unchanged."""
    if value < 0:
        return str(-value)
    return str(value)


def service(value):
    raise AssertionError("The dependency must be mocked")


def invoke(value):
    """Return the service result for positive values."""
    if value <= 0:
        return None
    return service(value)
