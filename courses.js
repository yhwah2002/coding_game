// 22 款遊戲的資料，以及所有手繪角色。
const GROUPS = [
  ['從這裡開始', '沒寫過程式就選 Python，再學 Git 和終端機。', ['python', 'git', 'linux']],
  ['讓電腦學會思考', '玩完 Python 就可以挑戰。', ['ai', 'ml', 'algo']],
  ['做出看得見的網頁', '照順序玩：HTML、CSS、JavaScript，後面會越來越輕鬆。', ['html', 'css', 'js', 'frontend', 'ts', 'react']],
  ['幕後與上線', '資料、伺服器、安全，還有讓全世界打得開。', ['sql', 'backend', 'fullstack', 'security', 'devops']],
  ['更多語言', '會了第一種，第二種會快很多。', ['swift', 'java', 'csharp', 'c', 'cpp']],
];
const COURSES = {
  python: { name: 'Python', kind: 'py', mode: 'python', c: '#2f6ea3', n: 43, note: '從第一行 print 到做出黑客松作品' },
  git: { name: 'Git', kind: 'shell', mode: 'shell', c: '#d9532c', n: 9, note: '存檔、分支、跟隊友合作不打架' },
  linux: { name: '終端機', kind: 'shell', mode: 'shell', c: '#3b4650', n: 10, note: '用文字指揮電腦，救回當機的伺服器' },
  html: { name: 'HTML', kind: 'html', mode: 'htmlmixed', c: '#e0632b', n: 12, note: '網頁的骨架，也要讓每個人都能用' },
  css: { name: 'CSS', kind: 'css', mode: 'css', c: '#1f8fbf', n: 12, note: '顏色、排版、手機版和動畫' },
  js: { name: 'JavaScript', kind: 'js', mode: 'javascript', c: '#d9a400', n: 15, note: '讓網頁動起來的語言' },
  frontend: { name: '前端開發', kind: 'web', mode: 'javascript', c: '#c43d6b', n: 11, note: '事件、狀態、串接 API，做出真的能用的介面' },
  ts: { name: 'TypeScript', kind: 'ts', mode: 'text/typescript', c: '#3568b8', n: 12, note: '寫錯之前就先提醒你' },
  react: { name: 'React', kind: 'react', mode: 'jsx', c: '#0f8b8d', n: 12, note: '用元件拼出大型網頁' },
  sql: { name: 'SQL', kind: 'sql', mode: 'text/x-sqlite', c: '#8a5a2b', n: 15, note: '向資料庫問出任何答案' },
  backend: { name: '後端開發', kind: 'js', mode: 'javascript', c: '#4c7a34', n: 13, note: 'API、登入、資料庫、測試' },
  fullstack: { name: '全端開發', kind: 'full', mode: 'javascript', c: '#b0413e', n: 8, note: '從資料庫到畫面，一個人做完' },
  security: { name: '資安', kind: 'js', mode: 'javascript', c: '#5b4636', n: 11, note: '學會守住自己的網站' },
  devops: { name: 'DevOps', kind: 'config:yaml', mode: 'yaml', c: '#2a7f9e', n: 10, note: 'Docker、自動測試、部署上線' },
  ml: { name: '機器學習', kind: 'ml', mode: 'python', c: '#b86a12', n: 12, note: '用 Python 從資料找出規律' },
  ai: { name: 'AI 基礎', kind: 'py', mode: 'python', c: '#a8456b', n: 12, note: '親手做出迷你語言模型和 AI 代理' },
  algo: { name: '演算法', kind: 'py', mode: 'python', c: '#5d7a1f', n: 13, note: '寫得快，也過得了面試' },
  swift: { name: 'Swift', kind: 'swift', mode: 'text/x-swift', c: '#e2502f', n: 11, note: '做出 iPhone App 的畫面' },
  java: { name: 'Java', kind: 'java', mode: 'text/x-java', c: '#9a4a24', n: 10, note: '大型系統的老大哥' },
  csharp: { name: 'C#', kind: 'cs', mode: 'text/x-csharp', c: '#7a3f86', n: 10, note: '做遊戲，最後寫出戰鬥引擎' },
  c: { name: 'C', kind: 'c', mode: 'text/x-csrc', c: '#4a5a78', n: 11, note: '指標、記憶體，真正懂電腦' },
  cpp: { name: 'C++', kind: 'cpp', mode: 'text/x-c++src', c: '#1d5f8a', n: 10, note: '又快又強的工具箱' },
};
for (const id in COURSES) COURSES[id].id = id;
const RANKS = [[0, '蛇蛋', 'Egg'], [60, '小蛇', 'Hatchling'], [250, '草蛇', 'Grass snake'], [600, '錦蛇', 'Rat snake'], [1200, '眼鏡蛇', 'Cobra'], [2200, '蟒蛇', 'Python'], [4000, '巨蟒', 'Giant python'], [6500, '神龍', 'Dragon']];
const GROUPS_EN = [['Start here', 'Never coded before? Pick Python, then learn Git and the terminal.'], ['Teach computers to think', 'Ready for these once you finish Python.'], ['Build pages you can see', 'Play in order: HTML, CSS, JavaScript. It gets easier as you go.'], ['Behind the scenes and online', 'Data, servers, safety, and letting the whole world open it.'], ['More languages', 'Once you know one, the second comes much faster.']];
// 名稱沒寫就跟中文版一樣
const COURSES_EN = {
  python: ['', 'From your first print to a hackathon project'], git: ['', 'Save points, branches, teamwork without fights'], linux: ['Terminal', 'Command a computer with words and rescue a crashed server'],
  html: ['', 'The skeleton of web pages that work for everyone'], css: ['', 'Colour, layout, phones and animation'], js: ['', 'The language that makes pages move'],
  frontend: ['Frontend', 'Events, state and APIs: interfaces that really work'], ts: ['', 'Warns you before the mistake happens'], react: ['', 'Build large sites out of components'],
  sql: ['', 'Get any answer out of a database'], backend: ['Backend', 'APIs, login, databases, tests'], fullstack: ['Full stack', 'From database to screen, all by yourself'],
  security: ['Security', 'Learn to defend your own site'], devops: ['', 'Docker, automatic tests, going live'], ml: ['Machine learning', 'Find patterns in data with Python'],
  ai: ['AI basics', 'Build a mini language model and an AI agent'], algo: ['Algorithms', 'Write fast code and pass interviews'], swift: ['', 'Make iPhone app screens'],
  java: ['', 'The veteran of large systems'], csharp: ['', 'Made for games. Finish with a battle engine'], c: ['', 'Pointers and memory: truly understand computers'], cpp: ['', 'A fast and powerful toolbox'],
};
let courseLang = 'zh';
const groups = () => courseLang === 'en' ? GROUPS.map((g, i) => [...GROUPS_EN[i], g[2]]) : GROUPS;
const ranks = () => courseLang === 'en' ? RANKS.map(r => [r[0], r[2]]) : RANKS;
const setCourseLang = l => { courseLang = l; for (const id in COURSES) { const c = COURSES[id], [n, d] = COURSES_EN[id]; c.zh ??= [c.name, c.note]; [c.name, c.note] = l === 'en' ? [n || c.zh[0], d] : c.zh; } };

const ART = (() => {
  let uid = 0;
  const rng = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return () => { h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
  const HUES = [['#ff7a59', '#d4502f', '#ffb199'], ['#7cc04b', '#54922b', '#b5e28d'], ['#f2b632', '#c78a12', '#ffdf85'], ['#6db7e8', '#3a86bd', '#b3dcf7'], ['#d678a8', '#a94b7d', '#f0b3d1'], ['#a48bd0', '#7458a8', '#cfbfec'], ['#5cc0a7', '#318f78', '#a6e3d4']];
  // 蟲：同一個名字永遠長一樣
  const bug = (name, boss) => {
    const r = rng(name), [base, dark, light] = HUES[r() * HUES.length | 0], id = 'b' + ++uid, kind = r() * 4 | 0, eyes = 1 + (r() * 3 | 0), ink = '#1b2733';
    const body = ['M60 26c26 0 38 20 38 42s-16 34-38 34-38-12-38-34 12-42 38-42z', 'M60 34c30 0 44 14 44 34s-18 32-44 32-44-12-44-32 14-34 44-34z', 'M60 20c20 0 30 14 30 30 0 10 8 16 8 30 0 14-14 22-38 22S22 94 22 80c0-14 8-20 8-30 0-16 10-30 30-30z', 'M28 60c0-20 12-30 32-30s32 10 32 30c0 6 8 10 8 22 0 14-18 20-40 20s-40-6-40-20c0-12 8-16 8-22z'][kind];
    const legs = [0, 1, 2].map(i => `<path d="M${30 - i * 3} ${70 + i * 10}q-${14 + i * 2}-4-${18 + r() * 4} ${8 + i * 3}M${90 + i * 3} ${70 + i * 10}q${14 + i * 2}-4 ${18 + r() * 4} ${8 + i * 3}"/>`).join('');
    const ant = r() < .5 ? '<path d="M46 34Q40 14 26 14M74 34Q80 14 94 14"/><circle cx="26" cy="14" r="4"/><circle cx="94" cy="14" r="4"/>' : '<path d="M48 32Q50 16 40 8M72 32Q70 16 80 8"/><circle cx="40" cy="8" r="4"/><circle cx="80" cy="8" r="4"/>';
    const spots = [0, 1, 2, 3].map(() => `<circle cx="${28 + r() * 64}" cy="${68 + r() * 26}" r="${3 + r() * 5}"/>`).join('');
    const ex = [[60], [46, 74], [40, 60, 80]][eyes - 1], er = [15, 11, 8][eyes - 1], look = r() * 4 - 2;
    const eye = ex.map((x, i) => `<circle cx="${x}" cy="${54 - (eyes === 3 && i === 1 ? 8 : 0)}" r="${er}" fill="#fff"/><circle cx="${x + look}" cy="${56 - (eyes === 3 && i === 1 ? 8 : 0)}" r="${er * .5}" fill="${ink}"/>`).join('');
    const mouth = [`<path d="M46 78q14 12 28 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`, `<path d="M44 76h32q-2 14-16 14T44 76z" fill="${ink}"/><path d="M50 76l4 6 4-6zM64 76l4 6 4-6z" fill="#fff"/>`, `<path d="M46 80l5-5 5 5 5-5 5 5 5-5 4 5" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`][r() * 3 | 0];
    const top = boss ? `<path d="M36 28l-4-24 16 12L60 0l12 16L88 4l-4 24z" fill="#ffd43b"/><path d="M36 28l-1.500-8h51l-1.500 8z" fill="#d99a00"/><circle cx="60" cy="14" r="4" fill="#ff6b4a"/><path d="M34 40l18 6M86 40l-18 6" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>` : '';
    return `<svg class="bug" viewBox="0 -4 120 116" aria-hidden="true"><ellipse cx="60" cy="104" rx="40" ry="6" fill="#000" opacity=".16"/><g fill="none" stroke="${dark}" stroke-width="5" stroke-linecap="round">${legs}</g><g fill="${dark}" stroke="${dark}" stroke-width="4" stroke-linecap="round">${boss ? '' : ant.replace(/<path/g, '<path fill="none"')}</g><clipPath id="${id}"><path d="${body}"/></clipPath><path d="${body}" fill="${base}"/><g clip-path="url(#${id})"><path d="M0 84q60 26 120-14v60H0z" fill="${dark}" opacity=".75"/><g fill="${dark}" opacity=".5">${spots}</g><ellipse cx="42" cy="36" rx="20" ry="9" fill="${light}" transform="rotate(-24 42 36)"/></g>${eye}${mouth}${top}</svg>`;
  };
  const head = (mood = '') => `<svg class="snake" viewBox="0 0 120 112" aria-hidden="true"><ellipse cx="54" cy="104" rx="44" ry="6" fill="#000" opacity=".16"/><path d="M20 92h60a10 10 0 0 0 0-24H34a14 14 0 0 1 0-28h18" fill="none" stroke="#2f6ea3" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 97h58" stroke="#1d4c76" stroke-width="8" stroke-linecap="round"/><path d="M30 86l6 5-6 5M50 86l6 5-6 5M68 86l6 5-6 5" fill="none" stroke="#ffd43b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M52 34c0-18 14-28 34-28 18 0 30 10 30 24S102 54 84 54c-20 0-32-6-32-20z" fill="#2f6ea3"/><path d="M54 40c4 9 14 14 30 14 16 0 28-7 31-18-10 8-46 12-61 4z" fill="#1d4c76"/><ellipse cx="78" cy="14" rx="16" ry="4.500" fill="#6aa6d6"/>${mood === 'win' ? '<path d="M66 26q6-9 12 0M92 26q6-9 12 0" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round"/>' : `<circle cx="74" cy="25" r="9" fill="#fff"/><circle cx="98" cy="25" r="9" fill="#fff"/><circle cx="77" cy="26" r="4.500" fill="#132233"/><circle cx="101" cy="26" r="4.500" fill="#132233"/>${mood === 'hurt' ? '<path d="M64 14l14 6M108 14l-14 6" stroke="#132233" stroke-width="4" stroke-linecap="round"/>' : ''}`}<path d="M78 43q12 6 24-1" fill="none" stroke="#132233" stroke-width="3" stroke-linecap="round"/><path d="M103 43l9 5M112 48l6-2M112 48l3 6" stroke="#ff6b4a" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`;
  const scene = () => {
    const hump = (x, w, h) => `<path d="M${x} 440V${380 - h + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V440" fill="none" stroke="#2f6ea3" stroke-width="62"/><path d="M${x - 14} 440V${380 - h + w / 2}a${w / 2 + 14} ${w / 2 + 14} 0 0 1 ${w / 2 + 14}-${w / 2 + 14}" fill="none" stroke="#6aa6d6" stroke-width="10" stroke-linecap="round"/><path d="M${x + w + 20} 440V${380 - h + w / 2}" stroke="#1d4c76" stroke-width="22" fill="none"/>` + [.12, .3, .5, .7, .88].map(t => { const a = Math.PI * (1 - t), cx = x + w / 2 + Math.cos(a) * w / 2, cy = 380 - h + w / 2 - Math.sin(a) * w / 2; return `<path d="M-11 0L0-14 11 0 0 14z" fill="#ffd43b" transform="translate(${cx} ${cy}) rotate(${90 - a * 180 / Math.PI})"/>`; }).join('');
    const sprite = (n, x, y, s, b) => `<g transform="translate(${x} ${y}) scale(${s})">${bug(n, b).replace('<svg', '<svg width="120" height="116"')}</g>`;
    return `<svg class="scene" viewBox="0 0 1200 460" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#ffd43b"/><stop offset="1" stop-color="#ffb84d"/></linearGradient></defs><path fill="url(#sky)" d="M0 0h1200v460H0z"/><circle cx="930" cy="150" r="118" fill="#fff3b8"/><path d="M0 330q150-110 330-60t330-40 300 30 240-50v250H0z" fill="#f59a3d"/><path d="M0 380q200-90 420-30t420-20 360-10v140H0z" fill="#e0703a"/>${hump(560, 150, 150)}${hump(800, 130, 110)}<path d="M430 440V300q0-60 10-90" fill="none" stroke="#2f6ea3" stroke-width="0"/><g><path d="M1010 440V250q0-60 34-92" fill="none" stroke="#2f6ea3" stroke-width="66" stroke-linecap="round"/><path d="M1034 440V262" stroke="#1d4c76" stroke-width="20"/><path d="M989 440V256q0-40 14-64" fill="none" stroke="#6aa6d6" stroke-width="9" stroke-linecap="round"/><path d="M-11 0L0-14 11 0 0 14z" fill="#ffd43b" transform="translate(1010 330)"/><path d="M-11 0L0-14 11 0 0 14z" fill="#ffd43b" transform="translate(1010 272)"/><path d="M960 130c0-48 40-78 104-78 58 0 96 28 96 66s-42 72-104 72-96-18-96-60z" fill="#2f6ea3"/><path d="M964 148c12 28 44 42 92 42 60 0 98-30 104-66-34 26-150 48-196 24z" fill="#1d4c76"/><ellipse cx="1040" cy="72" rx="46" ry="10" fill="#6aa6d6" transform="rotate(-6 1040 72)"/><circle cx="1034" cy="108" r="25" fill="#fff"/><circle cx="1104" cy="104" r="25" fill="#fff"/><circle cx="1026" cy="112" r="12" fill="#132233"/><circle cx="1096" cy="108" r="12" fill="#132233"/><circle cx="1022" cy="107" r="4" fill="#fff"/><circle cx="1092" cy="103" r="4" fill="#fff"/><path d="M1006 152q36 20 82 2" fill="none" stroke="#132233" stroke-width="7" stroke-linecap="round"/><path d="M1010 156l-34 20M976 176l-20-4M976 176l-10 18" stroke="#ff6b4a" stroke-width="8" stroke-linecap="round" fill="none"/></g>${sprite('打錯字蟲', 690, 236, .8)}${sprite('迴圈魔王', 900, 270, .95, 1)}<path d="M0 420q170-60 380-22t420-8 400 6v64H0z" fill="#1d4c76"/>${sprite('縮排蟲', 470, 316, .9)}${sprite('當機蟲', 1080, 330, .75)}</svg>`;
  };
  const star = on => `<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path d="M12 1.800l3.100 6.500 7.100.9-5.200 5 1.300 7.100L12 17.800l-6.300 3.500L7 14.200l-5.200-5 7.100-.9z" fill="${on ? 'var(--gold)' : 'none'}" stroke="${on ? '#b07800' : 'currentColor'}" stroke-width="1.600" stroke-linejoin="round" ${on ? '' : 'opacity=".45"'}/></svg>`;
  const stars = n => `<span class="stars" role="img" aria-label="${courseLang === 'en' ? `${n} of 3 stars` : `${n} 顆星，共 3 顆`}">${[1, 2, 3].map(i => star(i <= n)).join('')}</span>`;
  return { bug, head, scene, star, stars };
})();
