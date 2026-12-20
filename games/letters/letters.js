// حروف: لوحة للمقدّم. 5×5 خلايا، كل خلية حرف، والأسئلة من عند المقدّم نفسه.
// الفريق الأول يوصل من فوق لتحت، والثاني من اليمين لليسار.
// الحالة كلها في S وتنحفظ في الجهاز، فلو انقفلت الصفحة تكمل من مكانها.

// ===== إعدادات تقدر تغيّرها =====
const TRIES = 2;                    // محاولات كل فريق في الحرف
const TIMES = [5, 10, 15, 30, 60];  // اختيارات وقت الجواب بالثواني
const SIZE = 5;
const LETTERS = ["أ", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "هـ", "و", "ي"];
const COLORS = [
  ["برتقالي", "#FF7A4D"], ["فيروزي", "#35C9B5"], ["أحمر", "#F2545B"], ["أزرق", "#5AA5FA"],
  ["أخضر", "#5CCB5F"], ["بنفسجي", "#AC8FFF"], ["وردي", "#FF8CC0"], ["أصفر", "#FFCE3D"],
];

const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (tag === "button") e.type = "button";
  return e;
}
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem("dg:letters:" + key)) ?? fallback; } catch (e) { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem("dg:letters:" + key, JSON.stringify(value)); } catch (e) {}
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

let S = null;
const keep = () => ({ names: S.names, colors: S.colors, best: S.best, time: S.time });
const paint = () => S.colors.forEach((c, t) => document.body.style.setProperty("--t" + t, COLORS[c][1]));
const save = () => store("game", S);
const DEFAULT_NAMES = ["الفريق الأول", "الفريق الثاني"];
const newSetup = (old) => ({ step: "setup", names: [...DEFAULT_NAMES], colors: [0, 1], best: 1, time: 10, ...old, wins: [0, 0], cells: [], turn: 0, q: null, undo: null, path: [] });

function show(step) {
  S.step = step;
  save();
  paint();
  ["setup", "board", "question", "end"].forEach((id) => ($(id).hidden = id !== step));
  ({ setup: drawSetup, board: drawBoard, question: drawQuestion, end: drawEnd })[step]();
  window.scrollTo(0, 0);
}


// ===== 1) التجهيز =====
function drawSetup() {
  [0, 1].forEach((t) => ($("team-" + t).value = S.names[t]));
  document.querySelectorAll("#best .chip").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.best === S.best));
  $("time").innerHTML = "";
  TIMES.forEach((sec) => {
    const b = el("button", "chip", `${sec} ${sec <= 10 ? "ثواني" : "ثانية"}`);
    b.setAttribute("aria-pressed", sec === S.time);
    b.addEventListener("click", () => { S.time = sec; save(); drawSetup(); });
    $("time").appendChild(b);
  });
  // لون الفريق الثاني مقفل، عشان ما يتشابهون
  [0, 1].forEach((t) => {
    $("colors-" + t).innerHTML = "";
    COLORS.forEach(([name, hexCode], c) => {
      const b = el("button", "swatch");
      b.style.background = hexCode;
      b.setAttribute("aria-label", name);
      b.title = name;
      b.setAttribute("aria-pressed", S.colors[t] === c);
      b.disabled = S.colors[1 - t] === c;
      b.addEventListener("click", () => { S.colors[t] = c; save(); paint(); drawSetup(); });
      $("colors-" + t).appendChild(b);
    });
  });
}
[0, 1].forEach((t) => $("team-" + t).addEventListener("input", (e) => { S.names[t] = e.target.value; save(); }));
document.querySelectorAll("#best .chip").forEach((b) => b.addEventListener("click", () => { S.best = +b.dataset.best; save(); drawSetup(); }));
$("start").addEventListener("click", () => {
  S.names = S.names.map((n, t) => n.trim() || DEFAULT_NAMES[t]);
  S.wins = [0, 0];
  S.turn = Math.floor(Math.random() * 2);
  newRound();
});

function newRound() {
  S.cells = shuffle([...LETTERS]).slice(0, SIZE * SIZE).map((letter) => ({ letter, team: null }));
  S.q = null;
  S.undo = null;
  S.path = [];
  show("board");
}


// ===== 2) اللوحة =====
const R = 50, W = Math.sqrt(3) * R;
const center = (r, c) => [W * (c + (r & 1 ? 1 : 0.5)), R * (1 + 1.5 * r)];
const hex = (x, y, rad) => [...Array(6)].map((_, i) => {
  const a = Math.PI / 180 * (60 * i - 90);
  return `${(x + rad * Math.cos(a)).toFixed(1)},${(y + rad * Math.sin(a)).toFixed(1)}`;
}).join(" ");
function svg(tag, attrs) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

// جيران الخلية في شبكة سداسية، الصفوف الفردية مزاحة نص خلية
function around(i) {
  const r = Math.floor(i / SIZE), c = i % SIZE, d = r & 1;
  return [[r, c - 1], [r, c + 1], [r - 1, c - 1 + d], [r - 1, c + d], [r + 1, c - 1 + d], [r + 1, c + d]]
    .filter(([a, b]) => a >= 0 && b >= 0 && a < SIZE && b < SIZE).map(([a, b]) => a * SIZE + b);
}
// أقصر طريق يوصل طرفين الفريق، أو قائمة فاضية
function findPath(team) {
  const mine = (i) => S.cells[i].team === team;
  const all = S.cells.map((_, i) => i);
  const from = new Map(all.filter((i) => mine(i) && (team ? i % SIZE === 0 : i < SIZE)).map((i) => [i, null]));
  for (const i of from.keys()) { // الخلايا الجديدة تنضاف للخريطة وندور عليها بعد
    if (team ? i % SIZE === SIZE - 1 : i >= SIZE * (SIZE - 1)) {
      const path = [];
      for (let p = i; p !== null; p = from.get(p)) path.push(p);
      return path;
    }
    around(i).forEach((n) => { if (mine(n) && !from.has(n)) from.set(n, i); });
  }
  return [];
}

function drawGrid(box, playable) {
  box.innerHTML = "";
  const root = svg("svg", { viewBox: `${-R * 0.75} ${-R * 0.55} ${W * 5.5 + R * 1.5} ${R * 8 + R * 1.1}`, role: "group", "aria-label": "لوحة الحروف" });
  // الإطار: لون كل فريق على الطرفين اللي لازم يوصلهم
  for (let r = -1; r <= SIZE; r++) for (let c = -1; c <= SIZE; c++) {
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) continue;
    const [x, y] = center(r, c);
    root.appendChild(svg("polygon", { points: hex(x, y, R - 1), class: `edge t${r < 0 || r === SIZE ? 0 : 1}` }));
  }
  S.cells.forEach((cell, i) => {
    const [x, y] = center(Math.floor(i / SIZE), i % SIZE);
    const open = playable && cell.team === null;
    const g = svg("g", { class: `hex${cell.team === null ? "" : " t" + cell.team}${S.path.includes(i) ? " win" : ""}${open ? " open" : ""}` });
    g.append(svg("polygon", { points: hex(x, y, R - 3) }));
    const text = svg("text", { x, y: y + 4, "text-anchor": "middle", "dominant-baseline": "central" });
    text.textContent = cell.letter;
    g.append(text);
    if (open) {
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", "حرف " + cell.letter);
      g.addEventListener("click", () => openCell(i));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCell(i); } });
    }
    root.appendChild(g);
  });
  box.appendChild(root);
}

function drawBoard() {
  $("turn-title").textContent = `${S.names[S.turn]}: اختاروا حرف`;
  $("turn-title").className = `t${S.turn}`;
  $("undo").hidden = !S.undo;
  drawLegend($("legend"));
  drawGrid($("grid"), true);
}
function drawLegend(box) {
  box.innerHTML = "";
  S.names.forEach((name, t) => {
    const card = el("div", `side t${t}`);
    card.append(el("b", "", name), el("span", "", t ? "يمين ↔ يسار" : "فوق ↕ تحت"));
    if (S.best > 1) card.append(el("span", "rounds", `الجولات: ${S.wins[t]}`));
    box.appendChild(card);
  });
}
$("undo").addEventListener("click", () => {
  S.cells[S.undo.cell].team = null;
  S.turn = S.undo.turn;
  S.undo = null;
  save();
  drawBoard();
});
$("finish").addEventListener("click", () => { $("confirm").returnValue = ""; $("confirm").showModal(); });
$("confirm").addEventListener("close", () => { if ($("confirm").returnValue === "yes") { S = newSetup(keep()); show("setup"); } });


// ===== 3) صفحة الحرف: المقدّم يسأل ويحدد مين يجاوب ويشغل الوقت =====
let timer = 0;

// team: الفريق اللي يجاوب الحين. tries: المحاولات الباقية لكل فريق
function openCell(i) {
  S.q = { cell: i, team: null, tries: [TRIES, TRIES], left: S.time, running: false };
  show("question");
}
function stopClock() {
  clearInterval(timer);
  S.q.running = false;
  S.q.left = S.time;
}
function choose(t) {
  if (S.step !== "question" || !S.q.tries[t] || S.q.team === t) return;
  S.q.team = t;
  stopClock();
  drawQuestion();
}
function wrong() {
  S.q.tries[S.q.team]--;
  S.q.team = null;
  stopClock();
  drawQuestion();
}
function toggleClock() {
  const q = S.q;
  if (!q.running && q.left <= 0) q.left = S.time;
  q.running = !q.running;
  drawQuestion();
}
function tick() {
  if (--S.q.left <= 0) { S.q.running = false; beep(); return drawQuestion(); }
  save();
  drawClock();
}

function drawQuestion() {
  const q = S.q, out = !q.tries[0] && !q.tries[1];
  $("q-letter").textContent = S.cells[q.cell].letter;
  $("teams").innerHTML = "";
  S.names.forEach((name, t) => {
    const b = el("button", `pick-team t${t}`);
    const dots = el("span", "dots");
    for (let n = 0; n < TRIES; n++) dots.appendChild(el("i", n < q.tries[t] ? "" : "used"));
    b.append(el("b", "", name), dots, el("span", "", q.tries[t] ? `باقي له ${q.tries[t] === 1 ? "محاولة" : "محاولتين"}` : "خلصت محاولاته"));
    b.setAttribute("aria-pressed", q.team === t);
    b.disabled = !q.tries[t];
    b.addEventListener("click", () => choose(t));
    $("teams").appendChild(b);
  });

  $("clock-btn").hidden = out;
  $("clock-btn").textContent = q.running ? "وقف الوقت" : q.left <= 0 ? "شغّل الوقت من جديد" : q.left < S.time ? "كمّل الوقت" : "شغّل الوقت";
  $("q-judge").hidden = q.team === null;
  $("q-retry").hidden = !out;
  save();
  drawClock();
  clearInterval(timer);
  if (q.running) timer = setInterval(tick, 1000);
}
function drawClock() {
  const q = S.q;
  $("clock").textContent = q.left;
  $("clock").classList.toggle("low", q.left <= 3 && (q.running || q.left <= 0));
  const text = !q.tries[0] && !q.tries[1] ? "خلصت محاولات الفريقين"
    : q.left <= 0 ? "خلص الوقت" + (q.team === null ? "" : `، ${S.names[q.team]} جاوب صح؟`)
    : q.team === null ? "اقرا السؤال، وبعدها اختر الفريق اللي يجاوب" : `${S.names[q.team]} يجاوب`;
  if ($("q-turn").textContent !== text) $("q-turn").textContent = text;
  $("q-turn").className = "q-turn" + (q.team === null ? "" : ` t${q.team}`);
}
$("clock-btn").addEventListener("click", toggleClock);
$("q-right").addEventListener("click", () => settle(S.q.team));
$("q-wrong").addEventListener("click", wrong);
$("q-retry").addEventListener("click", () => openCell(S.q.cell));
$("q-back").addEventListener("click", () => settle(null));
document.addEventListener("keydown", (e) => { if (!e.repeat && /^(Digit|Numpad)[12]$/.test(e.code)) choose(+e.code.slice(-1) - 1); });

let audio = null;
function beep() {
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime;
    o.type = "square";
    o.frequency.value = 220;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    o.connect(g).connect(audio.destination);
    o.start(now);
    o.stop(now + 0.6);
  } catch (e) {}
}

function settle(team) {
  clearInterval(timer);
  const { cell, tries } = S.q;
  S.q = null;
  // رجع بدون جواب صح: إذا أحد حاول ينتقل الاختيار للفريق الثاني
  if (team === null) { if (tries[0] + tries[1] < TRIES * 2) S.turn = 1 - S.turn; S.undo = null; return show("board"); }
  S.undo = { cell, turn: S.turn };
  S.cells[cell].team = team;
  S.turn = team; // اللي جاوب يختار الحرف الجاي
  S.path = findPath(team);
  if (!S.path.length) return show("board");
  S.wins[team]++;
  S.undo = null;
  show("end");
}


// ===== 4) نهاية الجولة أو اللعبة =====
const need = () => Math.ceil(S.best / 2);
function drawEnd() {
  const done = Math.max(...S.wins) >= need();
  $("end-title").textContent = done ? `الفايز: ${S.names[S.turn]} 👑` : `${S.names[S.turn]} أخذ الجولة`;
  $("end-title").className = `t${S.turn}`;
  drawLegend($("end-legend"));
  drawGrid($("end-grid"), false);
  $("next").textContent = done ? "لعبة جديدة بنفس الفرق" : "الجولة الجاية";
}
$("next").addEventListener("click", () => {
  if (Math.max(...S.wins) < need()) return newRound();
  S = newSetup(keep());
  show("setup");
});


// نكمل اللعبة المحفوظة إذا كانت سليمة، والوقت يرجع واقف
S = load("game", null);
if (!S || !S.cells || !S.names || !S.colors || (S.q && !S.q.tries)) S = newSetup();
if (S.q) S.q.running = false;
show(S.step);
