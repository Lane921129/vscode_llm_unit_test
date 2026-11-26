from datetime import datetime


def parse_year(value):
    if not value:
        return 0
    return datetime.strptime(value, '%Y-%m-%d').year
