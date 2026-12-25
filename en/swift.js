// 練習用的 Swift 直譯器：支援語言核心子集與一小部分 SwiftUI。不是 Apple 的編譯器，型別檢查在執行時進行。
const Swift = (() => {
  class SwErr extends Error { constructor(msg, line) { super(msg); this.line = line; } }
  class Thrown { constructor(v, line) { this.v = v; this.line = line; } }
  class Ret { constructor(v) { this.v = v; } }
  const BRK = { brk: 1 }, CONT = { cont: 1 }, FALL = { fall: 1 };
  class Dbl { constructor(v) { this.v = v; } }
  class Some { constructor(v) { this.v = v; } }
  class Dict { constructor(m) { this.m = m || new Map(); } }   // key 字串 -> [key, value]
  class SSet { constructor(m) { this.m = m || new Map(); } }
  class Range { constructor(a, b, closed) { this.a = a; this.b = b; this.closed = closed; } }
  class Tuple { constructor(v, l) { this.v = v; this.l = l; } }
  class Inst { constructor(t) { this.t = t; this.f = Object.create(null); } }
  class Enum { constructor(t, c, a) { this.t = t; this.c = c; this.a = a || []; } }
  class Fn { constructor(o) { Object.assign(this, o); } }
  class Type { constructor(o) { Object.assign(this, { props: [], methods: {}, statics: {}, inits: [], cases: [], conf: [], sup: null }, o); } }
  class UI { constructor(k, a, ch, mods) { this.k = k; this.a = a; this.ch = ch || []; this.mods = mods || []; } }
  class Bind { constructor(get, set) { this.get = get; this.set = set; } }

  // ---------- 詞法 ----------
  const OPS = ['...', '..<', '===', '!==', '&&', '||', '??', '->', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%='];
  function lex(src, line = 1) {
    const T = []; let i = 0, nl = true, sp = true;
    const push = (k, v) => { T.push({ k, v, line, nl, sp }); nl = false; sp = false; };
    while (i < src.length) {
      const c = src[i];
      if (c === '\n') { line++; nl = sp = true; i++; continue; }
      if (/\s/.test(c)) { sp = true; i++; continue; }
      if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i); if (e < 0) throw new SwErr('unterminated /* comment', line); line += src.slice(i, e).split('\n').length - 1; i = e + 2; sp = true; continue; }
      if (c === '"') {
        const multi = src.startsWith('"""', i), start = line, parts = []; let s = '';
        i += multi ? 3 : 1;
        for (;;) {
          if (i >= src.length || (!multi && src[i] === '\n')) throw new SwErr('unterminated string literal', start);
          if (multi ? src.startsWith('"""', i) : src[i] === '"') { i += multi ? 3 : 1; break; }
          if (src[i] === '\\') {
            const n = src[i + 1];
            if (n === '(') {
              let d = 1, j = i + 2, q = false;
              while (d && j < src.length) { if (src[j] === '"') q = !q; else if (!q && src[j] === '(') d++; else if (!q && src[j] === ')') d--; j++; }
              parts.push(s); s = ''; parts.push(new Parser(lex(src.slice(i + 2, j - 1), line)).expr()); i = j; continue;
            }
            s += { n: '\n', t: '\t', '"': '"', '\\': '\\', "'": "'", 0: '\0' }[n] ?? n; i += 2; continue;
          }
          if (src[i] === '\n') line++;
          s += src[i++];
        }
        parts.push(s);
        if (multi) {
          const ind = /\n([ \t]*)$/.exec(s)?.[1] ?? '';
          for (let k = 0; k < parts.length; k += 2) { if (!k) parts[k] = parts[k].replace(/^\n/, '\u0001').replace(new RegExp('\u0001' + ind), ''); parts[k] = parts[k].replace(new RegExp('\n' + ind, 'g'), '\n'); }
          parts[parts.length - 1] = parts[parts.length - 1].replace(/\n$/, '');
        }
        push('str', parts); continue;
      }
      let m = /^(0x[\da-fA-F_]+|\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?)/.exec(src.slice(i, i + 40));
      if (m) { const t = m[0].replace(/_/g, ''); push('num', m[2] || m[3] ? new Dbl(+t) : +t); i += m[0].length; continue; }
      m = /^([@#$]?[\p{L}_][\p{L}\p{N}_]*|\$\d+|`\w+`)/u.exec(src.slice(i, i + 80));
      if (m) { push('id', m[0].replace(/`/g, '')); i += m[0].length; continue; }
      const op = OPS.find(o => src.startsWith(o, i)) || c;
      if (!/[-+*/%=<>!&|?.,:;(){}\[\]\\]/.test(c)) throw new SwErr(`invalid character '${c}' in source file`, line);
      push('op', op); i += op.length;
      T[T.length - 1].spa = /\s/.test(src[i] ?? '\n');
    }
    nl = true; push('eof', 'end of file'); return T;
  }

  // ---------- 語法 ----------
  const MODS = new Set(['private', 'public', 'internal', 'fileprivate', 'open', 'final', 'static', 'mutating', 'nonmutating', 'override', 'lazy', 'weak', 'unowned', 'required', 'convenience', 'class', 'indirect']);
  const KW = new Set(['let', 'var', 'func', 'if', 'else', 'for', 'while', 'repeat', 'switch', 'case', 'default', 'return', 'struct', 'class', 'enum', 'protocol', 'extension', 'guard', 'in', 'is', 'as', 'do', 'catch', 'throw', 'break', 'continue', 'import', 'where', 'defer']);
  const PREC = { '||': 2, '&&': 3, '==': 4, '!=': 4, '<': 4, '>': 4, '<=': 4, '>=': 4, '===': 4, '!==': 4, '??': 5, is: 6, as: 6, '...': 7, '..<': 7, '+': 8, '-': 8, '*': 9, '/': 9, '%': 9 };
  class Parser {
    constructor(t) { this.t = t; this.p = 0; this.noTrail = 0; }
    get c() { return this.t[this.p]; }
    at(v) { return this.c.v === v && this.c.k !== 'str'; }
    eat(v) { if (this.at(v)) { this.p++; return true; } return false; }
    need(v) { if (!this.eat(v)) throw new SwErr(`expected '${v}' but found '${this.c.k === 'str' ? 'string' : this.c.v instanceof Dbl ? this.c.v.v : this.c.v}'`, this.c.line); }
    id() { if (this.c.k !== 'id') throw new SwErr(`expected a name but found '${this.c.v}'`, this.c.line); return this.t[this.p++].v; }
    program() { const b = []; while (this.c.k !== 'eof') { if (this.eat(';')) continue; b.push(this.stmt()); } return b; }
    block() { this.need('{'); const s = this.noTrail; this.noTrail = 0; const b = []; while (!this.at('}')) { if (this.c.k === 'eof') throw new SwErr("expected '}' at end of brace statement", this.c.line); if (this.eat(';')) continue; b.push(this.stmt()); } this.p++; this.noTrail = s; return b; }
    type() {
      let t; const some = this.eat('some') || this.eat('any');
      if (this.eat('[')) { const a = this.type(); if (this.eat(':')) { const b = this.type(); t = { n: 'Dictionary', g: [a, b] }; } else t = { n: 'Array', g: [a] }; this.need(']'); }
      else if (this.eat('(')) { const xs = []; while (!this.eat(')')) { if (this.t[this.p + 1].v === ':') { this.p += 2; } xs.push(this.type()); this.eat(','); } t = xs.length === 1 ? xs[0] : { n: '()', g: xs }; }
      else { if (this.c.k === 'id' && this.c.v[0] === '@') this.p++; this.eat('inout'); t = { n: this.id() }; while (this.eat('.')) t = { n: this.id() }; if (this.eat('<')) { t.g = [this.type()]; while (this.eat(',')) t.g.push(this.type()); this.need('>'); } }
      if (t.n === 'Optional') t = { n: '?', g: t.g };
      while ((this.at('?') || this.at('!')) && !this.c.sp) { this.p++; t = { n: '?', g: [t] }; }
      if (this.at('??') && !this.c.sp) { this.p++; t = { n: '?', g: [t] }; }
      this.eat('async'); this.eat('throws');
      if (this.eat('->')) { const r = this.type(); t = { n: 'fn', g: [r] }; }
      if (this.eat('&')) this.type();
      return t;
    }
    generics() { if (this.eat('<')) { const g = []; while (!this.eat('>')) { const n = this.id(); g.push(n); if (this.eat(':')) this.type(); this.eat(','); } return g; } return []; }
    where() { if (this.eat('where')) { do { this.type(); if (this.eat(':') || this.eat('==')) this.type(); } while (this.eat(',')); } }
    params() {
      const ps = []; this.need('(');
      while (!this.eat(')')) {
        let label = this.id(), name = label; if (this.c.k === 'id' && !this.at(':')) name = this.id();
        this.need(':'); const io = this.at('inout'); const ty = this.type(); const va = this.eat('...');
        ps.push({ label: label === '_' ? null : label, name, ty: va ? { n: 'Array', g: [ty] } : ty, io, va, def: this.eat('=') ? this.expr() : null });
        if (!this.at(')')) this.need(',');
      } return ps;
    }
    func(name, mods) {
      const line = this.c.line, g = this.generics(), ps = this.params(); this.eat('async'); const th = this.eat('throws'); this.eat('async');
      const ret = this.eat('->') ? this.type() : null; this.where();
      return { k: 'func', name, ps, ret, g, th, mods, line, body: this.at('{') ? this.block() : null };
    }
    varDecl(mods) {
      const line = this.c.line, mut = this.t[this.p++].v === 'var', ds = [];
      do {
        let pat = this.eat('(') ? (() => { const a = []; while (!this.eat(')')) { a.push(this.id()); this.eat(','); } return a; })() : this.id();
        const d = { k: 'var', pat, mut, mods, line, ty: this.eat(':') ? this.type() : null };
        if (this.eat('=')) d.init = this.expr();
        if (this.at('{') && !this.noTrail) {
          const n = this.t[this.p + 1].v, m = this.t[this.p + 2].v;
          if ((n === 'get' || n === 'set') && (m === '{' || m === 'set' || m === 'get' || m === '}')) {
            this.p++; while (!this.eat('}')) { const w = this.id(); let arg = 'newValue'; if (this.eat('(')) { arg = this.id(); this.need(')'); } if (this.at('{')) { d[w] = this.block(); d[w + 'Arg'] = arg; } else d.req = true; }
          } else if (n === 'didSet' || n === 'willSet') {
            this.p++; while (!this.eat('}')) { const w = this.id(); let arg = w === 'didSet' ? 'oldValue' : 'newValue'; if (this.eat('(')) { arg = this.id(); this.need(')'); } d[w] = this.block(); d[w + 'Arg'] = arg; }
          } else d.get = this.block();
        }
        ds.push(d);
      } while (this.eat(','));
      return ds.length === 1 ? ds[0] : { k: 'multi', ds };
    }
    typeDecl(kind, mods) {
      const line = this.c.line; let name = this.id(); while (this.eat('.')) name = this.id(); this.generics();
      const conf = []; if (this.eat(':')) do conf.push(this.type().n); while (this.eat(',') || this.eat('&')); this.where();
      const d = { k: 'type', kind, name, conf, line, mem: [] }; this.need('{'); const sv = this.noTrail; this.noTrail = 0;
      while (!this.eat('}')) {
        if (this.c.k === 'eof') throw new SwErr(`expected '}' in ${kind}`, line);
        const m = this.mods();
        if (this.at('case')) {
          this.p++; do { const c = { k: 'case', name: this.id(), as: [], line: this.c.line }; if (this.eat('(')) while (!this.eat(')')) { let l = null; if (this.t[this.p + 1].v === ':') { l = this.id(); this.p++; } c.as.push({ l, ty: this.type() }); this.eat(','); } if (this.eat('=')) c.raw = this.expr(); d.mem.push(c); } while (this.eat(','));
        } else if (this.at('init')) { this.p++; const fail = this.eat('?'); const f = this.func('init', m); f.fail = fail; d.mem.push(f); }
        else if (this.at('deinit')) { this.p++; this.block(); }
        else if (this.at('let') || this.at('var')) { const v = this.varDecl(m); d.mem.push(...(v.ds || [v])); }
        else if (this.at('func')) { this.p++; d.mem.push(this.func(this.c.k === 'op' ? this.t[this.p++].v : this.id(), m)); }
        else if (this.at('struct') || this.at('enum') || this.at('class')) { const k = this.t[this.p++].v; d.mem.push(this.typeDecl(k, m)); }
        else if (this.eat('associatedtype') || this.eat('typealias')) { this.id(); if (this.eat('=') || this.eat(':')) this.type(); }
        else if (!this.eat(';')) throw new SwErr(`unexpected '${this.c.v}' in ${kind} '${name}'`, this.c.line);
      }
      this.noTrail = sv; return d;
    }
    mods() { const m = new Set(); for (;;) { const c = this.c; if (c.k !== 'id') return m; if (c.v[0] === '@') { m.add(c.v); this.p++; if (this.at('(') && !this.c.sp) { this.p++; while (!this.eat(')')) this.p++; } } else if (MODS.has(c.v) && !(c.v === 'class' && this.t[this.p + 1].k === 'id' && !['func', 'var', 'let'].includes(this.t[this.p + 1].v))) { m.add(c.v); this.p++; if (this.eat('(')) { this.id(); this.need(')'); } } else return m; } }
    conds() {
      this.noTrail++; const cs = [];
      do {
        if (this.at('let') || this.at('var')) { const mut = this.t[this.p++].v === 'var', name = this.id(); if (this.eat(':')) this.type(); cs.push({ k: 'bind', name, mut, line: this.c.line, e: this.eat('=') ? this.expr() : { k: 'id', n: name, line: this.c.line } }); }
        else if (this.eat('case')) { const pat = this.pattern(); this.need('='); cs.push({ k: 'pat', pat, e: this.expr() }); }
        else cs.push({ k: 'cond', e: this.expr() });
      } while (this.eat(','));
      this.noTrail--; return cs;
    }
    pattern(bind) {
      const line = this.c.line;
      if (this.at('let') || this.at('var')) { this.p++; return this.pattern(true); }
      if (this.at('_')) { this.p++; return { k: 'any' }; }
      if (this.eat('is')) return { k: 'is', ty: this.type() };
      if (bind && this.c.k === 'id' && this.t[this.p + 1].v !== '.') { const n = this.id(); if (this.eat('?')) return { k: 'some', n }; if (this.eat('as')) return { k: 'as', n, ty: this.type() }; return { k: 'name', n }; }
      if (this.at('(')) { this.p++; const xs = []; while (!this.eat(')')) { if (this.c.k === 'id' && this.t[this.p + 1].v === ':') this.p += 2; xs.push(this.pattern(bind)); this.eat(','); } return { k: 'tup', xs }; }
      if (this.at('.') || (this.c.k === 'id' && /^\p{Lu}/u.test(this.c.v) && this.t[this.p + 1].v === '.')) {
        if (!this.at('.')) this.p++; this.p++; const n = this.id(); let xs = null;
        if (this.at('(')) { this.p++; xs = []; while (!this.eat(')')) { if (this.c.k === 'id' && this.t[this.p + 1].v === ':') this.p += 2; xs.push(this.pattern(bind)); this.eat(','); } }
        return { k: 'enum', n, xs, line };
      }
      return { k: 'val', e: this.expr(), line };
    }
    stmt() {
      const line = this.c.line, c = this.c;
      if (c.k === 'id' || c.k === 'op') switch (c.v) {
        case 'import': this.p++; this.id(); return { k: 'nop' };
        case 'let': case 'var': return this.varDecl(new Set());
        case 'func': this.p++; return this.func(this.c.k === 'op' ? this.t[this.p++].v : this.id(), new Set());
        case 'struct': case 'enum': case 'protocol': case 'extension': case 'actor': this.p++; return this.typeDecl(c.v);
        case 'typealias': { this.p++; const n = this.id(); this.need('='); return { k: 'alias', n, ty: this.type() }; }
        case 'if': case 'switch': { const e = this.expr(); return { k: 'expr', e, line }; }
        case 'guard': { this.p++; const cs = this.conds(); this.need('else'); return { k: 'guard', cs, b: this.block(), line }; }
        case 'while': { this.p++; const cs = this.conds(); return { k: 'while', cs, b: this.block(), line }; }
        case 'repeat': { this.p++; const b = this.block(); this.need('while'); return { k: 'repeat', b, e: this.expr(), line }; }
        case 'for': { this.p++; this.eat('case'); const pat = this.at('(') ? this.pattern(true) : this.pattern(!this.at('.')); this.need('in'); this.noTrail++; const e = this.expr(); const w = this.eat('where') ? this.expr() : null; this.noTrail--; return { k: 'for', pat, e, w, b: this.block(), line }; }
        case 'return': { this.p++; return { k: 'ret', line, e: this.c.nl || this.at('}') || this.at(';') ? null : this.expr() }; }
        case 'break': this.p++; return { k: 'brk' };
        case 'continue': this.p++; return { k: 'cont' };
        case 'fallthrough': this.p++; return { k: 'fall' };
        case 'throw': this.p++; return { k: 'throw', e: this.expr(), line };
        case 'defer': this.p++; return { k: 'defer', b: this.block() };
        case 'do': { this.p++; const b = this.block(), cs = []; while (this.eat('catch')) { this.noTrail++; let pat = null, w = null; if (!this.at('{')) { pat = this.pattern(); if (this.eat('where')) w = this.expr(); } this.noTrail--; cs.push({ pat, w, b: this.block() }); } return { k: 'do', b, cs, line }; }
      }
      if (c.k === 'id' && (MODS.has(c.v) || c.v[0] === '@')) { const m = this.mods(); if (this.at('class')) { this.p++; return this.typeDecl('class', m); } const s = this.stmt(); if (s.mods) m.forEach(x => s.mods.add(x)); return s; }
      if (c.v === 'class') { this.p++; return this.typeDecl('class'); }
      const e = this.expr(); 
      if (!this.c.nl && !['}', ';', ')', ',', ':'].includes(this.c.v) && this.c.k !== 'eof') throw new SwErr("consecutive statements on a line must be separated by ';'", this.c.line);
      return { k: 'expr', e, line };
    }
    expr() {
      const line = this.c.line, l = this.tern();
      if (this.c.k === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(this.c.v)) { const op = this.t[this.p++].v; return { k: 'asg', op, l, r: this.expr(), line }; }
      return l;
    }
    tern() {
      const line = this.c.line; const c = this.bin(0);
      if (this.at('?') && this.c.sp) { this.p++; const a = this.tern(); this.need(':'); return { k: 'tern', c, a, b: this.tern(), line }; }
      return c;
    }
    bin(min) {
      let l = this.unary();
      for (;;) {
        const o = this.c, pr = o.k === 'str' ? 0 : PREC[o.v];
        if (!pr || pr <= min || (o.nl && o.k === 'op' && !o.spa)) return l;
        if (o.k === 'op' && o.v === '-' && o.nl) return l;
        this.p++;
        if (o.v === 'is') { l = { k: 'is', e: l, ty: this.type(), line: o.line }; continue; }
        if (o.v === 'as') { const f = this.eat('?') ? '?' : this.eat('!') ? '!' : ''; l = { k: 'as', f, e: l, ty: this.type(), line: o.line }; continue; }
        if (o.v === '...' && [']', ')', '{', ':', ','].includes(this.c.v)) { l = { k: 'range', a: l, b: null, closed: true, line: o.line }; continue; }
        const r = this.bin(o.v === '??' ? pr - 1 : pr);
        l = o.v === '...' || o.v === '..<' ? { k: 'range', a: l, b: r, closed: o.v === '...', line: o.line } : { k: 'bin', op: o.v, l, r, line: o.line };
      }
    }
    unary() {
      const c = this.c;
      if (c.k === 'op') {
        if (c.v === '!' || c.v === '-' || c.v === '+') { this.p++; return { k: 'un', op: c.v, e: this.unary(), line: c.line }; }
        if (c.v === '&') { this.p++; return { k: 'inout', e: this.unary(), line: c.line }; }
        if (c.v === '...' || c.v === '..<') { this.p++; return { k: 'range', a: null, b: this.bin(7), closed: c.v === '...', line: c.line }; }
      }
      if (c.k === 'id' && c.v === 'try') { this.p++; const f = !this.c.sp && (this.eat('?') ? '?' : this.eat('!') ? '!' : ''); return { k: 'try', f, e: this.bin(0), line: c.line }; }
      if (c.k === 'id' && c.v === 'await') { this.p++; return this.unary(); }
      return this.post(this.prim());
    }
    args(end) { const a = []; const s = this.noTrail; this.noTrail = 0; while (!this.eat(end)) { let l = null; if (this.c.k === 'id' && this.t[this.p + 1].v === ':' && this.t[this.p + 1].k === 'op') { l = this.id(); this.p++; } const o = this.c, nx = this.t[this.p + 1].v; if (o.k === 'op' && ['+', '-', '*', '/', '<', '>'].includes(o.v) && (nx === end || nx === ',')) { this.p++; a.push({ l, e: { k: 'id', n: o.v, line: o.line } }); } else a.push({ l, e: this.expr() }); if (!this.at(end)) this.need(','); } this.noTrail = s; return a; }
    post(e) {
      for (;;) {
        const c = this.c, line = c.line;
        if (c.k === 'op') {
          if (c.v === '(' && !c.nl && !(c.sp && e.k !== 'id')) { this.p++; e = { k: 'call', f: e, a: this.args(')'), line }; this.trail(e); continue; }
          if (c.v === '[' && !c.nl && !c.sp) { this.p++; e = { k: 'sub', o: e, a: this.args(']'), line }; continue; }
          if (c.v === '.' && !(c.nl && false)) { this.p++; const n = this.c.k === 'num' ? String(this.t[this.p++].v) : this.id(); e = { k: 'mem', o: e, n, line }; if (this.at('{') && !this.noTrail && !this.c.nl) { const x = { k: 'call', f: e, a: [], line }; this.trail(x); e = x; } continue; }
          if (c.v === '!' && !c.sp) { this.p++; e = { k: 'force', e, line }; continue; }
          if (c.v === '?' && !c.sp && ['.', '[', '('].includes(this.t[this.p + 1].v)) { this.p++; e = { k: 'opt', e, line }; continue; }
          if (c.v === '{' && !this.noTrail && !c.nl && e.k === 'id' && !KW.has(e.n)) { const x = { k: 'call', f: e, a: [], line }; this.trail(x); e = x; continue; }
        }
        return e.chain || !hasOpt(e) ? e : { k: 'chain', e, chain: true, line };
      }
    }
    trail(e) {
      if (this.noTrail || !this.at('{') || this.c.nl) return;
      e.a.push({ l: null, tr: true, e: this.closure() });
      while (this.c.k === 'id' && !this.c.nl && this.t[this.p + 1].v === ':' && this.t[this.p + 2].v === '{') { const l = this.id(); this.p++; e.a.push({ l, tr: true, e: this.closure() }); }
    }
    closure() {
      const line = this.c.line; this.need('{'); const s = this.noTrail; this.noTrail = 0; let ps = null;
      const save = this.p;
      if (this.eat('[')) while (!this.eat(']')) this.p++;
      const st = this.p; let ok = false;
      if (this.c.k === 'id' || this.at('(')) {
        try {
          const par = this.eat('('); const xs = [];
          while (this.c.k === 'id' && !this.at('in')) { const n = this.id(); let ty = null; if (par && this.eat(':')) ty = this.type(); xs.push({ name: n, ty }); if (!this.eat(',')) break; }
          if (par) this.need(')'); this.eat('async'); this.eat('throws'); if (this.eat('->')) this.type();
          if (this.eat('in')) { ps = xs; ok = true; }
        } catch { /* 不是參數列 */ }
      }
      if (!ok) { this.p = st; if (this.eat('in')) ps = []; }
      if (!ok && st === save) this.p = save;
      const b = []; while (!this.at('}')) { if (this.c.k === 'eof') throw new SwErr("expected '}' at end of closure", line); if (this.eat(';')) continue; b.push(this.stmt()); }
      this.p++; this.noTrail = s; return { k: 'clo', ps, b, line };
    }
    prim() {
      const c = this.c, line = c.line; this.p++;
      if (c.k === 'num') return { k: 'lit', v: c.v, line };
      if (c.k === 'str') return { k: 'str', p: c.v, line };
      if (c.k === 'id') {
        if (c.v === 'true' || c.v === 'false') return { k: 'lit', v: c.v === 'true', line };
        if (c.v === 'nil') return { k: 'lit', v: null, line };
        if (c.v === 'if') { const cs = this.conds(), a = this.block(); let b = null; if (this.eat('else')) b = this.at('if') ? [{ k: 'expr', e: this.prim(), line }] : this.block(); return { k: 'if', cs, a, b, line }; }
        if (c.v === 'switch') {
          this.noTrail++; const e = this.expr(); this.noTrail--; this.need('{'); const cs = [], sv = this.noTrail; this.noTrail = 0;
          while (!this.eat('}')) {
            let ps = null; if (!this.eat('default')) { this.need('case'); ps = []; do { const pat = this.pattern(); ps.push({ pat, w: this.eat('where') ? this.expr() : null }); } while (this.eat(',')); }
            this.need(':'); const b = []; while (!this.at('case') && !this.at('default') && !this.at('}')) { if (this.eat(';')) continue; b.push(this.stmt()); }
            if (!b.length) throw new SwErr("'case' label in a 'switch' must have at least one executable statement", line); cs.push({ ps, b });
          }
          this.noTrail = sv; return { k: 'switch', e, cs, line };
        }
        if (KW.has(c.v)) throw new SwErr(`expected expression but found '${c.v}'`, line);
        if (/^\p{Lu}/u.test(c.v) && this.at('<') && !this.c.sp) { const s = this.p; try { this.p--; const ty = this.type(); if (this.at('(')) return { k: 'ty', ty, line }; } catch { /* 比較運算 */ } this.p = s; }
        return { k: 'id', n: c.v, line };
      }
      if (c.v === '(') { const a = this.args(')'); return a.length === 1 && !a[0].l ? { k: 'par', e: a[0].e, line } : { k: 'tup', a, line }; }
      if (c.v === '[') {
        const s = this.noTrail; this.noTrail = 0; const st = this.p; let r;
        try { this.p--; const ty = this.type(); if (this.at('(') && !this.c.sp) { this.noTrail = s; return { k: 'ty', ty, line }; } } catch { /* 一般字面值 */ }
        this.p = st;
        if (this.eat(':')) { this.need(']'); r = { k: 'dict', kv: [], line }; }
        else { const xs = [], kv = []; while (!this.eat(']')) { const a = this.expr(); if (this.eat(':')) kv.push([a, this.expr()]); else xs.push(a); if (!this.at(']')) this.need(','); } r = kv.length ? { k: 'dict', kv, line } : { k: 'arr', xs, line }; }
        this.noTrail = s; return r;
      }
      if (c.v === '{') { this.p--; return this.closure(); }
      if (c.v === '.') return { k: 'dot', n: this.id(), line };
      if (c.v === '\\') { this.need('.'); const p = [this.id()]; while (this.eat('.')) p.push(this.id()); return { k: 'key', p, line }; }
      throw new SwErr(`expected expression but found '${c.v}'`, line);
    }
  }
  const hasOpt = e => e && (e.k === 'opt' || ((e.k === 'mem' || e.k === 'sub') && hasOpt(e.o)) || (e.k === 'call' && hasOpt(e.f)));

  // ---------- 執行 ----------
  function create(onPrint) {
    let steps = 0, ui = null;
    const types = {}, ext = {};
    const err = (m, n) => { throw new SwErr(m, n?.line ?? n); };
    class Env {
      constructor(up, self) { this.up = up; this.v = new Map(); this.self = self ?? up?.self; this.meth = up?.meth; this.dyn = up?.dyn; }
      find(n) { for (let e = this; e; e = e.up) if (e.v.has(n)) return e.v.get(n); }
      def(n, v, mut, ty) { if (n !== '_') this.v.set(n, { v, mut, ty }); }
    }
    const G = new Env();
    const isNum = v => typeof v === 'number' || v instanceof Dbl, num = v => v instanceof Dbl ? v.v : v;
    const kind = v => v === null ? 'nil' : typeof v === 'number' ? 'Int' : v instanceof Dbl ? 'Double' : typeof v === 'string' ? 'String' : typeof v === 'boolean' ? 'Bool' : v === undefined ? '()' : Array.isArray(v) ? (v.length ? `[${kind(v[0])}]` : '[Any]') : v instanceof Dict ? 'Dictionary' : v instanceof SSet ? 'Set' : v instanceof Some ? kind(v.v) + '?' : v instanceof Inst || v instanceof Enum ? v.t.name : v instanceof Range ? 'Range<Int>' : v instanceof Fn ? 'function' : v instanceof UI ? v.k : v instanceof Type ? v.name + '.Type' : 'Any';
    const show = (v, q) => {
      if (v === null) return 'nil'; if (v === undefined) return '()';
      if (typeof v === 'string') return q ? JSON.stringify(v) : v;
      if (v instanceof Dbl) return Number.isInteger(v.v) && Math.abs(v.v) < 1e16 ? v.v.toFixed(1) : v.v === Infinity ? 'inf' : Number.isNaN(v.v) ? 'nan' : String(v.v);
      if (v instanceof Some) return `Optional(${show(v.v, true)})`;
      if (Array.isArray(v)) return '[' + v.map(x => show(x, true)).join(', ') + ']';
      if (v instanceof Dict) return v.m.size ? '[' + [...v.m.values()].map(([a, b]) => show(a, true) + ': ' + show(b, true)).join(', ') + ']' : '[:]';
      if (v instanceof SSet) return '[' + [...v.m.values()].map(x => show(x, true)).join(', ') + ']';
      if (v instanceof Tuple) return '(' + v.v.map((x, i) => (v.l[i] ? v.l[i] + ': ' : '') + show(x, true)).join(', ') + ')';
      if (v instanceof Range) return `${show(v.a)}${v.closed ? '...' : '..<'}${show(v.b)}`;
      if (v instanceof Inst || v instanceof Enum) {
        const d = lookup(v.t, 'description'); if (d && v.t.conf.includes('CustomStringConvertible')) return getMember(v, 'description', 0);
        if (v instanceof Enum) return v.c + (v.a.length ? '(' + v.a.map(x => show(x, true)).join(', ') + ')' : '');
        return v.t.kind === 'class' ? v.t.name : v.t.name + '(' + v.t.props.map(p => p.pat + ': ' + show(v.f[p.pat], true)).join(', ') + ')';
      }
      if (v instanceof Type) return v.name;
      return typeof v === 'object' ? '(Function)' : String(v);
    };
    const key = v => v instanceof Some ? key(v.v) : typeof v + show(v, true);
    const copy = v => Array.isArray(v) ? v.map(copy) : v instanceof Dict ? new Dict(new Map([...v.m].map(([k, [a, b]]) => [k, [a, copy(b)]]))) : v instanceof SSet ? new SSet(new Map(v.m)) : v instanceof Some ? new Some(copy(v.v)) : v instanceof Tuple ? new Tuple(v.v.map(copy), v.l) : v instanceof Inst && v.t.kind === 'struct' ? (() => { const n = new Inst(v.t); for (const k in v.f) n.f[k] = copy(v.f[k]); return n; })() : v;
    const eq = (a, b) => {
      if (a instanceof Some) a = a.v; if (b instanceof Some) b = b.v;
      if (isNum(a) && isNum(b)) return num(a) === num(b);
      if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i]));
      if (a instanceof Tuple && b instanceof Tuple) return a.v.every((x, i) => eq(x, b.v[i]));
      if (a instanceof Enum && b instanceof Enum) return a.c === b.c && a.a.every((x, i) => eq(x, b.a[i]));
      if (a instanceof Dict && b instanceof Dict) return a.m.size === b.m.size && [...a.m].every(([k, v]) => b.m.has(k) && eq(v[1], b.m.get(k)[1]));
      if (a instanceof SSet && b instanceof SSet) return a.m.size === b.m.size && [...a.m.keys()].every(k => b.m.has(k));
      if (a instanceof Inst && b instanceof Inst) { const f = lookup(a.t, 'static =='); if (f) return call(f, [{ v: a }, { v: b }]); if (a.t.kind === 'class') return a === b; return a.t === b.t && a.t.props.every(p => eq(a.f[p.pat], b.f[p.pat])); }
      return a === b;
    };
    const cmp = (a, b, n) => { if (isNum(a) && isNum(b)) return num(a) - num(b); if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0; if (a instanceof Inst) { const f = lookup(a.t, 'static <'); if (f) return call(f, [{ v: a }, { v: b }]) ? -1 : call(f, [{ v: b }, { v: a }]) ? 1 : 0; } if (a instanceof Tuple) { for (let i = 0; i < a.v.length; i++) { const c = cmp(a.v[i], b.v[i], n); if (c) return c; } return 0; } if (a instanceof Some || b instanceof Some || a === null || b === null) err(`value of optional type '${kind(a instanceof Some || a === null ? a : b)}' must be unwrapped`, n); err(`type '${kind(a)}' does not conform to protocol 'Comparable'`, n); };
    const lookup = (t, n) => { for (let x = t; x; x = x.sup) { if (x.methods[n]) return x.methods[n]; for (const c of x.conf) { const p = types[c]; const m = p && p !== x && lookup(p, n); if (m) return m; } } };
    const isA = (v, ty) => {
      const n = ty.n; if (n === '?') return v === null || isA(v instanceof Some ? v.v : v, ty.g[0]); if (v instanceof Some) v = v.v;
      if (['Any', 'AnyObject'].includes(n)) return true;
      if (n === 'Array') return Array.isArray(v) && v.every(x => isA(x, ty.g[0])); if (n === 'Dictionary') return v instanceof Dict;
      if (v instanceof Inst || v instanceof Enum) { const has = t => t && (t.name === n || t.conf.some(c => c === n || has(types[c] !== t ? types[c] : null)) || has(t.sup)); return has(v.t); }
      return kind(v) === n;
    };
    const PRIM = new Set(['Int', 'Double', 'String', 'Bool', 'Float', 'CGFloat']);
    // 依宣告的型別轉換：包 Optional、整數字面值轉 Double，並檢查型別
    const coerce = (v, ty, n, lit) => {
      if (!ty) return v;
      if (ty.n === '?') { if (v === null) return null; return new Some(coerce(v instanceof Some ? v.v : v, ty.g[0], n, lit)); }
      while (types[ty.n]?.alias) ty = types[ty.n].alias;
      if (v === null) { if (PRIM.has(ty.n) || types[ty.n] || ty.n === 'Array') err(`'nil' cannot be used with non-optional type '${ty.n}'`, n); return v; }
      if (v instanceof Some) { if (PRIM.has(ty.n) || (types[ty.n] && types[ty.n].kind !== 'protocol') || ty.n === 'Array') err(`value of optional type '${kind(v)}' must be unwrapped to a value of type '${ty.n}'`, n); return v; }
      if (['Double', 'Float', 'CGFloat'].includes(ty.n) && typeof v === 'number' && lit) return new Dbl(v);
      if (PRIM.has(ty.n) && kind(v) !== (ty.n === 'Float' || ty.n === 'CGFloat' ? 'Double' : ty.n)) err(`cannot convert value of type '${kind(v)}' to specified type '${ty.n}'`, n);
      if (ty.n === 'Array' && Array.isArray(v)) return v.map(x => coerce(x, ty.g[0], n, lit));
      if (ty.n === 'Set' && Array.isArray(v)) return new SSet(new Map(v.map(x => [key(x), x])));
      if (ty.n === 'Dictionary') { if (v instanceof Dict) for (const e of v.m.values()) e[1] = coerce(e[1], ty.g[1], n, lit); else if (Array.isArray(v) && !v.length) return new Dict(); }
      if (types[ty.n]?.kind && types[ty.n].kind !== 'protocol' && (isNum(v) || typeof v === 'string' || typeof v === 'boolean')) err(`cannot convert value of type '${kind(v)}' to specified type '${ty.n}'`, n);
      return v;
    };
    const isLit = e => e && (e.k === 'lit' || (e.k === 'un' && isLit(e.e)) || (e.k === 'par' && isLit(e.e)) || (e.k === 'arr' && e.xs.every(isLit)) || (e.k === 'dict' && e.kv.every(x => isLit(x[1]))) || (e.k === 'bin' && isLit(e.l) && isLit(e.r)) || (e.k === 'tern' && isLit(e.a) && isLit(e.b)));
    // 有型別提示時，讓 .case 與字面值找得到目標型別
    const evalTy = (e, env, ty) => {
      let t = ty; while (t && t.n === '?') t = t.g[0]; while (t && types[t.n]?.alias) t = types[t.n].alias;
      if (e.k === 'dot' || (e.k === 'call' && e.f.k === 'dot')) { const T = t && types[t.n]; if (T) { const d = e.k === 'dot' ? e : e.f, v = getMember(T, d.n, d); return coerce(e.k === 'dot' ? v : callExpr(v, e, env), ty, e); } }
      if (e.k === 'arr' && t?.g && ['Array', 'Set'].includes(t.n)) return coerce(e.xs.map(x => copy(evalTy(x, env, t.g[0]))), ty, e, isLit(e));
      if (e.k === 'dict' && t?.g) return coerce(new Dict(new Map(e.kv.map(([a, b]) => { const k = evalTy(a, env, t.g[0]); return [key(k), [k, evalTy(b, env, t.g[1])]]; }))), ty, e, isLit(e));
      if (e.k === 'tern') return ev(e.c, env) ? evalTy(e.a, env, ty) : evalTy(e.b, env, ty);
      if ((e.k === 'if' || e.k === 'switch') && ty) { const s = env.hint; env.hint = ty; try { return coerce(ev(e, env), ty, e, true); } finally { env.hint = s; } }
      return coerce(ev(e, env), ty, e, isLit(e));
    };
    const bindArgs = (ps, args, env, defEnv, fname, n) => {
      let i = 0; args = [...args];
      ps.forEach((p, pi) => {
        if (p.va) { const xs = []; while (i < args.length && (xs.length ? !args[i].l : (args[i].l ?? null) === p.label)) xs.push(coerce(args[i].get(p.ty.g[0]), p.ty.g[0], n, args[i].lit)), i++; env.def(p.name, xs, false); return; }
        const a = args[i];
        const lastFn = a?.tr && (p.ty.n === 'fn' || p.ty.n === '?' );
        if (a && ((a.l ?? null) === p.label || lastFn || (a.v !== undefined && a.any))) {
          i++;
          if (p.io) { if (!a.ref) err(`passing value of type '${p.ty.n}' to an inout parameter requires explicit '&'`, n); env.v.set(p.name, { get v() { return a.ref.get(); }, set v(x) { a.ref.set(x); }, mut: true, ty: p.ty }); return; }
          if (a.ref) err(`use of extraneous '&'`, n);
          env.def(p.name, coerce(copy(a.get(p.ty)), p.ty, n, a.lit), false, p.ty); return;
        }
        if (p.def) { env.def(p.name, evalTy(p.def, defEnv, p.ty), false, p.ty); return; }
        if (a && (a.l ?? null) !== p.label) err(p.label ? (a.l ? `incorrect argument label in call (have '${a.l}:', expected '${p.label}:')` : `missing argument label '${p.label}:' in call`) : `extraneous argument label '${a.l}:' in call`, n);
        err(`missing argument for parameter ${p.label ? `'${p.label}'` : '#' + (pi + 1)} in call`, n);
      });
      if (i < args.length) err(args[i].l ? `extra argument '${args[i].l}' in call` : 'extra argument in call', n);
    };
    const mkArg = (v, l) => ({ l: l ?? null, v, get: () => v });
    // args：[{l, get, lit, ref, tr}]
    const call = (f, args, n) => {
      args = args.map(a => a.get ? a : { any: true, l: a.l ?? null, v: a.v, get: () => a.v, ref: a.ref });
      if (typeof f === 'function') return f(...args.map(a => a.get()));
      if (f instanceof Some) err(`value of optional type must be unwrapped before calling`, n);
      if (f instanceof Type) return construct(f, args, n);
      if (!(f instanceof Fn)) err(`cannot call value of non-function type '${kind(f)}'`, n);
      if (f.native) return f.native(args, n);
      if (++call.depth > 1500) { call.depth = 0; err('stack overflow: the recursion never stops', n); }
      const env = new Env(f.env, f.self);
      if (f.clo) {
        if (f.ps) { const vs = args.map(a => a.get()); const xs = f.ps.length > 1 && vs.length === 1 && vs[0] instanceof Tuple ? vs[0].v : vs; f.ps.forEach((p, i) => env.def(p.name, coerce(xs[i], p.ty, n), false)); if (vs.length > f.ps.length && f.ps.length) err(`contextual closure type expects ${vs.length} argument(s), but ${f.ps.length} were used in closure body`, f.line); }
        else { const vs = args.map(a => a.get()); vs.forEach((v, i) => env.def('$' + i, v, false)); if (vs.length === 1 && vs[0] instanceof Tuple && uses(f.b, '$1')) vs[0].v.forEach((v, i) => env.def('$' + i, v, false)); }
      } else { env.meth = f; if (f.any) args.forEach(a => a.any = true); else args.forEach(a => { if (a.any && !f.op) a.any = args.length <= f.ps.length; }); bindArgs(f.ps, args, env, f.env, f.name, n); if (f.dyn) env.dyn = f.dyn; }
      try { const v = body(f.b, env, f.ret); call.depth--; return f.ret ? coerce(copy(v), f.ret, n, true) : f.clo ? v : undefined; }
      catch (e) { call.depth = Math.max(0, call.depth - 1); throw e; }
    };
    call.depth = 0;
    const uses = (b, s) => JSON.stringify(b).includes(`"n":"${s}"`);
    const body = (b, env, ret) => {
      try {
        if (ret?.n === 'View' && b.length > 1) return build(b, env)[0];
        if (b.length === 1 && b[0].k === 'expr') return ret ? evalTy(b[0].e, env, ret) : ev(b[0].e, env);
        env.ret = ret; run(b, env);
        if (ret && ret.n !== 'Void' && ret.n !== '()') err(`missing return in a function expected to return '${ret.n === '?' ? ret.g[0].n + '?' : ret.n}'`, b[b.length - 1]?.line);
      } catch (e) { if (e instanceof Ret) return e.v; throw e; }
    };
    const run = (b, env) => { const df = []; try { for (const s of b) if (s.k === 'func') env.def(s.name, new Fn({ ...s, b: s.body, env, self: env.self }), false); for (const s of b) { if (s.k === 'defer') df.push(s); else exec(s, env); } } finally { while (df.length) run(df.pop().b, new Env(env)); } };
    const build = (b, env) => {
      const out = [], scope = new Env(env);
      for (const s of b) {
        if (s.k !== 'expr') { exec(s, scope); continue; }
        if (s.e.k === 'if') { const n = new Env(scope); if (conds(s.e.cs, n)) out.push(...build(s.e.a, n)); else if (s.e.b) out.push(...build(s.e.b, scope)); continue; }
        const v = ev(s.e, scope); if (v !== undefined) out.push(v);
      }
      return out.flat().filter(x => x instanceof UI || x instanceof Inst);
    };
    const conds = (cs, env) => { for (const c of cs) { if (c.k === 'cond') { const v = ev(c.e, env); if (typeof v !== 'boolean') err(`type '${kind(v)}' cannot be used as a boolean; test for '!= nil' instead`, c.e); if (!v) return false; } else if (c.k === 'bind') { const v = ev(c.e, env); if (v === null) return false; if (!(v instanceof Some)) err(`initializer for conditional binding must have Optional type, not '${kind(v)}'`, c); env.def(c.name, copy(v.v), c.mut); } else if (!match(c.pat, ev(c.e, env), env)) return false; } return true; };
    const match = (p, v, env) => {
      switch (p.k) {
        case 'any': return true;
        case 'name': env.def(p.n, copy(v), false); return true;
        case 'some': if (v === null) return false; env.def(p.n, v instanceof Some ? v.v : v, false); return true;
        case 'is': return isA(v, p.ty);
        case 'as': if (!isA(v, p.ty)) return false; env.def(p.n, v, false); return true;
        case 'tup': return v instanceof Tuple && p.xs.every((x, i) => match(x, v.v[i], env));
        case 'enum': if (p.n === 'some' && !(v instanceof Some && v.v instanceof Enum)) return v !== null && (!p.xs || match(p.xs[0], v instanceof Some ? v.v : v, env)); if (p.n === 'none' && v === null) return true; if (v instanceof Some) v = v.v; if (!(v instanceof Enum)) return false; if (!v.t.cases.some(c => c.name === p.n)) err(`type '${v.t.name}' has no member '${p.n}'`, p); return v.c === p.n && (!p.xs || (p.xs.length === 1 && v.a.length > 1 && p.xs[0].k === 'name' ? match(p.xs[0], new Tuple(v.a, []), env) : p.xs.every((x, i) => match(x, v.a[i], env))));
        case 'val': { const x = ev(p.e, env); if (x instanceof Range) return isNum(v) && inRange(x, v); if (x !== null && v !== null && !(v instanceof Some) && kind(x) !== kind(v) && !(isNum(x) && isNum(v))) err(`expression pattern of type '${kind(x)}' cannot match values of type '${kind(v)}'`, p); return eq(x, v); }
      }
    };
    const inRange = (r, v) => (r.a === null || num(v) >= num(r.a)) && (r.b === null || (r.closed ? num(v) <= num(r.b) : num(v) < num(r.b)));
    const iter = (v, n) => { if (Array.isArray(v)) return v; if (v instanceof Range) { const o = []; if (num(v.a) > num(v.b)) err('Fatal error: Range requires lowerBound <= upperBound', n); for (let i = v.a; v.closed ? i <= v.b : i < v.b; i++) { o.push(i); if (++steps > 3e6) err('This ran too long. Is a loop running forever?', n); } return o; } if (typeof v === 'string') return [...v]; if (v instanceof Dict) return [...v.m.values()].map(([a, b]) => new Tuple([a, b], ['key', 'value'])); if (v instanceof SSet) return [...v.m.values()]; if (v instanceof Some || v === null) err(`for-in loop requires '${kind(v)}' to be unwrapped`, n); err(`for-in loop requires '${kind(v)}' to conform to 'Sequence'`, n); };
    const loop = (b, env) => { if (++steps > 3e6) err('This ran too long. Is a loop running forever?'); try { run(b, env); } catch (e) { if (e === BRK) return true; if (e !== CONT) throw e; } };
    function exec(s, env) {
      if (++steps > 3e6) err('This ran too long. Is a loop running forever?', s);
      switch (s.k) {
        case 'nop': return;
        case 'multi': s.ds.forEach(d => exec(d, env)); return;
        case 'var': {
          if (s.get) { env.v.set(s.pat, { get v() { return body(s.get, new Env(env), s.ty); }, set v(x) { err(`cannot assign to value: '${s.pat}' is a get-only property`, s); }, mut: true }); return; }
          if (!s.init) { env.def(s.pat, s.ty?.n === '?' ? null : undefined, true, s.ty); env.v.get(s.pat).once = !s.mut; return; }
          const v = copy(evalTy(s.init, env, s.ty));
          if (v === undefined) err(`constant inferred to have type '()': this function returns nothing`, s);
          if (v === null && !s.ty) err(`'nil' requires a contextual type`, s);
          if (Array.isArray(s.pat)) { if (!(v instanceof Tuple)) err(`cannot destructure '${kind(v)}'`, s); s.pat.forEach((p, i) => env.def(p, v.v[i], s.mut)); return; }
          if (env !== G && env.v.has(s.pat)) err(`invalid redeclaration of '${s.pat}'`, s);
          env.def(s.pat, v, s.mut, s.ty || infer(v)); const c = env.v.get(s.pat); if (c && (s.didSet || s.willSet)) { c.didSet = s.didSet; c.didSetArg = s.didSetArg; c.env = env; } return;
        }
        case 'func': env.def(s.name, new Fn({ ...s, b: s.body, env, self: env.self }), false); return;
        case 'type': declare(s, env); return;
        case 'alias': types[s.n] = { alias: s.ty }; return;
        case 'expr': { if (s.e.k === 'id' && !env.find(s.e.n)) ev(s.e, env); ev(s.e, env, true); return; }
        case 'guard': { if (!conds(s.cs, env)) { run(s.b, new Env(env)); err("'guard' body must not fall through, consider using a 'return' or 'throw' to exit the scope", s); } return; }
        case 'while': for (;;) { const e = new Env(env); if (!conds(s.cs, e)) return; if (loop(s.b, e)) return; }
        case 'repeat': do { if (loop(s.b, new Env(env))) return; } while (ev(s.e, env)); return;
        case 'for': for (const x of iter(ev(s.e, env), s)) { const e = new Env(env); if (!match(s.pat, x, e)) continue; if (s.w && !ev(s.w, e)) continue; if (loop(s.b, e)) return; } return;
        case 'ret': { let r = null; for (let e = env; e && !r; e = e.up) r = e.ret; throw new Ret(s.e ? evalTy(s.e, env, r) : undefined); }
        case 'brk': throw BRK; case 'cont': throw CONT; case 'fall': throw FALL;
        case 'throw': throw new Thrown(ev(s.e, env), s.line);
        case 'do': try { run(s.b, new Env(env)); } catch (e) { if (!(e instanceof Thrown)) throw e; for (const c of s.cs) { const n = new Env(env); n.def('error', e.v, false); if ((!c.pat || match(c.pat, e.v, n)) && (!c.w || ev(c.w, n))) { run(c.b, n); return; } } throw e; } return;
      }
      err('unsupported statement ' + s.k, s);
    }
    const infer = v => { const k = kind(v); return PRIM.has(k) ? { n: k } : v instanceof Some ? { n: '?', g: [infer(v.v) || { n: 'Any' }] } : Array.isArray(v) && v.length && infer(v[0]) ? { n: 'Array', g: [infer(v[0])] } : v instanceof Inst || v instanceof Enum ? { n: v.t.kind === 'class' ? 'Any' : v.t.name } : null; };
    function declare(s, env) {
      let T;
      if (s.kind === 'extension') { T = types[s.name] || (ext[s.name] ??= new Type({ name: s.name, kind: 'builtin' })); T.conf.push(...s.conf); }
      else { T = types[s.name] = new Type({ name: s.name, kind: s.kind, conf: [...s.conf], env }); env.def(s.name, T, false); for (const c of s.conf) if (types[c]?.kind === 'class') { T.sup = types[c]; T.conf = T.conf.filter(x => x !== c); } if (T.sup) T.props = [...T.sup.props]; if (T.sup?.fin) err(`inheritance from a final class`, s); }
      let auto = 0;
      for (const m of s.mem) {
        const st = m.mods?.has('static') || (m.mods?.has('class') && s.kind === 'class');
        if (m.k === 'type') { declare(m, env); continue; }
        if (m.k === 'case') { const raw = m.raw ? ev(m.raw, env) : s.conf.includes('String') ? m.name : s.conf.includes('Int') ? auto : undefined; if (typeof raw === 'number') auto = raw + 1; T.cases.push({ name: m.name, as: m.as, raw }); continue; }
        if (m.k === 'func' && m.name === 'init') { T.inits.push({ ...m, b: m.body }); continue; }
        if (m.k === 'func') { if (!m.body) { (T.req ??= []).push(m.name); continue; } if (m.mods.has('override') && !(T.sup && lookup(T.sup, m.name))) err(`method does not override any method from its superclass`, m); if (s.kind === 'class' && T.sup && lookup(T.sup, m.name) && !m.mods.has('override')) err(`overriding declaration requires an 'override' keyword`, m); T.methods[(st ? 'static ' : '') + m.name] = new Fn({ ...m, b: m.body, env, op: /\W/.test(m.name), mutates: m.mods.has('mutating'), owner: T, isStatic: st }); continue; }
        if (st) { if (m.get) T.methods['static ' + m.pat] = { ...m, comp: true, env }; else T.statics[m.pat] = { v: evalTy(m.init, env, m.ty), mut: m.mut, ty: m.ty }; continue; }
        if (m.get) { T.methods[m.pat] = { ...m, comp: true, env, owner: T }; continue; }
        if (m.req || s.kind === 'protocol') { (T.req ??= []).push(m.pat); continue; }
        T.props.push(m);
      }
      if (['struct', 'class', 'enum', 'extension'].includes(s.kind)) for (const c of s.conf) for (const r of types[c]?.req || []) if (!lookup(T, r) && !T.props.some(p => p.pat === r)) err(`type '${s.name}' does not conform to protocol '${c}': missing ${r}`, s);
    }
    function construct(T, args, n) {
      if (T.kind === 'enum') { const a = args.find(x => x.l === 'rawValue'); const v = a?.get(); const c = T.cases.find(c => eq(c.raw, v)); return c ? new Some(new Enum(T, c.name)) : null; }
      if (T.kind === 'protocol') err(`type 'any ${T.name}' cannot be instantiated`, n);
      const o = new Inst(T);
      const isView = T.conf.includes('View');
      for (const p of T.props) { if (p.init) o.f[p.pat] = copy(evalTy(p.init, T.env || G, p.ty)); else if (p.ty?.n === '?' && p.mut) o.f[p.pat] = null; }
      let ini = []; for (let t = T; t && !ini.length; t = t.sup) ini = t.inits;
      if (ini.length) {
        const f = ini.find(i => { const r = i.ps.filter(p => !p.def); return args.length >= r.length && args.length <= i.ps.length && args.every(a => a.tr || i.ps.some(p => p.label === a.l)); }) || ini[0];
        const r = runInit(f, o, args, n); if (r === null) return null; for (const p of T.props) if (o.f[p.pat] === undefined) err(`return from initializer without initializing all stored properties: ${p.pat}`, f); return f.fail ? new Some(o) : o;
      }
      if (T.kind === 'class') { const miss = T.props.find(p => o.f[p.pat] === undefined); if (miss) err(`class '${T.name}' has no initializers: property ${miss.pat} has no initial value`, n); if (args.length) err('argument passed to call that takes no arguments', n); return o; }
      const env = new Env(); const ps = T.props.filter(p => p.mut || !p.init).map(p => ({ label: p.pat, name: p.pat, ty: p.mods.has('@Binding') ? { n: 'Binding' } : p.ty || { n: 'Any' }, def: p.init ? p.init : p.ty?.n === '?' && p.mut ? { k: 'lit', v: null } : null }));
      bindArgs(ps, args, env, T.env || G, T.name, n); for (const p of ps) o.f[p.name] = env.v.get(p.name).v; void isView; return o;
    }
    function runInit(f, o, args, n) { const env = new Env(o.t.env || G, { v: o, mut: true, init: true }); env.owner = f; env.meth = { mutates: true, owner: o.t, isInit: true }; bindArgs(f.ps, args, env, o.t.env || G, 'init', n); try { run(f.b, env); } catch (e) { if (e instanceof Ret) return e.v === null ? null : o; throw e; } return o; }
    const selfEnv = (up, v, m, mut) => { const e = new Env(up || G, { v, mut }); e.meth = m; return e; };
    const bindM = (m, v, mut, dyn) => m.comp ? body(m.get, selfEnv(m.env, v, m, false), m.ty) : new Fn({ ...m, self: { v, mut }, dyn });
    const EXT = v => ext[Array.isArray(v) ? 'Array' : v instanceof Dict ? 'Dictionary' : kind(v)];
    function getMember(o, n, node, ref) {
      if (o === null || o instanceof Some) { if (n === 'map' || n === 'flatMap') return x => { if (o === null) return null; const r = call(x, [mkArg(o.v)], node); return r === null || r instanceof Some ? r : new Some(r); }; err(`value of optional type '${kind(o)}' must be unwrapped to refer to member '${n}'`, node); }
      if (o instanceof Inst) {
        if (n in o.f) { const v = o.f[n]; return v instanceof Bind ? v.get() : v; }
        const m = lookup(o.t, n); if (m) return bindM(m, ref || o, !!(ref ? ref.mut : o.t.kind === 'class'));
        if (o.t.conf.includes('View') || o.t.conf.includes('App')) return new Fn({ native: a => new UI('Custom', [mkArg(o)], [], [{ n, a: a.map(x => ({ l: x.l, v: x.tr || x.fn ? x.get() : x.get() })) }]) });
        if (o.t.props.some(p => p.pat === n)) err(`'self' used before '${n}' is initialized`, node);
        err(`value of type '${o.t.name}' has no member '${n}'`, node);
      }
      if (o instanceof Enum) { if (n === 'rawValue') return o.t.cases.find(c => c.name === o.c).raw; const m = lookup(o.t, n); if (m) return bindM(m, ref || o, !!ref?.mut); err(`value of type '${o.t.name}' has no member '${n}'`, node); }
      if (o instanceof Type) {
        if (n === 'self') return o; if (n === 'init') return o;
        const c = o.cases.find(c => c.name === n); if (c) return c.as.length ? new Fn({ native: (a, nn) => { if (a.length !== c.as.length) err(`enum case '${n}' expects ${c.as.length} argument(s)`, nn); return new Enum(o, n, a.map((x, i) => { if ((x.l ?? null) !== c.as[i].l) err(c.as[i].l ? `missing argument label '${c.as[i].l}:' in call` : `extraneous argument label '${x.l}:' in call`, nn); return coerce(copy(x.get(c.as[i].ty)), c.as[i].ty, nn, x.lit); })); } }) : new Enum(o, n);
        if (n === 'allCases') return o.cases.map(c => new Enum(o, c.name));
        for (let t = o; t; t = t.sup) if (t.statics[n]) return t.statics[n].v;
        const m = lookup(o, 'static ' + n); if (m) return bindM(m, o, false);
        err(`type '${o.name}' has no member '${n}'`, node);
      }
      if (o instanceof Tuple) { const i = /^\d+$/.test(n) ? +n : o.l.indexOf(n); if (i >= 0 && i < o.v.length) return o.v[i]; err(`value of tuple type has no member '${n}'`, node); }
      if (o instanceof UI) return new Fn({ native: a => new UI(o.k, o.a, o.ch, [...o.mods, { n, a: a.map(x => ({ l: x.l, v: x.get() })) }]) });
      const x = EXT(o)?.methods[n]; if (x) return bindM(x, ref || o, !!ref?.mut);
      const f = builtin(o, n, node, ref); if (f === undefined) err(`value of type '${kind(o)}' has no member '${n}'`, node); return f;
    }
    const D = v => new Dbl(v), F = f => new Fn({ native: f });
    const opt = v => v === undefined ? null : new Some(v);
    function builtin(o, n, node, ref) {
      const c1 = (f, ...v) => call(f, v.map(x => mkArg(x)), node), arg = (a, i = 0) => a[i].get();
      const fnArg = a => { const x = a[a.length - 1].get(); return x; };
      const mut = () => { if (ref && !ref.mut) err(`cannot use mutating member on immutable value: '${ref.name}' is a 'let' constant`, node); if (!ref) err('cannot use mutating member on immutable value', node); };
      if (isNum(o)) switch (n) {
        case 'description': return show(o); case 'magnitude': return o instanceof Dbl ? D(Math.abs(o.v)) : Math.abs(o);
        case 'isMultiple': return F(a => o % arg(a) === 0);
        case 'rounded': return F(() => D(Math.sign(o.v) * Math.round(Math.abs(o.v)))); case 'squareRoot': return F(() => D(Math.sqrt(o.v)));
        case 'formatted': return F(() => num(o).toLocaleString('en-US')); case 'isNaN': return Number.isNaN(num(o));
      }
      if (typeof o === 'boolean' && n === 'toggle') return F(() => { mut(); ref.set(!o); });
      if (typeof o === 'string') switch (n) {
        case 'count': return [...o].length; case 'isEmpty': return o === ''; case 'description': return o;
        case 'uppercased': return F(() => o.toUpperCase()); case 'lowercased': return F(() => o.toLowerCase()); case 'capitalized': return o.replace(/\b\w/g, x => x.toUpperCase());
        case 'hasPrefix': return F(a => o.startsWith(arg(a))); case 'hasSuffix': return F(a => o.endsWith(arg(a)));
        case 'split': return F(a => o.split(arg(a)).filter(x => x)); case 'components': return F(a => o.split(arg(a)));
        case 'replacingOccurrences': return F(a => o.split(arg(a)).join(arg(a, 1))); case 'trimmingCharacters': return F(() => o.trim());
        case 'append': return F(a => { mut(); ref.set(o + arg(a)); }); case 'isLetter': return /^\p{L}$/u.test(o); case 'isNumber': return /^\p{N}$/u.test(o); case 'isUppercase': return /^\p{Lu}$/u.test(o); case 'isWhitespace': return /^\s$/.test(o);
        case 'contains': return F(a => { const x = arg(a); return x instanceof Fn ? [...o].some(y => c1(x, y)) : o.includes(x); });
      }
      if (o instanceof Range) { if (n === 'contains') return F(a => inRange(o, arg(a))); if (n === 'lowerBound') return o.a; if (n === 'upperBound') return o.b; o = iter(o, node); }
      if (o instanceof Dict) switch (n) {
        case 'count': return o.m.size; case 'isEmpty': return !o.m.size; case 'keys': return [...o.m.values()].map(x => x[0]); case 'values': return [...o.m.values()].map(x => x[1]);
        case 'removeValue': return F(a => { mut(); const k = key(arg(a)), v = o.m.get(k); o.m.delete(k); return v ? new Some(v[1]) : null; }); case 'updateValue': return F(a => { mut(); const k = arg(a, 1), v = o.m.get(key(k)); o.m.set(key(k), [k, arg(a)]); return v ? new Some(v[1]) : null; });
        case 'removeAll': return F(() => { mut(); o.m.clear(); }); case 'mapValues': return F(a => new Dict(new Map([...o.m].map(([k, [x, y]]) => [k, [x, c1(fnArg(a), y)]]))));
        case 'filter': return F(a => new Dict(new Map([...o.m].filter(([, [x, y]]) => c1(fnArg(a), new Tuple([x, y], ['key', 'value']))))));
      }
      if (o instanceof SSet) switch (n) {
        case 'count': return o.m.size; case 'isEmpty': return !o.m.size; case 'contains': return F(a => o.m.has(key(arg(a))));
        case 'insert': return F(a => { mut(); const v = arg(a); o.m.set(key(v), v); }); case 'remove': return F(a => { mut(); o.m.delete(key(arg(a))); });
        case 'union': return F(a => new SSet(new Map([...o.m, ...iter(arg(a)).map(x => [key(x), x])]))); case 'intersection': return F(a => { const k = new Set(iter(arg(a)).map(key)); return new SSet(new Map([...o.m].filter(x => k.has(x[0])))); }); case 'subtracting': return F(a => { const k = new Set(iter(arg(a)).map(key)); return new SSet(new Map([...o.m].filter(x => !k.has(x[0])))); });
      }
      const isStr = typeof o === 'string';
      const xs = Array.isArray(o) ? o : o instanceof Dict || o instanceof SSet || isStr ? iter(o) : null; if (!xs) return;
      const by = a => (p, q) => { if (!a.length) return cmp(p, q, node); const f = arg(a); return f === '<' ? cmp(p, q, node) : f === '>' ? cmp(q, p, node) : c1(f, p, q) ? -1 : c1(f, q, p) ? 1 : 0; };
      const lt = a => a.length ? (p, q) => c1(fnArg(a), p, q) : (p, q) => cmp(p, q, node) < 0;
      switch (n) {
        case 'count': return xs.length; case 'isEmpty': return !xs.length; case 'indices': return new Range(0, xs.length, false); case 'startIndex': return 0; case 'endIndex': return xs.length;
        case 'first': { const v = opt(xs[0]); return Object.assign(F(a => opt(xs.find(x => c1(fnArg(a), x)))), { prop: v }); }
        case 'last': return Object.assign(F(a => opt([...xs].reverse().find(x => c1(fnArg(a), x)))), { prop: opt(xs[xs.length - 1]) });
        case 'append': return F(a => { mut(); const t = ref.ty?.n === 'Array' ? ref.ty.g[0] : null; const v = a[0].get(t); if (a[0].l === 'contentsOf') o.push(...iter(v).map(copy)); else o.push(copy(coerce(v, t, node, a[0].lit))); });
        case 'insert': return F(a => { mut(); const i = arg(a, 1); if (i > o.length) err('Fatal error: Array index is out of range', node); o.splice(i, 0, copy(arg(a))); });
        case 'remove': return F(a => { mut(); const i = arg(a); if (i < 0 || i >= o.length) err('Fatal error: Index out of range', node); return o.splice(i, 1)[0]; });
        case 'removeLast': return F(() => { mut(); if (!o.length) err("Fatal error: Can't remove last element from an empty collection", node); return o.pop(); }); case 'removeFirst': return F(() => { mut(); if (!o.length) err("Fatal error: Can't remove first element from an empty collection", node); return o.shift(); });
        case 'popLast': return F(() => { mut(); return opt(o.pop()); }); case 'removeAll': return F(a => { mut(); const k = a.length ? o.filter(x => !c1(fnArg(a), x)) : []; o.splice(0, o.length, ...k); });
        case 'swapAt': return F(a => { mut(); const i = arg(a), j = arg(a, 1); [o[i], o[j]] = [o[j], o[i]]; });
        case 'sort': return F(a => { mut(); o.sort(by(a)); }); case 'reverse': return F(() => { mut(); o.reverse(); }); case 'shuffled': return F(() => [...xs]);
        case 'sorted': return F(a => [...xs].sort(by(a))); case 'reversed': return F(() => isStr ? [...xs].reverse() : [...xs].reverse());
        case 'map': return F(a => xs.map(x => copy(c1(fnArg(a), x)))); case 'compactMap': return F(a => xs.map(x => c1(fnArg(a), x)).filter(x => x !== null).map(x => x instanceof Some ? x.v : x)); case 'flatMap': return F(a => xs.flatMap(x => iter(c1(fnArg(a), x))));
        case 'filter': return F(a => { const r = xs.filter(x => c1(fnArg(a), x)); return isStr ? r.join('') : o instanceof SSet ? new SSet(new Map(r.map(x => [key(x), x]))) : r; }); case 'forEach': return F(a => { xs.forEach(x => c1(fnArg(a), x)); });
        case 'reduce': return F(a => { let v = a[0].get(); const f = arg(a, 1), lit = a[0].lit; if (a[0].l === 'into') { v = copy(v); const r = { get: () => v, set: x => v = x }; xs.forEach(x => { const e = new Env(f.env, f.self); const cell = { get v() { return v; }, set v(y) { v = y; }, mut: true }; e.v.set(f.ps ? f.ps[0].name : '$0', cell); e.def(f.ps ? f.ps[1].name : '$1', x); void r; body(f.b, e); }); return v; } if (lit && xs.length && xs[0] instanceof Dbl && typeof v === 'number') v = D(v); return xs.reduce((p, x) => typeof f === 'string' ? arith(f, p, x, node) : c1(f, p, x), v); });
        case 'contains': return F(a => { const x = arg(a); return x instanceof Fn ? xs.some(y => c1(x, y)) : xs.some(y => eq(x, y)); }); case 'allSatisfy': return F(a => xs.every(x => c1(fnArg(a), x)));
        case 'firstIndex': return F(a => { const x = arg(a); const i = xs.findIndex(y => x instanceof Fn ? c1(x, y) : eq(x, y)); return i < 0 ? null : new Some(i); });
        case 'min': case 'max': return F(a => { if (!xs.length) return null; const f = lt(a); return new Some(xs.reduce((p, x) => (n === 'min' ? f(x, p) : f(p, x)) ? x : p)); });
        case 'joined': return F(a => a.length ? xs.join(arg(a)) : typeof xs[0] === 'string' || !xs.length ? xs.join('') : xs.flat()); case 'enumerated': return F(() => xs.map((x, i) => new Tuple([i, x], ['offset', 'element'])));
        case 'prefix': return F(a => { const r = xs.slice(0, arg(a)); return isStr ? r.join('') : r; }); case 'suffix': return F(a => { const r = xs.slice(-arg(a)); return isStr ? r.join('') : r; }); case 'dropFirst': return F(a => { const r = xs.slice(a.length ? arg(a) : 1); return isStr ? r.join('') : r; }); case 'dropLast': return F(a => { const r = xs.slice(0, xs.length - (a.length ? arg(a) : 1)); return isStr ? r.join('') : r; });
      }
    }
    const arith = (op, a, b, n, la, lb) => {
      if (a === null || b === null || a instanceof Some || b instanceof Some) err(`value of optional type '${kind(a === null || a instanceof Some ? a : b)}' must be unwrapped to a value of type '${kind((a instanceof Some ? a.v : b instanceof Some ? b.v : a))}'`, n);
      if (isNum(a) && isNum(b)) {
        const d = a instanceof Dbl, e = b instanceof Dbl;
        if (d !== e && !(d ? lb : la)) err(`binary operator '${op}' cannot be applied to operands of type '${kind(a)}' and '${kind(b)}'`, n);
        const x = num(a), y = num(b); let r;
        if (d || e) { r = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : err("'%' is unavailable: use truncatingRemainder for decimals", n); return D(r); }
        if ((op === '/' || op === '%') && y === 0) err('Fatal error: Division by zero', n);
        r = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? Math.trunc(x / y) : x % y;
        if (Math.abs(r) > 9.3e18) err('Fatal error: arithmetic overflow', n); return r;
      }
      if (op === '+' && typeof a === 'string' && typeof b === 'string') return a + b;
      if (op === '+' && Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
      const T = a instanceof Inst ? a.t : b instanceof Inst ? b.t : null, f = T && lookup(T, 'static ' + op); if (f) return call(f, [{ v: a }, { v: b }], n);
      err(`binary operator '${op}' cannot be applied to operands of type '${kind(a)}' and '${kind(b)}'`, n);
    };
    const un = v => { if (v instanceof Fn && 'prop' in v) return v.prop; return v; };
    const selfVal = env => { let s = env.self; if (!s) return; let v = s.v; return v?.isRef ? v.get() : v; };
    // 可寫入的位置：回傳 {get, set, mut, name, ty}
    function lref(e, env) {
      switch (e.k) {
        case 'par': return lref(e.e, env);
        case 'id': {
          if (e.n[0] === '$' && !/^\$\d/.test(e.n)) break;
          const c = env.find(e.n);
          if (c) return { isRef: true, name: e.n, mut: c.mut, ty: c.ty, get: () => c.v, set: v => { if (!c.mut) err(`cannot assign to value: '${e.n}' is a 'let' constant`, e); if (c.once && c.v !== undefined) err(`immutable value '${e.n}' may only be initialized once`, e); const old = c.v; c.v = c.ty ? coerce(v, c.ty, e) : v; if (c.didSet) { const x = new Env(c.env); x.def(c.didSetArg, old); run(c.didSet, x); } } };
          const s = selfVal(env); if (e.n === 'self' && s !== undefined) { const sr = env.self.v; return { isRef: true, name: 'self', ty: { n: kind(s) }, mut: s instanceof Inst && s.t.kind === 'class' ? true : !!env.meth?.mutates && env.self.mut, get: () => s, set: v => { if (!env.meth?.mutates) err("cannot assign to value: 'self' is immutable", e); if (sr?.isRef) sr.set(v); } }; }
          if (s instanceof Inst && (e.n in s.f || s.t.props.some(p => p.pat === e.n) || lookup(s.t, e.n)?.comp)) return lref({ k: 'mem', o: { k: 'id', n: 'self', line: e.line }, n: e.n, line: e.line }, env);
          err(`cannot find '${e.n}' in scope`, e); break;
        }
        case 'mem': {
          const o = ev(e.o, env); if (o instanceof Type) { const c = o.statics[e.n]; if (!c) err(`type '${o.name}' has no member '${e.n}'`, e); return { isRef: true, name: e.n, mut: c.mut, ty: c.ty, get: () => c.v, set: v => { if (!c.mut) err(`cannot assign to property: '${e.n}' is a 'let' constant`, e); c.v = coerce(v, c.ty, e, true); } }; }
          const b = ['id', 'mem', 'sub', 'par', 'force'].includes(e.o.k) ? lref(e.o, env) : { get: () => o, mut: o instanceof Inst && o.t.kind === 'class' };
          if (o instanceof Tuple) { const i = /^\d+$/.test(e.n) ? +e.n : o.l.indexOf(e.n); return { isRef: true, name: b.name, mut: b.mut, get: () => o.v[i], set: v => { if (!b.mut) err(`cannot assign to property: '${b.name}' is a 'let' constant`, e); o.v[i] = v; } }; }
          if (!(o instanceof Inst)) { if (o === null || o instanceof Some) err(`value of optional type '${kind(o)}' must be unwrapped to refer to member '${e.n}'`, e); const v = getMember(o, e.n, e); return { isRef: true, name: e.n, mut: false, get: () => v, set: () => err(`cannot assign to property: '${e.n}' is a get-only property`, e) }; }
          const p = o.t.props.find(p => p.pat === e.n), comp = lookup(o.t, e.n), cls = o.t.kind === 'class';
          if (!p && !comp?.comp) err(`value of type '${o.t.name}' has no member '${e.n}'`, e);
          const priv = p?.mods.has('private') && !(selfVal(env) instanceof Inst && selfVal(env).t === o.t); if (priv) err(`'${e.n}' is inaccessible due to 'private' protection level`, e);
          const init = env.meth?.isInit || env.self?.init, state = p && [...p.mods].some(m => ['@State', '@Binding', '@StateObject', '@Published'].includes(m));
          return { isRef: true, name: e.n, ty: p?.ty || comp?.ty, mut: state || ((cls || b.mut) && (p ? p.mut : true)), get: () => un(getMember(o, e.n, e)), set: v => {
            if (comp?.comp) { if (!comp.set) err(`cannot assign to property: '${e.n}' is a get-only property`, e); const x = selfEnv(comp.env, b.isRef ? b : o, { mutates: true }, true); x.def(comp.setArg, v); run(comp.set, x); return; }
            if (!p.mut && !(init && o.f[e.n] === undefined)) err(`cannot assign to property: '${e.n}' is a 'let' constant`, e);
            if (!cls && !b.mut && !state && !init) err(b.name === 'self' ? "cannot assign to property: 'self' is immutable (mark the method mutating)" : `cannot assign to property: '${b.name}' is a 'let' constant`, e);
            const old = o.f[e.n]; if (old instanceof Bind) { old.set(coerce(v, p.ty, e, true)); return; }
            const nv = coerce(v, p.ty || (p.init && old !== undefined ? infer(old) : null), e, true);
            if (p.willSet && !init) { const x = selfEnv(o.t.env, o, { mutates: true }, true); x.def(p.willSetArg, nv); run(p.willSet, x); }
            o.f[e.n] = nv; if (p.didSet && !init) { const x = selfEnv(o.t.env, o, { mutates: true }, true); x.def(p.didSetArg, old); run(p.didSet, x); }
          } };
        }
        case 'sub': {
          const b = lref(e.o, env), o = b.get(), a = e.a.map(x => ({ l: x.l, v: ev(x.e, env) }));
          const chk = () => { if (!b.mut) err(`cannot assign through subscript: '${b.name}' is a 'let' constant`, e); };
          if (o instanceof Dict) { const k = a[0].v, vt = b.ty?.n === 'Dictionary' ? b.ty.g[1] : null; if (vt && PRIM.has(b.ty.g[0].n) && kind(k) !== b.ty.g[0].n) err(`cannot convert value of type '${kind(k)}' to expected argument type '${b.ty.g[0].n}'`, e); const d = a.find(x => x.l === 'default'); return { isRef: true, name: b.name, mut: b.mut, ty: d ? vt : vt && { n: '?', g: [vt] }, get: () => { const v = o.m.get(key(k)); if (d) { if (!v && b.mut && typeof d.v === 'object') { o.m.set(key(k), [k, d.v]); return d.v; } return v ? v[1] : d.v; } return v ? new Some(v[1]) : null; }, set: v => { chk(); if (v === null) o.m.delete(key(k)); else o.m.set(key(k), [k, coerce(v instanceof Some ? v.v : v, vt, e, true)]); } }; }
          if (Array.isArray(o)) { const i = a[0].v, et = b.ty?.n === 'Array' ? b.ty.g[0] : o.length ? infer(o[0]) : null; if (i instanceof Range) { const [p, q] = [i.a ?? 0, i.b === null ? o.length : i.closed ? i.b + 1 : i.b]; if (q > o.length || p < 0) err('Fatal error: Array index is out of range', e); return { get: () => o.slice(p, q), mut: false, set: () => err('unsupported', e) }; } if (typeof i !== 'number') err(`cannot convert value of type '${kind(i)}' to expected argument type 'Int'`, e); if (i < 0 || i >= o.length) err('Fatal error: Index out of range', e); return { isRef: true, name: b.name, mut: b.mut, ty: et, get: () => o[i], set: v => { chk(); o[i] = coerce(v, et, e, true); } }; }
          if (o instanceof Some || o === null) err(`value of optional type '${kind(o)}' must be unwrapped to refer to member 'subscript'`, e);
          if (typeof o === 'string') err("'subscript' is unavailable: cannot subscript String with an Int (convert it with Array(string) first)", e); err(`value of type '${kind(o)}' has no subscripts`, e); break;
        }
        case 'force': { const b = lref(e.e, env); if (b.get() === null) err('Fatal error: Unexpectedly found nil while unwrapping an Optional value', e); return { ...b, ty: b.ty?.g?.[0], get: () => { const v = b.get(); return v instanceof Some ? v.v : v; }, set: v => b.set(new Some(v)) }; }
      }
      const v = ev(e, env); return { get: () => v, mut: v instanceof Inst && v.t.kind === 'class', set: () => err('cannot assign to this expression', e), name: 'this value' };
    }
    const chainNil = { nil: 1 };
    const FN2 = new Set(['+', '-', '*', '/', '<', '>']);
    function ev(e, env, stmt) {
      switch (e.k) {
        case 'lit': return e.v; case 'par': return ev(e.e, env);
        case 'str': return e.p.map((x, i) => i % 2 ? show(ev(x, env)) : x).join('');
        case 'id': {
          const n = e.n; const c = env.find(n);
          if (c) { if (c.v === undefined && !c.fnv) err(`constant '${n}' used before being initialized`, e); return c.v; }
          const s = selfVal(env);
          if (s !== undefined) {
            if (n === 'self') return s; if (n === 'Self') return s instanceof Type ? s : s.t;
            if (n[0] === '$' && s instanceof Inst && n.slice(1) in s.f) { const k = n.slice(1), r = lref({ k: 'id', n: k, line: e.line }, env); return s.f[k] instanceof Bind ? s.f[k] : new Bind(r.get, r.set); }
            if (s instanceof Inst && (n in s.f || lookup(s.t, n))) return un(getMember(s, n, e, env.self.v?.isRef ? env.self.v : { isRef: true, get: () => s, mut: s.t.kind === 'class' || !!(env.meth?.mutates && env.self.mut) || env.self.init, name: 'self', set: v => { Object.assign(s.f, v.f); } }));
            if (s instanceof Enum && lookup(s.t, n)) return getMember(s, n, e); if (s instanceof Type && (s.statics[n] || lookup(s, 'static ' + n))) return getMember(s, n, e);
            if (!(s instanceof Inst || s instanceof Enum || s instanceof Type)) { const v = EXT(s)?.methods[n] ? getMember(s, n, e) : builtin(s, n, e); if (v !== undefined) return un(v); }
            if (s instanceof Inst && s.t.props.some(p => p.pat === n)) err(`variable '${n}' used before being initialized`, e);
          }
          if (types[n] && !types[n].alias) return types[n]; if (GLOB[n]) return GLOB[n];
          err(`cannot find '${n}' in scope`, e); break;
        }
        case 'ty': { const t = e.ty; return F(a => { const x = a[0]?.get(); if (t.n === 'Array') { if (a[0]?.l === 'repeating') return Array.from({ length: a[1].get() }, () => copy(coerce(x, t.g[0], e, true))); return a.length ? iter(x) : Object.assign([], {}); } if (t.n === 'Dictionary') return new Dict(); if (t.n === 'Set') return new SSet(new Map((a.length ? iter(x) : []).map(y => [key(y), y]))); return call(types[t.n], a, e); }); }
        case 'tup': return e.a.length ? new Tuple(e.a.map(x => copy(ev(x.e, env))), e.a.map(x => x.l)) : undefined;
        case 'arr': { const v = e.xs.map(x => copy(ev(x, env))); if (v.some(x => x instanceof Dbl) && isLit(e)) return v.map(x => typeof x === 'number' ? D(x) : x); return v; }
        case 'dict': return new Dict(new Map(e.kv.map(([a, b]) => { const k = ev(a, env); return [key(k), [k, copy(ev(b, env))]]; })));
        case 'range': return new Range(e.a && ev(e.a, env), e.b && ev(e.b, env), e.closed);
        case 'clo': return new Fn({ clo: true, ps: e.ps, b: e.b, env, self: env.self, line: e.line });
        case 'key': return F(a => e.p.reduce((o, n) => n === 'self' ? o : un(getMember(o, n, e)), a[0].get()));
        case 'dot': { const t = env.dotHint; if (t) return getMember(t, e.n, e); return new UI('.' + e.n, []); }
        case 'un': { const v = ev(e.e, env); if (e.op === '!') { if (typeof v !== 'boolean') err(`cannot convert value of type '${kind(v)}' to expected argument type 'Bool'`, e); return !v; } if (!isNum(v)) err(`unary operator '${e.op}' cannot be applied to an operand of type '${kind(v)}'`, e); return e.op === '-' ? v instanceof Dbl ? D(-v.v) : -v : v; }
        case 'tern': return ev(e.c, env) ? ev(e.a, env) : ev(e.b, env);
        case 'bin': {
          const { op } = e;
          if (op === '&&' || op === '||') { const l = ev(e.l, env); if (typeof l !== 'boolean') err(`cannot convert value of type '${kind(l)}' to expected argument type 'Bool'`, e); return op === '&&' ? l && ev(e.r, env) : l || ev(e.r, env); }
          let l, r; if (e.l.k === 'dot') { r = ev(e.r, env); l = r instanceof Enum || r instanceof Some ? getMember((r.v ?? r).t, e.l.n, e) : ev(e.l, env); } else { l = ev(e.l, env); if (op === '??') { if (l === null) return ev(e.r, env); return l instanceof Some ? l.v : l; } const q = l instanceof Some ? l.v : l; r = e.r.k === 'dot' && q instanceof Enum ? getMember(q.t, e.r.n, e.r) : ev(e.r, env); }
          if (op === '===' || op === '!==') { const x = (l instanceof Some ? l.v : l) === (r instanceof Some ? r.v : r); return op === '===' ? x : !x; }
          if (op === '==' || op === '!=') { const a = l instanceof Some ? l.v : l, b = r instanceof Some ? r.v : r; if (a !== null && b !== null && !(isNum(a) && isNum(b)) && kind(a) !== kind(b) && [a, b].every(x => ['number', 'string', 'boolean'].includes(typeof x))) err(`binary operator '==' cannot be applied to operands of type '${kind(a)}' and '${kind(b)}'`, e); return op === '==' ? eq(l, r) : !eq(l, r); }
          if (['<', '>', '<=', '>='].includes(op)) { const c = cmp(l, r, e); return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0; }
          return arith(op, l, r, e, isLit(e.l), isLit(e.r));
        }
        case 'asg': {
          if (e.l.k === 'id' && e.l.n === '_') { ev(e.r, env); return; }
          if (hasOpt(e.l) || e.l.k === 'chain') { try { const L = e.l.k === 'chain' ? e.l.e : e.l; const o = ev(L.o, env); if (o === chainNil) return; const t = new Env(env); t.def('·', o, true); const r = lref({ ...L, o: { k: 'id', n: '·', line: e.line } }, t); r.set(e.op === '=' ? evalTy(e.r, env, r.ty) : arith(e.op[0], r.get(), ev(e.r, env), e, false, isLit(e.r))); } catch (x) { if (x !== chainNil) throw x; } return; }
          if (e.l.k === 'tup') { const v = ev(e.r, env); e.l.a.forEach((x, i) => lref(x.e, env).set(v.v[i])); return; }
          const r = lref(e.l, env); if (e.op === '=') { const v = copy(evalTy(e.r, env, r.ty)); r.set(v); } else { const old = r.get(); r.set(copy(arith(e.op[0], old, ev(e.r, env), e, false, isLit(e.r)))); } return;
        }
        case 'chain': try { const v = un(ev(e.e, env)); return v === null || v instanceof Some || v === undefined ? v : new Some(v); } catch (x) { if (x === chainNil) return null; throw x; }
        case 'opt': { const v = un(ev(e.e, env)); if (v === null) throw chainNil; if (!(v instanceof Some)) err(`cannot use optional chaining on non-optional value of type '${kind(v)}'`, e); return v.v; }
        case 'force': { const v = un(ev(e.e, env)); if (v === null) err('Fatal error: Unexpectedly found nil while unwrapping an Optional value', e); if (!(v instanceof Some)) err(`cannot force unwrap value of non-optional type '${kind(v)}'`, e); return v.v; }
        case 'try': if (e.f === '?') { try { const v = ev(e.e, env); return v === null || v instanceof Some ? v : new Some(v); } catch (x) { if (x instanceof Thrown) return null; throw x; } } if (e.f === '!') { try { return ev(e.e, env); } catch (x) { if (x instanceof Thrown) err(`Fatal error: 'try!' expression unexpectedly raised an error: ${show(x.v)}`, e); throw x; } } return ev(e.e, env);
        case 'is': return isA(ev(e.e, env), e.ty);
        case 'as': { const v = ev(e.e, env); if (!e.f) return coerce(v, e.ty, e, isLit(e.e)); const ok = isA(v, e.ty) && v !== null; if (e.f === '!' && !ok) err(`Could not cast value of type '${kind(v)}' to '${e.ty.n}'`, e); return e.f === '!' ? v : ok ? new Some(v instanceof Some ? v.v : v) : null; }
        case 'mem': {
          if (e.o.k === 'id' && e.o.n === 'super') { const s = selfVal(env), m = lookup(env.meth.owner.sup, e.n); if (e.n === 'init') return F((a, n) => { for (let t = env.meth.owner.sup; t; t = t.sup) if (t.inits.length) { const f = t.inits.find(i => i.ps.length === a.length) || t.inits[0]; const sv = { ...s }; void sv; const en = new Env(t.env || G, { v: s, mut: true, init: true }); en.meth = { mutates: true, owner: t, isInit: true }; bindArgs(f.ps, a, en, G, 'init', n); try { run(f.b, en); } catch (x) { if (!(x instanceof Ret)) throw x; } return; } }); if (!m) err(`superclass has no member '${e.n}'`, e); return bindM(m, s, true); }
          const o = ev(e.o, env);
          if (o instanceof Bind) { const v = o.get(); if (v instanceof Inst) return new Bind(() => v.f[e.n], x => { v.f[e.n] = x; }); }
          if (o instanceof Inst && !(selfVal(env) instanceof Inst && selfVal(env).t === o.t)) { const p = o.t.props.find(p => p.pat === e.n) || lookup(o.t, e.n); if (p?.mods?.has?.('private') && !p.mods.has('@State')) err(`'${e.n}' is inaccessible due to 'private' protection level`, e); }
          return stmtMem(o, e, env);
        }
        case 'sub': if (hasOpt(e.o)) { const t = new Env(env); t.def('·', ev(e.o, env), false); return lref({ ...e, o: { k: 'id', n: '·', line: e.line } }, t).get(); } return lref(e, env).get();
        case 'call': return callExpr(null, e, env);
        case 'if': { const n = new Env(env); const b = conds(e.cs, n) ? e.a : e.b; if (!b) return; return branch(b, b === e.a ? n : new Env(env), env, stmt); }
        case 'switch': {
          const v = ev(e.e, env); const q = v instanceof Some ? v.v : v;
          if (q instanceof Enum && !e.cs.some(c => !c.ps || c.ps.some(p => ['any', 'name'].includes(p.pat.k) && !p.w))) { const miss = q.t.cases.find(c => !e.cs.some(k => k.ps.some(p => p.pat.n === c.name || p.pat.k === 'val' ))); if (miss) err(`switch must be exhaustive: missing case .${miss.name}`, e); }
          for (let i = 0; i < e.cs.length; i++) { const c = e.cs[i], n = new Env(env); if (c.ps && !c.ps.some(p => match(p.pat, v, n) && (!p.w || ev(p.w, n)))) continue; try { return branch(c.b, n, env, stmt); } catch (x) { if (x === BRK) return; if (x === FALL) { run(e.cs[i + 1].b, new Env(env)); return; } throw x; } }
          err('switch must be exhaustive: no case matches, add a default', e); break;
        }
        case 'inout': err("use of extraneous '&'", e);
      }
      err('unsupported expression ' + e.k, e);
    }
    const branch = (b, n, env, stmt) => { if (env.hint) n.hint = env.hint; if (b.length === 1 && b[0].k === 'expr') return env.hint ? evalTy(b[0].e, n, env.hint) : ev(b[0].e, n, stmt); run(b, n); };
    const stmtMem = (o, e, env) => {
      let ref; if (['id', 'mem', 'sub', 'par', 'force'].includes(e.o.k) && !hasOpt(e.o) && !(o instanceof Type) && !(o instanceof UI) && !(e.o.k === 'id' && FN2.has(e.o.n))) { try { ref = lref(e.o, env); } catch (x) { if (!(x instanceof SwErr)) throw x; } }
      if (ref) { const m = o instanceof Inst || o instanceof Enum ? lookup(o.t, e.n) : EXT(o)?.methods[e.n]; if (m?.mutates && !ref.mut && !(o instanceof Inst && o.t.kind === 'class')) err(`cannot use mutating member on immutable value: '${ref.name}' is a 'let' constant`, e); }
      return un2(getMember(o, e.n, e, ref ? { ...ref, isRef: true } : undefined), e);
    };
    const un2 = (v, e) => v instanceof Fn && 'prop' in v && !e.called ? v.prop : v;
    function callExpr(f, e, env) {
      if (!f) { if (e.f.k === 'mem') e.f.called = true; if (e.f.k === 'id' && !env.find(e.f.n) && VIEWS.has(e.f.n) && !types[e.f.n]) return view(e, env); f = ev(e.f, env); }
      const args = e.a.map(a => {
        if (a.e.k === 'inout') return { l: a.l, ref: lref(a.e.e, env), get: () => err("use of extraneous '&'", e) };
        if (a.e.k === 'id' && FN2.has(a.e.n)) return { l: a.l, get: () => a.e.n };
        return { l: a.l, tr: a.tr, lit: isLit(a.e), get: ty => ty ? evalTy(a.e, env, ty.n === 'fn' || ty.g ? (ty.n === 'fn' ? null : ty) : types[ty.n] || PRIM.has(ty.n) ? ty : null) : ev(a.e, env) };
      });
      if (f instanceof Fn && !f.native && !f.clo && f.mutates && f.self && !f.self.mut && !(f.self.v instanceof Inst && f.self.v.t.kind === 'class')) err("cannot use mutating member on immutable value: 'self' is immutable", e);
      const T = f instanceof Fn && f.g?.length ? f.g : null;
      if (T) return call({ ...f, __proto__: Fn.prototype, ps: f.ps.map(p => T.includes(p.ty.n) ? { ...p, ty: { n: 'Any' } } : p) }, args, e);
      return call(f, args, e);
    }
    const print = a => { const g = n => a.find(x => x.l === n); const sep = g('separator')?.get() ?? ' ', end = g('terminator')?.get() ?? '\n'; onPrint(a.filter(x => !x.l).map(x => show(x.get())).join(sep) + end); };
    const conv = {
      Int: a => { const v = a[0].get(); if (typeof v === 'string') return /^[+-]?\d+$/.test(v) ? new Some(+v) : null; if (v instanceof Some || v === null) err(`value of optional type '${kind(v)}' must be unwrapped`); return Math.trunc(num(v)); },
      Double: a => { const v = a[0].get(); if (typeof v === 'string') return v.trim() !== '' && !Number.isNaN(+v) ? new Some(D(+v)) : null; return D(num(v)); },
      String: a => { if (!a.length) return ''; if (a[0].l === 'format') { let i = 1; return a[0].get().replace(/%(0?)(\d*)(?:\.(\d+))?(?:l?[d]|f|@|%)/g, (m, z, w, d) => { if (m === '%%') return '%'; const v = a[i++]?.get(); if (v === undefined) err('not enough arguments for format'); const s = m.endsWith('f') ? num(v).toFixed(d === undefined ? 6 : +d) : show(v); return s.padStart(+w || 0, z || ' '); }); } if (a[0].l === 'repeating') return a[0].get().repeat(a[1].get()); const v = a[0].get(); return Array.isArray(v) ? v.join('') : show(v); }, Bool: a => { const v = a[0].get(); return v === 'true' ? new Some(true) : v === 'false' ? new Some(false) : null; },
      Array: a => a[0]?.l === 'repeating' ? Array.from({ length: a[1].get() }, () => copy(a[0].get())) : a.length ? [...iter(a[0].get())] : [], Set: a => new SSet(new Map((a.length ? iter(a[0].get()) : []).map(x => [key(x), x]))), Character: a => a[0].get(),
      Dictionary: a => { const xs = iter(a[0].get()); if (a[0].l === 'grouping') { const d = new Dict(), f = a[1].get(); xs.forEach(x => { const k = call(f, [mkArg(x)]); if (!d.m.has(key(k))) d.m.set(key(k), [k, []]); d.m.get(key(k))[1].push(x); }); return d; } return new Dict(new Map(xs.map(t => [key(t.v[0]), [t.v[0], t.v[1]]]))); },
    };
    const pick = s => (a, n) => a.map(x => x.get()).reduce((p, x) => s * cmp(x, p, n) > 0 ? x : p);
    const GLOB = {
      print: F(print), abs: F(a => { const v = a[0].get(); return v instanceof Dbl ? D(Math.abs(v.v)) : Math.abs(v); }), min: F(pick(-1)), max: F(pick(1)), sqrt: F(a => D(Math.sqrt(num(a[0].get())))), pow: F(a => D(num(a[0].get()) ** num(a[1].get()))), stride: F(a => { const [p, q, s] = a.map(x => x.get()), o = [], inc = a[1].l === 'through'; for (let i = num(p); s > 0 ? (inc ? i <= num(q) : i < num(q)) : (inc ? i >= num(q) : i > num(q)); i += num(s)) o.push(i); return o; }),
      zip: F(a => { const x = iter(a[0].get()), y = iter(a[1].get()); return x.slice(0, y.length).map((v, i) => new Tuple([v, y[i]], [])); }), type: F(a => { const v = a[0].get(); return v instanceof Inst || v instanceof Enum ? v.t : kind(v); }), swap: F(a => { const x = a[0].ref.get(), y = a[1].ref.get(); a[0].ref.set(y); a[1].ref.set(x); }), fatalError: F((a, n) => err('Fatal error: ' + (a[0]?.get() ?? ''), n)),
      ...Object.fromEntries(Object.entries(conv).map(([k, f]) => [k, F(f)])),
    };
    // ---------- SwiftUI ----------
    const VIEWS = new Set(['VStack', 'HStack', 'ZStack', 'Text', 'Button', 'Image', 'Spacer', 'Divider', 'List', 'ForEach', 'TextField', 'Toggle', 'Form', 'Section', 'NavigationStack', 'ScrollView', 'Group', 'Color', 'Slider', 'Stepper', 'Circle', 'Rectangle', 'RoundedRectangle', 'Label', 'NavigationLink', 'ProgressView']);
    function view(e, env) {
      const n = e.f.n, args = [], ch = []; let act = null;
      for (const a of e.a) {
        if (a.e.k === 'clo') { if (a.l === 'action' || (n === 'Button' && a.tr && a.l !== 'label')) { act = new Fn({ clo: true, ps: [], b: a.e.b, env, self: env.self }); continue; } if (n === 'ForEach' || (n === 'List' && args.some(x => !x.l))) { const data = iter(args.find(x => !x.l).v, e); for (const x of data) { const s = new Env(env); s.def(a.e.ps?.[0].name ?? '$0', x, false); ch.push(...build(a.e.b, s)); } continue; } ch.push(...build(a.e.b, new Env(env))); continue; }
        args.push({ l: a.l, v: ev(a.e, env) });
      }
      if (act) args.push({ l: 'action', v: act }); return new UI(n, args, ch);
    }
    const uiState = new Map();
    let acts = [];
    const uv = v => v instanceof UI ? { ui: v.k, mods: v.mods.map(m => m.n) } : v instanceof Dbl ? v.v : v instanceof Some ? uv(v.v) : v instanceof Bind ? { bind: acts.push(v) - 1, val: uv(v.get()) } : v instanceof Fn ? { act: acts.push(v) - 1 } : v instanceof Inst || v instanceof Type ? null : Array.isArray(v) || v instanceof Range ? null : v;
    function render(v, path) {
      if (v instanceof UI && v.k === 'Custom') { const r = render(v.a[0].v, path); r.mods = [...(r.mods || []), ...v.mods.map(m => ({ n: m.n, a: m.a.map(a => ({ l: a.l, v: uv(a.v) })) }))]; return r; }
      if (v instanceof Inst) {
        const st = v.t.props.filter(p => p.mods.has('@State') || p.mods.has('@StateObject')), id = path + v.t.name;
        if (st.length) { if (uiState.has(id)) { const o = uiState.get(id); st.forEach(p => { v.f[p.pat] = o.f[p.pat]; }); if (o !== v) for (const k in v.f) if (!st.some(p => p.pat === k)) o.f[k] = v.f[k]; v = o; } else uiState.set(id, v); }
        const m = lookup(v.t, 'body'); if (!m) err(`type '${v.t.name}' does not conform to protocol 'View': missing body`);
        const xs = build(m.get.length === 1 && m.get[0].k === 'ret' ? [{ k: 'expr', e: m.get[0].e }] : m.get, selfEnv(m.env, v, m, false));
        return xs.length === 1 ? render(xs[0], id + '/') : { k: 'VStack', a: [], ch: xs.map((x, i) => render(x, id + '/' + i)), mods: [] };
      }
      return { k: v.k, a: v.a.map(a => ({ l: a.l, v: uv(a.v) })), ch: v.ch.map((c, i) => render(c, path + i + '.')), mods: v.mods.map(m => ({ n: m.n, a: m.a.map(a => ({ l: a.l, v: uv(a.v) })) })) };
    }
    const ui_ = {
      show() { const T = types.ContentView || Object.values(types).find(t => t.conf?.includes('View')); if (!T) return null; ui ??= construct(T, [], 0); acts = []; steps = 0; return render(ui, ''); },
      act(i, val) { steps = 0; const a = acts[i]; if (a instanceof Bind) a.set(val); else call(a, []); },
      texts() { const o = []; const w = v => { if (!v) return; if (v.k === 'Text' || v.k === 'Button' || v.k === 'Label') { const t = v.a.find(a => !a.l); if (t) o.push(String(t.v)); } v.ch.forEach(w); }; w(this.show()); return o; },
      find(k) { const o = []; const w = v => { if (v.k === k) o.push(v); v.ch.forEach(w); }; const r = this.show(); if (r) w(r); return o; },
      tap(t) { const flat = v => v.a.filter(a => !a.l && typeof a.v === 'string').map(a => a.v).concat(v.ch.flatMap(flat)); const b = this.find('Button').find(b => flat(b).includes(t)); if (!b) return `cannot find the button "${t}"`; this.act(b.a.find(a => a.l === 'action').v.act); return this.texts(); },
      input(i, val) { const f = this.find('TextField').concat(this.find('Toggle'))[i]; if (!f) return 'cannot find an input'; const b = f.a.find(a => a.v?.bind !== undefined); if (!b) return 'not bound to a $variable'; this.act(b.v.bind, val); return this.texts(); },
      mods(k, i = 0) { return ((VIEWS.has(k) ? this.find(k) : this.find('Text').concat(this.find('Button')).filter(v => v.a.some(a => !a.l && a.v === k)))[i]?.mods || []).map(m => m.n); },
    };
    const prog = src => new Parser(lex(src)).program();
    const run0 = ast => { for (const s of ast) if (s.k === 'type' && s.kind === 'protocol') declare(s, G); for (const s of ast) if (s.k === 'func') exec(s, G); const later = []; for (const s of ast) if (s.k === 'type' && s.kind !== 'protocol' && s.kind !== 'extension') { try { declare(s, G); } catch (e) { later.push([s, e]); } } for (const [s, e] of later) { if (!ast.some(x => x.kind === 'extension')) { if (!/cannot find/.test(e.message)) throw e; } } for (const s of ast) if (s.kind === 'extension') declare(s, G); for (const [s] of later) declare(s, G); for (const s of ast) if (s.k !== 'func' && !(s.k === 'type')) exec(s, G); };
    return {
      run: src => { try { run0(prog(src)); } catch (e) { if (e instanceof Thrown) throw new SwErr('Fatal error: Error raised at top level: ' + show(e.v), e.line); throw e; } },
      // 檢查用：在同一個全域執行一小段程式，回傳最後一個運算式
      eval: code => { const b = prog(code); steps = 0; call.depth = 0; const env = new Env(G); let v; try { for (const s of b) if (s.k === 'expr') v = ev(s.e, env); else exec(s, env); } catch (e) { if (e instanceof Thrown) return 'throw ' + show(e.v); throw e; } return show(v, true); },
      ui: ui_, types,
    };
  }
  return { create, SwErr };
})();
