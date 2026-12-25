# 遊戲引擎：在瀏覽器裡執行玩家的 Python，並提供檔案、requests、flask、sqlite3、asyncio 的練習版。
import sys, io, re, ast, json, types, inspect
from browser import self as _js, aio as _aio

FILE = "main.py"
LIMIT = 20000


class Out:
    def __init__(self):
        self.buf, self.size = [], 0

    def write(self, s):
        s = str(s)
        self.size += len(s)
        if self.size > LIMIT:
            raise RuntimeError("Too much output. Is a loop running forever?")
        self.buf.append(s)

    def flush(self):
        pass

    def text(self):
        return "".join(self.buf)


# ---------- json：補上 JSONDecodeError ----------
class JSONDecodeError(ValueError):
    pass


_raw_loads = json.loads


def _loads(s, **k):
    try:
        return _raw_loads(s, **k)
    except Exception as e:
        raise JSONDecodeError(str(e) or "Expecting value") from None


json.loads = _loads
json.load = lambda f, **k: _loads(f.read(), **k)
json.JSONDecodeError = JSONDecodeError

# ---------- 虛擬檔案 ----------
FS = {}


class VFile(io.StringIO):
    def __init__(self, name, mode):
        old = FS.get(name, "")
        super().__init__("" if "w" in mode or "x" in mode else old)
        self.vname, self.vmode = name, mode
        if "a" in mode:
            self.seek(0, 2)
        if "r" not in mode:
            FS[name] = self.getvalue()

    def write(self, s):
        if "r" in self.vmode and "+" not in self.vmode:
            raise io.UnsupportedOperation("not writable")
        n = super().write(s)
        FS[self.vname] = self.getvalue()
        return n

    def writelines(self, xs):
        for x in xs:
            self.write(x)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
        return False


def vopen(name, mode="r", encoding=None, newline=None, **k):
    name = str(name)
    if "r" in mode and name not in FS:
        raise FileNotFoundError(2, "No such file or directory", name)
    return VFile(name, mode)


def module(name, **members):
    m = types.ModuleType(name)
    for k, v in members.items():
        setattr(m, k, v)
    sys.modules[name] = m
    return m


# ---------- asyncio ----------
class Pending:
    runs = []


async def _sleep(sec=0, result=None):
    await _js.pySleep(sec * 1000)
    return result


class Task:
    """包住一個 coroutine：建立時立刻開始跑，之後可以 await。"""

    def __init__(self, coro):
        self.box = {}
        box = self.box

        async def go():
            try:
                box["v"] = await coro
            except BaseException as e:
                box["e"] = e
            done.done()

        done = self.p = _js.pyDefer()
        _aio.run(go())

    async def wait(self):
        await self.p
        if "e" in self.box:
            raise self.box["e"]
        return self.box["v"]


async def _gather(*cs, return_exceptions=False):
    tasks = [Task(c) for c in cs]
    res = []
    for t in tasks:
        try:
            res.append(await t.wait())
        except Exception as e:
            if not return_exceptions:
                raise
            res.append(e)
    return res


async def _wait_for(coro, timeout):
    t = Task(coro)
    left = timeout
    while left > 0:
        if t.box:
            return await t.wait()
        await _js.pySleep(10)
        left -= 0.01
    if t.box:
        return await t.wait()
    raise TimeoutError()


class Semaphore:
    def __init__(self, n=1):
        self.n = n

    async def acquire(self):
        while self.n <= 0:
            await _js.pySleep(4)
        self.n -= 1

    def release(self):
        self.n += 1

    async def __aenter__(self):
        await self.acquire()
        return self

    async def __aexit__(self, *a):
        self.release()


def _arun(coro):
    Pending.runs.append(Task(coro))


module("asyncio", sleep=_sleep, gather=_gather, wait_for=_wait_for, Semaphore=Semaphore, run=_arun,
       create_task=lambda c: Task(c).wait(), TimeoutError=TimeoutError)


def _tsleep(sec):
    """真的停一下（最多 0.3 秒，避免把練習環境卡住）。"""
    end = _js.performance.now() + min(sec, 0.3) * 1000
    while _js.performance.now() < end:
        pass


import time as _time
_time.sleep = _tsleep


# ---------- requests ----------
class RequestException(IOError):
    pass


class HTTPError(RequestException):
    pass


class ConnError(RequestException):
    pass


class Timeout(RequestException):
    pass


class Response:
    def __init__(self, status, data):
        self.status_code, self._data = status, data
        self.text = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
        self.ok = status < 400
        self.headers = {"Content-Type": "application/json"}

    def json(self):
        return _loads(self.text)

    def raise_for_status(self):
        if self.status_code >= 400:
            raise HTTPError(f"{self.status_code} Error")

    def __repr__(self):
        return f"<Response [{self.status_code}]>"


USERS = [{"id": 1, "name": "Slink", "city": "Taipei", "score": 88},
         {"id": 2, "name": "Tess", "city": "Taichung", "score": 95},
         {"id": 3, "name": "Hawk", "city": "Taipei", "score": 72}]
WEATHER = {"Taipei": {"temp": 31, "rain": 80}, "Taichung": {"temp": 28, "rain": 10}, "Kaohsiung": {"temp": 33, "rain": 40}}
NET = {"calls": [], "flaky": 0}


def _http(method, url, params=None, json=None, timeout=None, headers=None, **k):
    from urllib.parse import urlparse, parse_qs
    NET["calls"].append((method, url, params))
    u = urlparse(url)
    if u.netloc != "api.dojo.test":
        raise ConnError(f"cannot find host {u.netloc} (the practice network only has api.dojo.test)")
    q = {a: b[0] for a, b in parse_qs(u.query).items()}
    q.update({a: str(b) for a, b in (params or {}).items()})
    path = u.path.rstrip("/")
    if path == "/weather":
        c = q.get("city")
        return Response(200, dict(city=c, **WEATHER[c])) if c in WEATHER else Response(404, {"error": "city not found"})
    if path == "/users" and method == "GET":
        return Response(200, [x for x in USERS if "city" not in q or x["city"] == q["city"]])
    if path == "/users" and method == "POST":
        return Response(201, dict(id=4, **(json or {})))
    if path.startswith("/users/"):
        for x in USERS:
            if str(x["id"]) == path[7:]:
                return Response(200, x)
        return Response(404, {"error": "user not found"})
    if path == "/items":
        p = int(q.get("page", 1))
        return Response(200, {"items": [f"item{i}" for i in range(p * 3 - 2, p * 3 + 1)][:1 if p == 3 else 3] if p <= 3 else [],
                              "next": p + 1 if p < 3 else None})
    if path == "/flaky":
        NET["flaky"] += 1
        return Response(503, {"error": "busy"}) if NET["flaky"] % 3 else Response(200, {"ok": True})
    if path == "/slow":
        raise Timeout("Read timed out.")
    return Response(404, {"error": "not found"})


_exc = module("requests.exceptions", RequestException=RequestException, HTTPError=HTTPError,
              ConnectionError=ConnError, Timeout=Timeout)
module("requests", get=lambda url, params=None, **k: _http("GET", url, params, **k),
       post=lambda url, json=None, **k: _http("POST", url, json=json, **k),
       RequestException=RequestException, HTTPError=HTTPError, ConnectionError=ConnError, Timeout=Timeout,
       Response=Response, exceptions=_exc)


# ---------- flask ----------
class _Request:
    method = path = None
    args, _json = {}, None

    @property
    def json(self):
        return self._json

    def get_json(self, silent=False, force=False):
        return self._json


_request = _Request()


class Abort(Exception):
    pass


def _abort(code, description=""):
    raise Abort(code, description)


class ClientResponse(Response):
    def __init__(self, status, data):
        super().__init__(status, data)
        self.data = self.text

    @property
    def json(self):
        return None if isinstance(self._data, str) else _loads(self.text)

    def get_json(self):
        return self.json


class Flask:
    def __init__(self, name="app", **k):
        self.name, self.routes, self.handlers, self.config = name, [], {}, {}

    def route(self, rule, methods=("GET",)):
        def deco(f):
            pat = re.sub(r"<int:(\w+)>", lambda m: "(?P<" + m.group(1) + ">[0-9]+)", rule)
            pat = re.sub(r"(?<!P)<(?:string:)?(\w+)>", lambda m: "(?P<" + m.group(1) + ">[^/]+)", pat)
            ints = re.findall(r"<int:(\w+)>", rule)
            self.routes.append((re.compile("^" + pat + "$"), ints, [m.upper() for m in methods], f))
            return f
        return deco

    def get(self, rule):
        return self.route(rule, ["GET"])

    def post(self, rule):
        return self.route(rule, ["POST"])

    def put(self, rule):
        return self.route(rule, ["PUT"])

    def patch(self, rule):
        return self.route(rule, ["PATCH"])

    def delete(self, rule):
        return self.route(rule, ["DELETE"])

    def errorhandler(self, code):
        def deco(f):
            self.handlers[code] = f
            return f
        return deco

    def run(self, **k):
        print(" * Practice server: send requests with app.test_client()")

    def test_client(self):
        return Client(self)

    def _wrap(self, r):
        status = 200
        if isinstance(r, tuple):
            r, status = r[0], r[1]
        if isinstance(r, ClientResponse):
            return ClientResponse(status if status != 200 else r.status_code, r._data)
        if r is None:
            raise TypeError("the route function returned nothing (None)")
        return ClientResponse(status, r)

    def handle(self, method, url, body):
        from urllib.parse import urlparse, parse_qs, unquote
        u = urlparse(url)
        _request.method, _request.path, _request._json = method, u.path, body
        _request.args = {a: b[0] for a, b in parse_qs(u.query).items()}
        seen = False
        for pat, ints, methods, f in self.routes:
            m = pat.match(unquote(u.path))
            if not m:
                continue
            seen = True
            if method in methods:
                kw = {a: int(b) if a in ints else b for a, b in m.groupdict().items()}
                try:
                    return self._wrap(f(**kw))
                except Abort as e:
                    return self._fail(e.args[0], e)
        return self._fail(405 if seen else 404, None)

    def _fail(self, code, e):
        if code in self.handlers:
            return self._wrap(self.handlers[code](e))
        return ClientResponse(code, f"{code} error")


class Client:
    def __init__(self, app):
        self.app = app

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _verb(v):
    def send(self, url, json=None, query_string=None):
        if query_string:
            from urllib.parse import urlencode
            url += "?" + urlencode(query_string)
        return self.app.handle(v, url, None if json is None else _loads(_dumps(json)))
    return send


_dumps = json.dumps
for _v in ("GET", "POST", "PUT", "PATCH", "DELETE"):
    setattr(Client, _v.lower(), _verb(_v))

module("flask", Flask=Flask, request=_request, abort=_abort,
       jsonify=lambda *a, **k: ClientResponse(200, k or (a[0] if len(a) == 1 else list(a))))


# ---------- sqlite3（底層是 SQLite 編譯成的 JavaScript） ----------
class SqlError(Exception):
    pass


class OperationalError(SqlError):
    pass


class IntegrityError(SqlError):
    pass


class Row:
    def __init__(self, cols, vals):
        self._c, self._v = cols, tuple(vals)

    def keys(self):
        return list(self._c)

    def __getitem__(self, k):
        return self._v[self._c.index(k)] if isinstance(k, str) else self._v[k]

    def __iter__(self):
        return iter(self._v)

    def __len__(self):
        return len(self._v)

    def __repr__(self):
        return f"<Row {dict(zip(self._c, self._v))}>"


class Cursor:
    def __init__(self, con):
        self.con, self.rows, self.cols, self.lastrowid, self.rowcount = con, [], [], None, -1

    @property
    def description(self):
        return [(c, None, None, None, None, None, None) for c in self.cols] or None

    def execute(self, sql, params=()):
        word = (sql.split() or [""])[0].upper()
        if word in ("INSERT", "UPDATE", "DELETE", "REPLACE") and not self.con.tx:
            self.con._raw("BEGIN")
            self.con.tx = True
        if isinstance(params, dict):
            params = {":" + k: v for k, v in params.items()}
        elif not isinstance(params, (list, tuple)):
            raise SqlError("parameters are of unsupported type (a single parameter must be written (x,))")
        r = self.con._raw(sql, params)
        self.cols = r["cols"]
        self.rows = [tuple(x) for x in r["rows"]]
        self.rowcount = r["changes"]
        if word in ("INSERT", "REPLACE"):
            self.lastrowid = r["last"]
        return self

    def executemany(self, sql, seq):
        for p in seq:
            self.execute(sql, p)
        return self

    def _mk(self, x):
        return Row(self.cols, x) if self.con.row_factory is Row else x

    def fetchone(self):
        return self._mk(self.rows.pop(0)) if self.rows else None

    def fetchall(self):
        r, self.rows = [self._mk(x) for x in self.rows], []
        return r

    def __iter__(self):
        while self.rows:
            yield self.fetchone()

    def close(self):
        pass


class Connection:
    def __init__(self, name):
        self.id, self.tx, self.row_factory = _js.sqlOpen(), False, None

    def _raw(self, sql, params=()):
        r = _raw_loads(str(_js.sqlRun(self.id, sql, _dumps(params))))
        if "error" in r:
            raise (IntegrityError if "constraint" in r["error"] else OperationalError)(r["error"])
        return r

    def cursor(self):
        return Cursor(self)

    def execute(self, sql, params=()):
        return Cursor(self).execute(sql, params)

    def executemany(self, sql, seq):
        return Cursor(self).executemany(sql, seq)

    def executescript(self, sql):
        for s in sql.split(";"):
            if s.strip():
                self.execute(s)

    def commit(self):
        if self.tx:
            self._raw("COMMIT")
            self.tx = False

    def rollback(self):
        if self.tx:
            self._raw("ROLLBACK")
            self.tx = False

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, t, v, tb):
        self.rollback() if t else self.commit()
        return False


module("sqlite3", connect=lambda name=":memory:", **k: Connection(name), Row=Row, Error=SqlError,
       OperationalError=OperationalError, IntegrityError=IntegrityError)

# ---------- 執行與檢查 ----------
ZH = {
    "SyntaxError": "Python cannot read this line. Check colons, brackets and quotes.",
    "IndentationError": "Indentation problem: lines in one block must line up, and the line after a colon goes in by 4 spaces.",
    "NameError": "This name has not been defined. Check the spelling, or whether you forgot quotes or forgot to set the variable first.",
    "TypeError": "Wrong type: this does not work on this kind of data, or the number of arguments is wrong.",
    "ValueError": "Right type but wrong content, for example int('abc').",
    "IndexError": "Index out of range. In a list of length n, the last position is n-1.",
    "KeyError": "The dictionary has no such key. You can use .get(key, default) instead.",
    "AttributeError": "This object has no such attribute or method. Check its type first, and watch out for None.",
    "ZeroDivisionError": "Division by zero. Check the denominator first.",
    "UnboundLocalError": "The function assigns to this name, so Python treats it as local, but you read it before assigning.",
    "FileNotFoundError": "File not found. Check its name and path.",
    "ModuleNotFoundError": "Module not found. Check the spelling. The game has most of the standard library plus practice versions of requests and flask.",
    "RecursionError": "The recursion never stops: check the stopping condition and whether each call gets closer to it.",
    "EOFError": "input() has nothing left to read: you called input() more times than there are lines.",
}


def explain(e, src, skip=0):
    name, msg = type(e).__name__, str(e)
    if "Maximum call stack" in msg or "too much recursion" in msg:
        name, msg = "RecursionError", "maximum recursion depth exceeded"
    lines, frames = src.split("\n"), []
    tb = e.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename in (FILE, "<string>"):
            frames.append((tb.tb_lineno, tb.tb_frame.f_code.co_name))
        tb = tb.tb_next
    frames = frames[skip:]
    line = getattr(e, "lineno", None) if isinstance(e, SyntaxError) else None
    if line is None and frames:
        line = frames[-1][0]
    text = []
    if isinstance(e, SyntaxError) and line:
        text.append(f'  File "{FILE}", line {line}\n    ' + (lines[line - 1].strip() if line <= len(lines) else ""))
    else:
        if len(frames) > 8:
            frames = frames[:3] + frames[-3:]
        if frames:
            text.append("Traceback (most recent call last):")
        for n, fn in frames:
            text.append(f'  File "{FILE}", line {n}, in {fn}\n    ' + (lines[n - 1].strip() if 0 < n <= len(lines) else ""))
    text.append(f"{name}: {msg}" if msg else name)
    tip = ZH.get(name, "")
    if not tip:
        for k in type(e).__mro__:
            if k.__name__ in ZH:
                tip = ZH[k.__name__]
                break
    return {"type": name, "msg": msg, "line": line, "trace": "\n".join(text), "tip": tip}


def execute(src, stdin, out):
    feed = list(stdin)

    def _input(prompt=""):
        if prompt:
            out.write(prompt)
        if not feed:
            raise EOFError("EOF when reading a line")
        x = feed.pop(0)
        out.write(x + "\n" if prompt else "")
        return x

    ns = {"__name__": "__main__", "input": _input, "open": vopen}
    old = sys.stdout
    sys.stdout = out
    try:
        exec(src, ns)
    finally:
        sys.stdout = old
    return ns


def strip_comments(src):
    return "\n".join(re.sub(r"(^|\s)#.*$", "", x) for x in src.split("\n"))


def show(x):
    try:
        r = repr(x)
    except Exception as e:
        r = f"<cannot display: {e}>"
    return r if len(r) <= 400 else r[:400] + "…"


def same(a, b):
    if isinstance(a, bool) != isinstance(b, bool):
        return False
    if isinstance(a, float) or isinstance(b, float):
        try:
            return abs(a - b) < 1e-6
        except TypeError:
            return False
    return type(a) == type(b) and a == b if isinstance(b, (list, tuple, dict, str)) else a == b


async def settle():
    while Pending.runs:
        await Pending.runs.pop(0).wait()


async def job(req):
    req = _raw_loads(str(req))
    src, res = req["src"], {"id": req["id"], "err": None, "tests": []}
    FS.clear()
    FS.update(req.get("files") or {})
    NET["calls"], NET["flaky"], Pending.runs = [], 0, []
    out, ns, old = Out(), {}, sys.stdout
    try:
        ns = execute(src, req.get("stdin") or [], out)
        sys.stdout = out
        await settle()
    except BaseException as e:
        res["err"] = explain(e, src)
    finally:
        sys.stdout = old
    res["out"] = out.text()
    if req.get("tests"):
        def rerun(*stdin):
            o = Out()
            execute(src, [str(x) for x in stdin], o)
            return [x.rstrip() for x in o.text().rstrip().split("\n")]

        def raises(kind, f, *a, **k):
            try:
                f(*a, **k)
            except kind:
                return True
            except Exception as e:
                return f"it raised {type(e).__name__}"
            return "no exception was raised"

        def printed(f, *a, **k):
            o, prev = Out(), sys.stdout
            sys.stdout = o
            try:
                f(*a, **k)
            finally:
                sys.stdout = prev
            return o.text().rstrip("\n")

        ns.update(OUT=res["out"].rstrip(), LINES=[x.rstrip() for x in res["out"].rstrip().split("\n")],
                  SRC=strip_comments(src), rerun=rerun, raises=raises, printed=printed, FS=FS, NET=NET,
                  uses=lambda p: bool(re.search(p, strip_comments(src))))
        ready = None
        if not res["err"] and req.get("setup"):
            try:
                exec(req["setup"], ns)
            except BaseException as e:
                ready = explain(e, src)
        for label, expr, want in req["tests"]:
            t = {"label": label, "expr": expr, "ok": False}
            if res["err"] or ready:
                t["why"] = "The program failed before this could be checked" if res["err"] else (ready["type"] + ": " + ready["msg"])
            else:
                quiet, prev = Out(), sys.stdout
                try:
                    sys.stdout = quiet
                    got = eval(expr, ns)
                    if inspect.isawaitable(got) or "Promise" in str(type(got)) or "coroutine" in str(type(got)):
                        got = await got
                    exp = eval(want, ns) if want else True
                    t["ok"] = bool(same(got, exp)) if want else bool(got)
                    t["got"], t["want"] = show(got), show(exp)
                except BaseException as e:
                    x = explain(e, src, 1)
                    t["why"] = x["type"] + ": " + x["msg"] + (f" (line {x['line']})" if x["line"] else "")
                finally:
                    sys.stdout = prev
            res["tests"].append(t)
    _js.reply(_dumps(res))


def install(src):
    exec(src, {"module": module, "__name__": "mlkit", "vopen": vopen})


_js.pyInstall = install


def start(req):
    _aio.run(job(req))


_js.pyStart = start
