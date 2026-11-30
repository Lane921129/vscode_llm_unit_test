"""Original fixture: a text-in/text-out task, independent of contest source code."""


def solve(input_text: str) -> str:
    """Reverse count payload lines from multiline standard input, preserving spaces and blank lines.

    The first line gives a nonnegative count. The remaining lines must match it.
    Empty input returns an empty string; an invalid count raises ValueError.
    """
    lines = input_text.splitlines()
    if not lines:
        return ""
    count = int(lines[0])
    payload = lines[1:]
    if count < 0 or len(payload) != count:
        raise ValueError("payload count")
    return "\n".join(reversed(payload))
