import os

"""Read-only, local, bounded burst test. Do not point this at production."""

import concurrent.futures, time, statistics, requests

url = os.environ.get("BASE_URL", "http://127.0.0.1:8080") + "/api/state"


def fetch(_):
    start = time.monotonic()
    r = requests.get(url, timeout=30)
    assert r.status_code == 200 and r.json()["name"] == "" and not r.json()["orders"]
    return time.monotonic() - start


with concurrent.futures.ThreadPoolExecutor(max_workers=100) as pool:
    start = time.monotonic()
    durations = list(pool.map(fetch, range(1000)))
    print(
        "100 workers · 1000 reads · elapsed %.2fs · p95 %.3fs · max %.3fs"
        % (
            time.monotonic() - start,
            statistics.quantiles(durations, n=100)[94],
            max(durations),
        )
    )
