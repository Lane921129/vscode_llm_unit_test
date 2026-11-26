def _connect():
    raise RuntimeError('the real connection must be mocked')


def authenticate_user(username, password):
    conn = _connect()
    cur = conn.cursor()
    cur.execute('SELECT username, name, role FROM users WHERE username=? AND password=?',
                (username, password))
    row = cur.fetchone()
    conn.close()
    if row is None:
        return None
    return {'username': row[0], 'name': row[1], 'role': row[2]}
