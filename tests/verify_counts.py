"""Verify all IDs from tests/accept.sh against PostgreSQL in the same project."""

import re, sys, subprocess

rows = []
for line in open(sys.argv[1]):
    m = re.fullmatch(
        r"(\d+) PASS width=(\d+) order=(\d+) competing=(\d+)", line.strip()
    )
    if m:
        rows.append(tuple(map(int, m.groups())))
assert sorted(x[0] for x in rows) == list(range(1, 101))
ids = [int(i) for _, _, a, b in rows for i in (a, b)]
assert len(set(ids)) == 200
query = (
    "select id,status,paid from orders where id in (" + ",".join(map(str, ids)) + ")"
)
data = subprocess.check_output(
    ["docker", "compose", "exec", "-T", "db", "psql", "-U", "postgres", "-Atc", query],
    text=True,
)
orders = {int(i): (s, int(v)) for i, s, v in [l.split("|") for l in data.splitlines()]}
for j, w, i, k in rows:
    assert orders[k] == ("cancelled", 0)
    assert orders[i] == (
        ("refunded", 0) if j % 2 else ("settled", round((3000 + j) * 1.2))
    )
    assert w == [320, 390, 768, 1024, 1440][j % 5]
print(
    "100 rounds · 200 distinct orders · 100 cancellations · 50 refunds · 50 settlements with totals verified"
)
