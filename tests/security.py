import os, requests, uuid, subprocess

url = os.getenv("BASE_URL", "http://127.0.0.1:8080") + "/api/"


def send(c, action, ok=True, **data):
    r = c.post(url + action, json=data, headers={"x-club": "1"}, timeout=20)
    assert r.status_code == (200 if ok else 409), (action, r.status_code, r.text[:150])
    return r.json()


c = requests.Session()
a = requests.Session()
name = "mfa" + uuid.uuid4().hex[:9]
pw = "ClubDemo88"
send(c, "register", name=name, password=pw)
send(a, "login", name="desk", password=pw)
send(a, "v3/role", target=name, role="admin")
send(c, "login", name=name, password=pw)
secret = send(c, "v3/enroll", password=pw)["secret"]


def generate():
    return subprocess.check_output(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "api",
            "python",
            "-c",
            "import pyotp,sys,time; t=pyotp.TOTP(sys.stdin.read());time.sleep(31-time.time()%30) if time.time()%30>26 else None;print(t.now())",
        ],
        input=secret,
        text=True,
    ).strip()


otp = generate()
send(c, "v3/activate", otp=otp)
assert not c.get(url + "state").json()["name"]
send(c, "login", False, name=name, password=pw, code=otp)
import time

time.sleep(31 - time.time() % 30)
send(c, "login", name=name, password=pw, code=generate())
assert c.get(url + "state").json()["role"] == "admin"
send(a, "v3/disable", target=name)
assert not c.get(url + "state").json()["name"]
print("PASS admin authenticator, single use, suspension invalidation")
