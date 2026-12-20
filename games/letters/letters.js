// حروف: فريقين على شاشة وحدة، ولوحة 5×5 من الخلايا. كل خلية حرف، والجواب يبدأ فيه.
// الفريق الأول يوصل من فوق لتحت، والثاني من اليمين لليسار.
// الحالة كلها في S وتنحفظ في الجهاز، فلو انقفلت الصفحة تكمل من مكانها.

// ===== إعدادات تقدر تغيّرها =====
const OPEN_SECONDS = 30;   // وقت السؤال قبل ما أحد يضغط الجرس
const BUZZ_SECONDS = 10;   // وقت الفريق بعد ما يضغط
const SIZE = 5;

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
const save = () => store("game", S);
const DEFAULT_NAMES = ["الفريق الأول", "الفريق الثاني"];
const newSetup = (names, best) => ({ step: "setup", names: names || [...DEFAULT_NAMES], best: best || 1, wins: [0, 0], cells: [], turn: 0, q: null, undo: null, path: [] });

function show(step) {
  S.step = step;
  save();
  ["setup", "board", "question", "end"].forEach((id) => ($(id).hidden = id !== step));
  ({ setup: drawSetup, board: drawBoard, question: drawQuestion, end: drawEnd })[step]();
  window.scrollTo(0, 0);
}


// ===== 1) التجهيز =====
function drawSetup() {
  [0, 1].forEach((t) => ($("team-" + t).value = S.names[t]));
  document.querySelectorAll("#best .chip").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.best === S.best));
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
  S.cells = shuffle(Object.keys(LETTERS)).slice(0, SIZE * SIZE).map((letter) => ({ letter, team: null }));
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
$("confirm").addEventListener("close", () => { if ($("confirm").returnValue === "yes") { S = newSetup(S.names, S.best); show("setup"); } });


// ===== 3) السؤال =====
let timer = 0;

// سؤال ما طلع لكم قبل. إذا خلصت أسئلة الحرف نبدأ فيها من جديد
function pickQuestion(letter) {
  const seen = new Set(load("seen", []));
  const all = LETTERS[letter];
  let pool = all.filter(([q]) => !seen.has(q));
  if (!pool.length) {
    const last = S.q && S.q.text;
    all.forEach(([q]) => seen.delete(q));
    pool = all.filter(([q]) => q !== last);
  }
  const [text, answer] = pool[Math.floor(Math.random() * pool.length)];
  seen.add(text);
  store("seen", [...seen]);
  return { text, answer };
}
// phase: open (الكل) ثم buzz (فريق ضغط) ثم last (الفريق الثاني) ثم over
function openCell(i) {
  S.q = { cell: i, ...pickQuestion(S.cells[i].letter), phase: "open", team: null, left: OPEN_SECONDS, paused: false, shown: false };
  show("question");
}

function setPhase(phase, team) {
  Object.assign(S.q, { phase, team, left: phase === "over" ? 0 : BUZZ_SECONDS, paused: false });
  drawQuestion();
}
function buzz(team) {
  if (S.step !== "question" || S.q.phase !== "open" || S.q.shown) return;
  beep(team ? 520 : 700);
  setPhase("buzz", team);
}
function miss() {
  if (S.q.phase === "buzz") setPhase("last", 1 - S.q.team);
  else setPhase("over", null);
}

function drawQuestion() {
  const q = S.q;
  $("q-letter").textContent = S.cells[q.cell].letter;
  $("q-text").textContent = q.text;
  $("q-answer").hidden = !q.shown;
  $("q-answer").textContent = q.shown ? q.answer : "";
  $("buzzers").innerHTML = "";
  $("q-actions").innerHTML = "";
  const act = (text, cls, fn) => {
    const b = el("button", "btn " + cls, text);
    b.addEventListener("click", fn);
    $("q-actions").appendChild(b);
  };
  if (q.shown) {
    S.names.forEach((name, t) => act(`${name} جاوب صح`, `t${t}`, () => settle(t)));
    act("محد جاوب، سؤال ثاني", "", () => openCell(q.cell));
    act("محد جاوب، ارجع للوحة", "", () => settle(null));
  } else {
    if (q.phase === "open") S.names.forEach((name, t) => {
      const b = el("button", `buzzer t${t}`);
      b.append(el("b", "", name), el("span", "", `اضغط الجرس (${t + 1})`));
      b.addEventListener("click", () => buzz(t));
      $("buzzers").appendChild(b);
    });
    else if (q.phase === "buzz") act(`غلط، الدور لـ ${S.names[1 - q.team]}`, "", miss);
    act("وريني الجواب", "primary", () => { q.shown = true; drawQuestion(); });
  }
  save();
  drawClock();
  clearInterval(timer);
  if (!q.shown && q.phase !== "over") timer = setInterval(() => {
    if (q.paused) return;
    if (--q.left <= 0) { beep(220); return q.phase === "open" ? setPhase("over", null) : miss(); }
    save();
    drawClock();
  }, 1000);
}
function drawClock() {
  const q = S.q;
  $("clock").hidden = q.shown;
  $("clock").textContent = q.left;
  $("clock").classList.toggle("low", q.left <= 5 && !q.paused);
  $("clock").classList.toggle("paused", q.paused);
  const text = q.shown ? "مين جاوب صح؟" : q.phase === "over" ? "خلص الوقت"
    : q.paused ? "الوقت واقف، اضغط عليه يكمل"
    : q.phase === "open" ? "اللي يعرف يضغط جرس فريقه" : `${S.names[q.team]} يجاوب`;
  if ($("q-turn").textContent !== text) $("q-turn").textContent = text;
  $("q-turn").className = "q-turn" + (q.team === null || q.shown ? "" : ` t${q.team}`);
}
$("clock").addEventListener("click", () => {
  if (S.q.phase === "over") return;
  S.q.paused = !S.q.paused;
  save();
  drawClock();
});
document.addEventListener("keydown", (e) => { if (!e.repeat && (e.code === "Digit1" || e.code === "Digit2" || e.code === "Numpad1" || e.code === "Numpad2")) buzz(+e.code.slice(-1) - 1); });

let audio = null;
function beep(freq) {
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime;
    o.type = "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    o.connect(g).connect(audio.destination);
    o.start(now);
    o.stop(now + 0.35);
  } catch (e) {}
}

function settle(team) {
  clearInterval(timer);
  const cell = S.q.cell;
  S.q = null;
  if (team === null) { S.turn = 1 - S.turn; S.undo = null; return show("board"); }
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
  S = newSetup(S.names, S.best);
  show("setup");
});


// نكمل اللعبة المحفوظة إذا كانت سليمة، والوقت يرجع واقف
S = load("game", null);
if (!S || !S.cells || !S.names || S.cells.some((c) => !LETTERS[c.letter])) S = newSetup();
if (S.q) S.q.paused = S.q.phase !== "over";
show(S.step);
