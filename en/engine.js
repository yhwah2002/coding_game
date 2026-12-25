// Python 引擎的 Web Worker。Brython 與 SQLite 都從 CDN 以腳本載入，在這裡執行玩家的程式。
// 主執行緒會用一小段 blob 啟動它，並先設好 self.BASE（本頁檔案的位址）。
const CDN = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'];
const load = path => {
  let last;
  for (const host of CDN) {
    try { importScripts(host + path); return; } catch (e) { last = e; }
  }
  throw last;
};
self.pySleep = ms => new Promise(r => setTimeout(r, ms));
self.pyDefer = () => { let r; const p = new Promise(x => { r = x; }); p.done = () => r(); return p; };
self.reply = json => self.postMessage({ type: 'result', json });

let SQL = null, kit = false;
const dbs = [];
self.sqlOpen = () => dbs.push(new SQL.Database()) - 1;
self.sqlRun = (id, sql, params) => {
  const db = dbs[id];
  try {
    const st = db.prepare(sql);
    st.bind(JSON.parse(params));
    const rows = [];
    while (st.step()) rows.push(st.get());
    const cols = st.getColumnNames();
    st.free();
    const last = db.exec('select last_insert_rowid()')[0].values[0][0];
    return JSON.stringify({ rows, cols, last, changes: db.getRowsModified() });
  } catch (e) {
    return JSON.stringify({ error: String(e.message || e) });
  }
};

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'boot') {
      self.postMessage({ type: 'stage', n: 1 });
      load('brython@3.15.0/brython.js');
      self.postMessage({ type: 'stage', n: 2 });
      load('brython@3.15.0/brython_stdlib.js');
      self.postMessage({ type: 'stage', n: 3 });
      self.__BRYTHON__.runPythonSource(m.engine, 'dojo_engine');
      if (!self.pyStart) throw new Error('The engine did not start');
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'run') {
      if (!SQL && /sqlite3/.test(m.req.src)) {
        load('sql.js@1.13.0/dist/sql-asm.js');
        SQL = await initSqlJs();
      }
      if (m.req.kit && !kit) { self.pyInstall(m.req.kit); kit = true; }
      delete m.req.kit;
      while (dbs.length) dbs.pop().close();
      self.pyStart(JSON.stringify(m.req));
    }
  } catch (x) {
    let s = '';
    try { s = x.$message || x.message || String(x); } catch { s = 'unknown'; }
    self.postMessage({ type: 'fatal', message: s });
  }
};
