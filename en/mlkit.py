# numpy、pandas、scikit-learn 的練習版：語法與真的套件相同，只收錄關卡會用到的功能，純 Python 實作。
import math, random as _r
from collections import Counter


def _flat(x):
    if isinstance(x, ndarray):
        return list(x.d), x.shape
    if isinstance(x, Series):
        return list(x.v), (len(x.v),)
    if isinstance(x, (list, tuple, range)):
        parts = [_flat(i) for i in x]
        if not parts:
            return [], (0,)
        if any(p[1] != parts[0][1] for p in parts):
            raise ValueError("setting an array element with a sequence. Every row must have the same length")
        return [v for p in parts for v in p[0]], (len(parts),) + parts[0][1]
    return [x], ()


def _prod(s):
    n = 1
    for i in s:
        n *= i
    return n


def _mk(d, shape):
    return d[0] if shape == () else ndarray(d, shape)


class ndarray:
    def __init__(self, d, shape):
        self.d, self.shape = d, tuple(shape)

    ndim = property(lambda s: len(s.shape))
    size = property(lambda s: len(s.d))

    @property
    def dtype(self):
        return "bool" if all(isinstance(x, bool) for x in self.d) else "int64" if all(isinstance(x, int) for x in self.d) else "float64"

    @property
    def T(self):
        if self.ndim < 2:
            return self
        r, c = self.shape
        return ndarray([self.d[i * c + j] for j in range(c) for i in range(r)], (c, r))

    def tolist(self):
        if self.ndim == 1:
            return list(self.d)
        return [row.tolist() for row in self]

    def __len__(self):
        return self.shape[0]

    def __iter__(self):
        for i in range(self.shape[0]):
            yield self[i]

    def __getitem__(self, k):
        if not isinstance(k, tuple):
            k = (k,)
        sizes, step = [], len(self.d)
        for n in self.shape:
            step = step // n if n else 0
            sizes.append(step)
        first = k[0]
        if isinstance(first, ndarray) and first.ndim == self.ndim > 1 and first.dtype == "bool":
            pick = [a for a, b in zip(self.d, first.d) if b]
            return ndarray(pick, (len(pick),))
        offs, shape = [0], []
        for ax, n in enumerate(self.shape):
            i = k[ax] if ax < len(k) else slice(None)
            if isinstance(i, int) and not isinstance(i, bool):
                if not -n <= i < n:
                    raise IndexError(f"index {i} is out of bounds for axis {ax} with size {n}")
                idx = [i % n]
            elif isinstance(i, slice):
                idx = list(range(n))[i]
                shape.append(len(idx))
            else:
                i = _flat(i)[0]
                idx = [j for j, b in enumerate(i) if b] if i and all(isinstance(b, bool) for b in i) else [j % n for j in i]
                shape.append(len(idx))
            offs = [o + j * sizes[ax] for o in offs for j in idx]
        return _mk([self.d[o] for o in offs], tuple(shape))

    def __setitem__(self, k, v):
        if isinstance(k, ndarray):
            self.d = [v if b else a for a, b in zip(self.d, k.d)]
            return
        pos = ndarray(list(range(len(self.d))), self.shape)[k]
        pos = pos.d if isinstance(pos, ndarray) else [pos]
        vals = _flat(v)[0]
        for n, p in enumerate(pos):
            self.d[p] = vals[n % len(vals)]

    def reshape(self, *s):
        s = list(s[0] if isinstance(s[0], (tuple, list)) else s)
        if -1 in s:
            s[s.index(-1)] = len(self.d) // -_prod(s)
        if _prod(s) != len(self.d):
            raise ValueError(f"cannot reshape array of size {len(self.d)} into shape {tuple(s)}")
        return ndarray(list(self.d), s)

    def flatten(self):
        return ndarray(list(self.d), (len(self.d),))

    ravel = flatten

    def copy(self):
        return ndarray(list(self.d), self.shape)

    def astype(self, t):
        return ndarray([t(x) for x in self.d], self.shape)

    def round(self, n=0):
        return ndarray([round(x, n) for x in self.d], self.shape)

    def _red(self, f, axis):
        if axis is None:
            return f(self.d)
        if self.ndim == 1:
            return f(self.d)
        r, c = self.shape
        if axis == 0:
            return ndarray([f(self.d[j::c]) for j in range(c)], (c,))
        return ndarray([f(self.d[i * c:i * c + c]) for i in range(r)], (r,))

    def sum(self, axis=None):
        return self._red(sum, axis)

    def mean(self, axis=None):
        return self._red(_mean, axis)

    def std(self, axis=None):
        return self._red(_std, axis)

    def var(self, axis=None):
        return self._red(lambda x: _std(x) ** 2, axis)

    def min(self, axis=None):
        return self._red(min, axis)

    def max(self, axis=None):
        return self._red(max, axis)

    def argmax(self, axis=None):
        return self._red(lambda x: x.index(max(x)), axis)

    def argmin(self, axis=None):
        return self._red(lambda x: x.index(min(x)), axis)

    def all(self):
        return all(self.d)

    def any(self):
        return any(self.d)

    def dot(self, o):
        return dot(self, o)

    __matmul__ = dot

    def __rmatmul__(self, o):
        return dot(array(o), self)

    def __repr__(self):
        return "array(" + repr([[_nice(x) for x in r] for r in self.tolist()] if self.ndim == 2 else [_nice(x) for x in self.d] if self.ndim == 1 else self.tolist()) + ")"

    def __str__(self):
        return repr(self)[6:-1]

    def __bool__(self):
        if len(self.d) != 1:
            raise ValueError("The truth value of an array with more than one element is ambiguous.")
        return bool(self.d[0])

    def __neg__(self):
        return self * -1

    def __abs__(self):
        return ndarray([abs(x) for x in self.d], self.shape)

    def __invert__(self):
        return ndarray([not x for x in self.d], self.shape)


def _nice(x):
    return round(x, 6) if isinstance(x, float) else x


def _mean(x):
    return sum(x) / len(x)


def _std(x):
    m = _mean(x)
    return math.sqrt(sum((i - m) ** 2 for i in x) / len(x))


def _bin(a, b, f):
    a, sa = _flat(a)
    b, sb = _flat(b)
    if sa == sb:
        return _mk([f(x, y) for x, y in zip(a, b)], sa)
    n = max(len(sa), len(sb))
    pa, pb = (1,) * (n - len(sa)) + sa, (1,) * (n - len(sb)) + sb
    out = []
    for i, j in zip(pa, pb):
        if i != j and 1 not in (i, j):
            raise ValueError(f"operands could not be broadcast together with shapes {sa} {sb}")
        out.append(max(i, j))
    res = []
    for k in range(_prod(out)):
        ia = ib = 0
        ma = mb = 1
        for d in range(n - 1, -1, -1):
            c = k % out[d]
            k //= out[d]
            if pa[d] != 1:
                ia += c * ma
            if pb[d] != 1:
                ib += c * mb
            ma *= pa[d]
            mb *= pb[d]
        res.append(f(a[ia], b[ib]))
    return _mk(res, tuple(out))


_OPS = {"add": lambda a, b: a + b, "sub": lambda a, b: a - b, "mul": lambda a, b: a * b, "truediv": lambda a, b: a / b,
        "pow": lambda a, b: a ** b, "mod": lambda a, b: a % b, "floordiv": lambda a, b: a // b}
_CMP = {"eq": lambda a, b: a == b, "ne": lambda a, b: a != b, "lt": lambda a, b: a < b, "gt": lambda a, b: a > b,
        "le": lambda a, b: a <= b, "ge": lambda a, b: a >= b, "and": lambda a, b: a and b, "or": lambda a, b: a or b}


def _install_ops(cls, call):
    for table in (_OPS, _CMP):
        for name, f in table.items():
            setattr(cls, f"__{name}__", (lambda f: lambda s, o: call(s, o, f))(f))
    for name, f in _OPS.items():
        setattr(cls, f"__r{name}__", (lambda f: lambda s, o: call(s, o, lambda a, b: f(b, a)))(f))


_install_ops(ndarray, _bin)


def array(x, dtype=None):
    a = _mk(*_flat(x))
    return a.astype(dtype) if dtype else a


def dot(a, b):
    a, b = array(a), array(b)
    if a.shape[-1] != b.shape[0]:
        raise ValueError(f"shapes {a.shape} and {b.shape} not aligned: {a.shape[-1]} != {b.shape[0]}")
    if a.ndim == 1 and b.ndim == 1:
        return sum(x * y for x, y in zip(a.d, b.d))
    A = [list(a.d)] if a.ndim == 1 else a.tolist()
    B = [list(b.d)] if b.ndim == 1 else b.T.tolist()
    d = [sum(x * y for x, y in zip(r, c)) for r in A for c in B]
    return ndarray(d, (() if a.ndim == 1 else (len(A),)) + (() if b.ndim == 1 else (len(B),)))


def _uf(f):
    def g(x):
        d, s = _flat(x)
        return _mk([f(i) for i in d], s)
    return g


def solve(A, b):
    A, b = array(A), array(b)
    n = len(A)
    M = [list(map(float, r)) + [float(v)] for r, v in zip(A.tolist(), b.d)]
    for i in range(n):
        p = max(range(i, n), key=lambda r: abs(M[r][i]))
        if abs(M[p][i]) < 1e-12:
            raise ValueError("Singular matrix")
        M[i], M[p] = M[p], M[i]
        for r in range(n):
            if r != i:
                k = M[r][i] / M[i][i]
                M[r] = [x - k * y for x, y in zip(M[r], M[i])]
    return ndarray([M[i][n] / M[i][i] for i in range(n)], (n,))


def _full(s, v):
    s = (s,) if isinstance(s, int) else tuple(s)
    return ndarray([v] * _prod(s), s)


def _rows(xs):
    return ndarray([v for x in xs for v in array(x).d], (sum(len(array(x)) if array(x).ndim > 1 else 1 for x in xs), array(xs[0]).shape[-1]))


def _concat(xs, axis=0):
    xs = [array(x) for x in xs]
    if xs[0].ndim == 1:
        return array([v for x in xs for v in x.d])
    return _rows(xs) if axis == 0 else _rows([x.T for x in xs]).T


def _unique(x, return_counts=False):
    c = Counter(_flat(x)[0])
    k = sorted(c)
    return (array(k), array([c[i] for i in k])) if return_counts else array(k)


def _where(c, a, b):
    return _bin(_bin(c, a, lambda x, y: (x, y)), b, lambda p, z: p[1] if p[0] else z)


def _rand(*s):
    return _full(s, 0)._red(lambda d: ndarray([_r.random() for _ in d], s), None)


_rng = module("numpy.random", seed=_r.seed, rand=_rand,
              randint=lambda a, b, size=1: ndarray([_r.randrange(a, b) for _ in range(size)], (size,)),
              normal=lambda m=0, s=1, size=1: ndarray([_r.gauss(m, s) for _ in range(size)], (size,)))
_red = lambda n: (lambda x, axis=None: getattr(array(x), n)(axis))
np = module("numpy", array=array, ndarray=ndarray, dot=dot, zeros=lambda s: _full(s, 0.0), ones=lambda s: _full(s, 1.0),
            full=_full, arange=lambda *a: array(list(range(*a))), eye=lambda n: ndarray([float(i == j) for i in range(n) for j in range(n)], (n, n)),
            linspace=lambda a, b, n=50: array([a + (b - a) * i / (n - 1) for i in range(n)]),
            exp=_uf(math.exp), log=_uf(math.log), sqrt=_uf(math.sqrt), abs=_uf(abs), tanh=_uf(math.tanh), sin=_uf(math.sin),
            maximum=lambda a, b: _bin(a, b, max), minimum=lambda a, b: _bin(a, b, min), where=_where, unique=_unique,
            clip=lambda x, a, b: _uf(lambda v: min(max(v, a), b))(x), concatenate=_concat,
            column_stack=lambda xs: _rows([x if array(x).ndim == 1 else array(x).T for x in xs]).T, vstack=_rows,
            argsort=lambda x: (lambda d: array(sorted(range(len(d)), key=lambda i: d[i])))(_flat(x)[0]),
            sort=lambda x: array(sorted(_flat(x)[0])), round=lambda x, n=0: _uf(lambda v: round(v, n))(x), pi=math.pi, nan=float("nan"),
            allclose=lambda a, b, atol=1e-6: all(abs(x - y) <= atol for x, y in zip(_flat(a)[0], _flat(b)[0])),
            random=_rng, linalg=module("numpy.linalg", solve=solve, norm=lambda x: math.sqrt(sum(i * i for i in _flat(x)[0]))),
            **{n: _red(n) for n in ("sum", "mean", "std", "var", "min", "max", "argmax", "argmin")})


# ---------- pandas ----------
def _na(x):
    return x is None or (isinstance(x, float) and x != x)


class Series:
    def __init__(self, v, index=None, name=None):
        if isinstance(v, dict):
            index, v = list(v), list(v.values())
        self.v = _flat(v)[0]
        self.index, self.name = list(index if index is not None else range(len(self.v))), name

    values = property(lambda s: array(s.v))
    shape = property(lambda s: (len(s.v),))
    ok = property(lambda s: [x for x in s.v if not _na(x)])

    def to_numpy(self):
        return array(self.v)

    def tolist(self):
        return list(self.v)

    def to_dict(self):
        return dict(zip(self.index, self.v))

    def _n(self, v):
        return Series(v, self.index, self.name)

    def __len__(self):
        return len(self.v)

    def __iter__(self):
        return iter(self.v)

    def __getitem__(self, k):
        if isinstance(k, Series):
            return Series([a for a, b in zip(self.v, k.v) if b], [a for a, b in zip(self.index, k.v) if b], self.name)
        return self.v[self.index.index(k)]

    def sum(self):
        return sum(self.ok)

    def mean(self):
        return _mean(self.ok)

    def std(self):
        m = self.mean()
        return math.sqrt(sum((x - m) ** 2 for x in self.ok) / (len(self.ok) - 1))

    def median(self):
        s = sorted(self.ok)
        n = len(s)
        return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2

    def min(self):
        return min(self.ok)

    def max(self):
        return max(self.ok)

    def count(self):
        return len(self.ok)

    def nunique(self):
        return len(set(self.ok))

    def unique(self):
        return list(dict.fromkeys(self.v))

    def idxmax(self):
        return self.index[self.v.index(max(self.ok))]

    def value_counts(self):
        return Series(dict(Counter(self.ok).most_common()))

    def isna(self):
        return self._n([_na(x) for x in self.v])

    def fillna(self, x):
        return self._n([x if _na(a) else a for a in self.v])

    def map(self, f):
        return self._n([f.get(a) if isinstance(f, dict) else f(a) for a in self.v])

    apply = map

    def astype(self, t):
        return self._n([t(a) for a in self.v])

    def isin(self, xs):
        return self._n([a in xs for a in self.v])

    def round(self, n=0):
        return self._n([round(a, n) for a in self.v])

    def sort_values(self, ascending=True):
        o = sorted(range(len(self.v)), key=lambda i: self.v[i], reverse=not ascending)
        return Series([self.v[i] for i in o], [self.index[i] for i in o], self.name)

    def head(self, n=5):
        return Series(self.v[:n], self.index[:n], self.name)

    def __invert__(self):
        return self._n([not x for x in self.v])

    def __repr__(self):
        return "\n".join(f"{i}    {_nice(v)}" for i, v in zip(self.index, self.v))


def _sop(s, o, f):
    o = o.v if isinstance(o, Series) else _flat(o)[0] if isinstance(o, (list, ndarray)) else [o] * len(s.v)
    return s._n([False if (_na(a) or _na(b)) and isinstance(f(1, 1), bool) else None if _na(a) or _na(b) else f(a, b) for a, b in zip(s.v, o)])


_install_ops(Series, _sop)


class DataFrame:
    def __init__(self, data, columns=None, index=None):
        if isinstance(data, list) and data and isinstance(data[0], dict):
            data = {k: [r.get(k) for r in data] for k in data[0]}
        elif not isinstance(data, dict):
            a = array(data).tolist()
            data = {c: [r[i] for r in a] for i, c in enumerate(columns)}
        self.c = {k: list(v) if not isinstance(v, (Series, ndarray)) else _flat(v)[0] for k, v in data.items()}
        n = len(next(iter(self.c.values()))) if self.c else 0
        self.index = list(index if index is not None else range(n))

    columns = property(lambda s: list(s.c))
    shape = property(lambda s: (len(s.index), len(s.c)))
    values = property(lambda s: s.to_numpy())

    def to_numpy(self):
        return array([list(r) for r in zip(*self.c.values())])

    def __len__(self):
        return len(self.index)

    def _pick(self, o):
        return DataFrame({k: [v[i] for i in o] for k, v in self.c.items()}, index=[self.index[i] for i in o])

    def __getitem__(self, k):
        if isinstance(k, str):
            if k not in self.c:
                raise KeyError(k)
            return Series(self.c[k], self.index, k)
        if isinstance(k, list):
            return DataFrame({c: self.c[c] for c in k}, index=self.index)
        return self._pick([i for i, b in enumerate(_flat(k)[0]) if b])

    def __setitem__(self, k, v):
        n = len(self.index)
        self.c[k] = _flat(v)[0] if isinstance(v, (list, Series, ndarray)) else [v] * n

    def head(self, n=5):
        return self._pick(range(min(n, len(self))))

    def drop(self, columns):
        columns = [columns] if isinstance(columns, str) else columns
        return DataFrame({k: v for k, v in self.c.items() if k not in columns}, index=self.index)

    def dropna(self):
        return self._pick([i for i in range(len(self)) if not any(_na(v[i]) for v in self.c.values())])

    def isna(self):
        return DataFrame({k: [_na(x) for x in v] for k, v in self.c.items()}, index=self.index)

    def sum(self):
        return Series({k: self[k].sum() for k in self.c})

    def mean(self):
        return Series({k: self[k].mean() for k in self.c})

    def sort_values(self, by, ascending=True):
        return self._pick(sorted(range(len(self)), key=lambda i: self.c[by][i], reverse=not ascending))

    def groupby(self, by):
        return Group(self, by)

    def to_dict(self, orient="dict"):
        rows = [dict(zip(self.c, r)) for r in zip(*self.c.values())]
        return rows if orient == "records" else {k: dict(zip(self.index, v)) for k, v in self.c.items()}

    def iterrows(self):
        return enumerate(self.to_dict("records"))

    def copy(self):
        return self._pick(range(len(self)))

    def __repr__(self):
        rows = [[""] + self.columns] + [[str(i)] + [str(_nice(x)) for x in r] for i, r in zip(self.index, zip(*self.c.values()))]
        w = [max(len(r[j]) for r in rows) for j in range(len(rows[0]))]
        return "\n".join("  ".join(x.rjust(k) for x, k in zip(r, w)) for r in rows)


class Group:
    def __init__(self, df, by, col=None):
        self.df, self.by, self.col = df, by, col

    def __getitem__(self, col):
        return Group(self.df, self.by, col)

    def agg(self, how):
        keys = sorted(set(self.df.c[self.by]))
        s = Series([getattr(self.df[self.df[self.by] == k][self.col], how)() for k in keys], keys, self.col)
        return s

    def mean(self):
        return self.agg("mean")

    def sum(self):
        return self.agg("sum")

    def count(self):
        return self.agg("count")

    def max(self):
        return self.agg("max")

    def size(self):
        return Group(self.df, self.by, self.by).agg("count")


def _num(x):
    if x == "":
        return None
    for t in (int, float):
        try:
            return t(x)
        except ValueError:
            pass
    return x


def read_csv(f):
    import csv
    rows = list(csv.reader((vopen(f) if isinstance(f, str) else f).read().strip().split("\n")))
    return DataFrame({c: [_num(r[i].strip()) for r in rows[1:]] for i, c in enumerate(rows[0])})


def get_dummies(df, columns):
    d = {k: v for k, v in df.c.items() if k not in columns}
    for c in columns:
        for k in sorted(set(df.c[c])):
            d[f"{c}_{k}"] = [int(x == k) for x in df.c[c]]
    return DataFrame(d, index=df.index)


module("pandas", DataFrame=DataFrame, Series=Series, read_csv=read_csv, get_dummies=get_dummies, isna=_na)


# ---------- scikit-learn ----------
def _X(X):
    X = X.to_numpy() if isinstance(X, DataFrame) else array(X)
    if X.ndim != 2:
        raise ValueError("Expected 2D array, got 1D array instead. X must be 2-D: one row per example")
    return X.tolist()


def _take(x, o):
    if isinstance(x, DataFrame):
        return x._pick(o)
    if isinstance(x, Series):
        return Series([x.v[i] for i in o], [x.index[i] for i in o], x.name)
    return array(x)[o] if isinstance(x, ndarray) else [x[i] for i in o]


def train_test_split(*arrs, test_size=0.25, random_state=None, stratify=None):
    n = len(arrs[0])
    o = list(range(n))
    _r.Random(random_state).shuffle(o)
    k = math.ceil(n * test_size)
    if stratify is not None:
        y, te = _flat(stratify)[0], []
        for c in sorted(set(y)):
            g = [i for i in o if y[i] == c]
            te += g[:round(len(g) * test_size)]
        tr = [i for i in o if i not in te]
    else:
        te, tr = o[:k], o[k:]
    return [_take(a, idx) for a in arrs for idx in (tr, te)]


class Est:
    def __init__(self, **k):
        for a, b in {**self.defaults, **k}.items():
            setattr(self, a, b)

    defaults = {}

    def clone(self):
        return type(self)(**{k: getattr(self, k) for k in self.defaults})

    def _need(self, attr):
        if not hasattr(self, attr):
            raise ValueError("This model is not fitted yet. Call fit() first")

    def score(self, X, y):
        return accuracy_score(y, self.predict(X))

    def __repr__(self):
        return type(self).__name__ + "()"


class LinearRegression(Est):
    def fit(self, X, y):
        A = array([[1.0] + r for r in _X(X)])
        w = solve(A.T @ A + 1e-9 * np.eye(len(A[0])), A.T @ array(_flat(y)[0]))
        self.intercept_, self.coef_ = w[0], w[1:]
        return self

    def predict(self, X):
        self._need("coef_")
        return array(_X(X)) @ self.coef_ + self.intercept_

    def score(self, X, y):
        return r2_score(y, self.predict(X))


class LogisticRegression(Est):
    defaults = {"C": 1.0, "max_iter": 100, "random_state": None}

    def fit(self, X, y):
        X, y = _X(X), _flat(y)[0]
        self.classes_ = array(sorted(set(y)))
        n, m = len(X), len(X[0])
        mu = [_mean([r[j] for r in X]) for j in range(m)]
        sd = [_std([r[j] for r in X]) or 1 for j in range(m)]
        Z = [[(r[j] - mu[j]) / sd[j] for j in range(m)] for r in X]
        self.W = []
        for c in self.classes_.d if len(self.classes_) > 2 else self.classes_.d[1:]:
            w, b = [0.0] * m, 0.0
            for _ in range(250):
                e = [_sig(b + sum(p * q for p, q in zip(w, z))) - (t == c) for z, t in zip(Z, y)]
                b -= sum(e) / n
                w = [w[j] - (sum(e[i] * Z[i][j] for i in range(n)) / n + w[j] / (self.C * n)) for j in range(m)]
            w = [w[j] / sd[j] for j in range(m)]
            self.W.append((w, b - sum(w[j] * mu[j] for j in range(m))))
        self.coef_, self.intercept_ = array([w for w, _ in self.W]), array([b for _, b in self.W])
        return self

    def predict_proba(self, X):
        self._need("W")
        out = []
        for r in _X(X):
            p = [_sig(b + sum(x * y for x, y in zip(w, r))) for w, b in self.W]
            p = [1 - p[0], p[0]] if len(p) == 1 else [i / sum(p) for i in p]
            out.append(p)
        return array(out)

    def predict(self, X):
        return array([self.classes_.d[p.index(max(p))] for p in self.predict_proba(X).tolist()])


def _sig(z):
    return 1 / (1 + math.exp(-max(-60, min(60, z))))


class KNeighborsClassifier(Est):
    defaults = {"n_neighbors": 5}

    def fit(self, X, y):
        self.X, self.y = _X(X), _flat(y)[0]
        return self

    def predict(self, X):
        self._need("X")
        out = []
        for r in _X(X):
            near = sorted(range(len(self.X)), key=lambda i: math.dist(r, self.X[i]))[:self.n_neighbors]
            out.append(Counter(self.y[i] for i in near).most_common(1)[0][0])
        return array(out)


def _gini(y):
    return 1 - sum((c / len(y)) ** 2 for c in Counter(y).values())


class DecisionTreeClassifier(Est):
    defaults = {"max_depth": None, "random_state": None}
    feats = None

    def fit(self, X, y):
        X, y = _X(X), _flat(y)[0]
        self.imp = [0.0] * len(X[0])
        self.tree = self._grow(X, y, 0)
        t = sum(self.imp) or 1
        self.feature_importances_ = array([i / t for i in self.imp])
        return self

    def _grow(self, X, y, d):
        top = Counter(y).most_common(1)[0][0]
        if len(set(y)) == 1 or (self.max_depth is not None and d >= self.max_depth):
            return top
        best, base = None, _gini(y)
        for j in self.feats or range(len(X[0])):
            vs = sorted(set(r[j] for r in X))
            for a, b in zip(vs, vs[1:]):
                t = (a + b) / 2
                L = [v for r, v in zip(X, y) if r[j] <= t]
                R = [v for r, v in zip(X, y) if r[j] > t]
                g = base - (len(L) * _gini(L) + len(R) * _gini(R)) / len(y)
                if best is None or g > best[0] + 1e-12:
                    best = (g, j, t)
        if best is None:
            return top
        g, j, t = best
        self.imp[j] += g * len(y)
        side = lambda f: self._grow([r for r in X if f(r[j])], [v for r, v in zip(X, y) if f(r[j])], d + 1)
        return (j, t, side(lambda v: v <= t), side(lambda v: v > t))

    def predict(self, X):
        self._need("tree")
        out = []
        for r in _X(X):
            n = self.tree
            while isinstance(n, tuple):
                n = n[2] if r[n[0]] <= n[1] else n[3]
            out.append(n)
        return array(out)

    def get_depth(self):
        f = lambda n: 1 + max(f(n[2]), f(n[3])) if isinstance(n, tuple) else 0
        return f(self.tree)


class RandomForestClassifier(Est):
    defaults = {"n_estimators": 10, "max_depth": None, "random_state": None}

    def fit(self, X, y):
        X, y, g = _X(X), _flat(y)[0], _r.Random(self.random_state)
        self.trees, m = [], len(X[0])
        for _ in range(min(self.n_estimators, 15)):
            o = [g.randrange(len(X)) for _ in X]
            t = DecisionTreeClassifier(max_depth=self.max_depth)
            t.feats = g.sample(range(m), max(1, round(math.sqrt(m) + 0.4)))
            self.trees.append(t.fit([X[i] for i in o], [y[i] for i in o]))
        k = len(self.trees)
        self.feature_importances_ = array([sum(t.feature_importances_[j] for t in self.trees) / k for j in range(m)])
        return self

    def predict(self, X):
        self._need("trees")
        return array([Counter(v).most_common(1)[0][0] for v in zip(*[t.predict(X).d for t in self.trees])])


class StandardScaler(Est):
    def fit(self, X, y=None):
        X = array(_X(X))
        self.mean_, self.scale_ = X.mean(axis=0), array([s or 1 for s in X.std(axis=0).d])
        return self

    def transform(self, X):
        self._need("mean_")
        return (array(_X(X)) - self.mean_) / self.scale_

    def fit_transform(self, X, y=None):
        return self.fit(X).transform(X)


class KMeans(Est):
    defaults = {"n_clusters": 8, "random_state": None, "n_init": 10}

    def fit(self, X, y=None):
        X, best = _X(X), None
        g = _r.Random(self.random_state)
        for _ in range(5):
            C = [X[g.randrange(len(X))]]
            while len(C) < self.n_clusters:
                C.append(max(X, key=lambda p: min(math.dist(p, c) for c in C)))
            for _ in range(20):
                L = [min(range(len(C)), key=lambda k: math.dist(p, C[k])) for p in X]
                C = [[_mean(col) for col in zip(*[p for p, l in zip(X, L) if l == k])] or C[k] for k in range(len(C))]
            s = sum(math.dist(p, C[l]) ** 2 for p, l in zip(X, L))
            if best is None or s < best[0]:
                best = (s, L, C)
        self.inertia_, self.labels_, self.cluster_centers_ = best[0], array(best[1]), array(best[2])
        return self

    def predict(self, X):
        C = self.cluster_centers_.tolist()
        return array([min(range(len(C)), key=lambda k: math.dist(p, C[k])) for p in _X(X)])

    def fit_predict(self, X):
        return self.fit(X).labels_


class Pipeline(Est):
    def __init__(self, steps):
        self.steps = steps

    def clone(self):
        return Pipeline([(n, s.clone()) for n, s in self.steps])

    def _t(self, X):
        for _, s in self.steps[:-1]:
            X = s.transform(X)
        return X

    def fit(self, X, y):
        for _, s in self.steps[:-1]:
            X = s.fit_transform(X)
        self.steps[-1][1].fit(X, y)
        return self

    def predict(self, X):
        return self.steps[-1][1].predict(self._t(X))

    def predict_proba(self, X):
        return self.steps[-1][1].predict_proba(self._t(X))


def make_pipeline(*s):
    return Pipeline([(type(x).__name__.lower(), x) for x in s])


def _yy(a, b):
    a, b = _flat(a)[0], _flat(b)[0]
    if len(a) != len(b):
        raise ValueError(f"Found input variables with inconsistent numbers of samples: [{len(a)}, {len(b)}]")
    return list(zip(a, b))


def accuracy_score(t, p):
    return _mean([int(a == b) for a, b in _yy(t, p)])


def precision_score(t, p, pos_label=1):
    z = [a == pos_label for a, b in _yy(t, p) if b == pos_label]
    return sum(z) / len(z) if z else 0.0


def recall_score(t, p, pos_label=1):
    return precision_score(p, t, pos_label)


def f1_score(t, p, pos_label=1):
    a, b = precision_score(t, p, pos_label), recall_score(t, p, pos_label)
    return 2 * a * b / (a + b) if a + b else 0.0


def confusion_matrix(t, p):
    z = _yy(t, p)
    k = sorted(set(i for q in z for i in q))
    return array([[z.count((a, b)) for b in k] for a in k])


def mean_squared_error(t, p):
    return _mean([(a - b) ** 2 for a, b in _yy(t, p)])


def mean_absolute_error(t, p):
    return _mean([abs(a - b) for a, b in _yy(t, p)])


def r2_score(t, p):
    z = _yy(t, p)
    m = _mean([a for a, _ in z])
    return 1 - sum((a - b) ** 2 for a, b in z) / sum((a - m) ** 2 for a, _ in z)


def cross_val_score(model, X, y, cv=5):
    n, res = len(X), []
    for f in range(cv):
        te = [i for i in range(n) if i % cv == f]
        tr = [i for i in range(n) if i % cv != f]
        res.append(model.clone().fit(_take(X, tr), _take(y, tr)).score(_take(X, te), _take(y, te)))
    return array(res)


module("sklearn")
module("sklearn.model_selection", train_test_split=train_test_split, cross_val_score=cross_val_score)
module("sklearn.linear_model", LinearRegression=LinearRegression, LogisticRegression=LogisticRegression)
module("sklearn.neighbors", KNeighborsClassifier=KNeighborsClassifier)
module("sklearn.tree", DecisionTreeClassifier=DecisionTreeClassifier)
module("sklearn.ensemble", RandomForestClassifier=RandomForestClassifier)
module("sklearn.cluster", KMeans=KMeans)
module("sklearn.preprocessing", StandardScaler=StandardScaler)
module("sklearn.pipeline", Pipeline=Pipeline, make_pipeline=make_pipeline)
module("sklearn.metrics", accuracy_score=accuracy_score, precision_score=precision_score, recall_score=recall_score, f1_score=f1_score,
       confusion_matrix=confusion_matrix, mean_squared_error=mean_squared_error, mean_absolute_error=mean_absolute_error, r2_score=r2_score)
