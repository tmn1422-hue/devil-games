// لوحة الفئات: فريقين على شاشة وحدة، 6 فئات، و36 سؤال بقيم 200 و400 و600.
// حالة اللعبة كلها في S وتنحفظ في الجهاز، فلو انقفلت الصفحة تكمل من مكانها.

// ===== إعدادات تقدر تغيّرها =====
const FIRST_SECONDS = 60;    // وقت الفريق صاحب الدور
const SECOND_SECONDS = 30;   // وقت الفريق الثاني بعده
const CALL_SECONDS = 30;     // مدة الاتصال بصديق
const VALUES = [200, 200, 400, 400, 600, 600];

const AIDS = {
  call: { name: "اتصال بصديق", when: "بعد السؤال", info: `دقوا على أحد برا اللعبة، معكم ${CALL_SECONDS} ثانية ووقت السؤال واقف.` },
  two:  { name: "جوابين", when: "بعد السؤال", info: "تقدرون تقولون جوابين، ويكفي واحد صح." },
  pit:  { name: "الحفرة", when: "قبل السؤال", info: "إذا جاوبتوا صح تاخذون النقاط وتنقص من الفريق الثاني." },
  rest: { name: "استريح", when: "بعد السؤال", info: "اختاروا لاعب من الفريق الثاني ما يشارك في هذا السؤال." },
  trap: { name: "الفخ", when: "بعد السؤال", info: "السؤال يروح للفريق الثاني، وإذا غلط تنقص نقاطه." },
};

const $ = (id) => document.getElementById(id);
const catOf = (id) => ALL_CATS.find((c) => c.id === id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (tag === "button") e.type = "button";
  return e;
}
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem("dg:board:" + key)) ?? fallback; } catch (e) { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem("dg:board:" + key, JSON.stringify(value)); } catch (e) {}
}

let S = null;
const save = () => store("game", S);

function newSetup(teams) {
  return {
    step: "setup", picks: [], turn: 0, pit: false, done: {}, cells: [], q: null, undo: null,
    teams: teams || [
      { name: "الفريق الأول", score: 0, aids: ["call", "two", "pit"], used: [] },
      { name: "الفريق الثاني", score: 0, aids: ["call", "two", "pit"], used: [] },
    ],
  };
}

function show(step) {
  S.step = step;
  save();
  ["setup", "board", "question", "end"].forEach((id) => ($(id).hidden = id !== step));
  ({ setup: drawSetup, board: drawBoard, question: drawQuestion, end: drawEnd })[step]();
  window.scrollTo(0, 0);
}


// ===== 1) التجهيز =====
function drawSetup() {
  $("team-cards").innerHTML = "";
  S.teams.forEach((team, t) => {
    const card = el("section", `team-card t${t}`);
    const label = el("label", "", t ? "اسم الفريق الثاني" : "اسم الفريق الأول");
    const input = el("input");
    input.id = "team-" + t;
    input.maxLength = 18;
    input.value = team.name;
    label.htmlFor = input.id;
    input.addEventListener("input", () => { team.name = input.value; save(); drawPickTitle(); });

    const aids = el("div", "aid-picks");
    aids.setAttribute("role", "group");
    aids.setAttribute("aria-label", "وسائل المساعدة");
    const count = el("p", "aid-count");
    const info = el("p", "aid-info", "اضغط على وسيلة عشان تعرف وش تسوي.");
    const paint = () => {
      count.textContent = `وسائل المساعدة: ${team.aids.length} من 3`;
      [...aids.children].forEach((b) => b.setAttribute("aria-pressed", team.aids.includes(b.dataset.aid)));
    };
    Object.entries(AIDS).forEach(([id, aid]) => {
      const b = el("button", "chip", aid.name);
      b.dataset.aid = id;
      b.addEventListener("click", () => {
        info.textContent = `${aid.name} (${aid.when}): ${aid.info}`;
        if (team.aids.includes(id)) team.aids = team.aids.filter((x) => x !== id);
        else if (team.aids.length < 3) team.aids.push(id);
        else info.textContent += " عندكم 3، شيلوا وحدة أول.";
        save();
        paint();
        drawPickTitle();
      });
      aids.appendChild(b);
    });
    paint();
    card.append(label, input, count, aids, info);
    $("team-cards").appendChild(card);
  });

  $("groups").innerHTML = "";
  [...new Set(ALL_CATS.map((c) => c.group))].forEach((group) => {
    const grid = el("div", "cat-grid");
    ALL_CATS.filter((c) => c.group === group).forEach((c) => {
      const b = el("button", "cat");
      b.dataset.cat = c.id;
      const icon = el("span", "emoji", c.emoji);
      icon.setAttribute("aria-hidden", "true");
      b.append(icon, el("span", "", c.name));
      b.addEventListener("click", () => togglePick(c.id));
      grid.appendChild(b);
    });
    $("groups").append(el("h3", "", group), grid);
  });
  drawPicks();
}

// الاختيار بالدور: فريق ثم الثاني. كل اختيار نحفظ معه رقم الفريق
const nextPicker = () => {
  const first = S.picks.filter((p) => p.team === 0).length;
  return first <= S.picks.length - first ? 0 : 1;
};
function togglePick(id) {
  if (S.picks.some((p) => p.id === id)) S.picks = S.picks.filter((p) => p.id !== id);
  else if (S.picks.length < 6) S.picks.push({ id, team: nextPicker() });
  save();
  drawPicks();
}
function drawPicks() {
  document.querySelectorAll(".cat").forEach((b) => {
    const pick = S.picks.find((p) => p.id === b.dataset.cat);
    b.className = "cat" + (pick ? ` picked t${pick.team}` : "");
    b.setAttribute("aria-pressed", !!pick);
    b.disabled = !pick && S.picks.length === 6;
  });
  $("random").hidden = S.picks.length === 6;
  drawPickTitle();
}
function teamName(t) { return S.teams[t].name.trim() || (t ? "الفريق الثاني" : "الفريق الأول"); }
function drawPickTitle() {
  const full = S.picks.length === 6;
  $("pick-title").textContent = full ? "اكتملت الفئات" : `اختيار: ${teamName(nextPicker())}`;
  $("pick-title").className = full ? "" : `t${nextPicker()}`;
  const short = S.teams.findIndex((t) => t.aids.length !== 3);
  $("setup-msg").textContent = !full ? `اخترتوا ${S.picks.length} من 6 فئات`
    : short >= 0 ? `${teamName(short)}: اختاروا 3 وسائل مساعدة` : "كل شي جاهز";
  $("start").disabled = !full || short >= 0;
}
$("random").addEventListener("click", () => {
  const rest = shuffle(ALL_CATS.filter((c) => !S.picks.some((p) => p.id === c.id)));
  while (S.picks.length < 6) S.picks.push({ id: rest.pop().id, team: nextPicker() });
  save();
  drawPicks();
});

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// سؤال من الفئة والمستوى: اللي ما طلع لكم قبل أول، وبدون تكرار صورة داخل نفس اللعبة
// media: نبي سؤال فيه صورة أو مقطع (true) أو نص (false). إذا خلص الجديد من النوع المطلوب ناخذ من الثاني
const fileOf = (it) => it.src || it.video || it.audio || it.key;
function draw(cat, level, taken, media) {
  const pool = cat.items.filter((it) => it.level === level && !taken.has(fileOf(it)));
  const seen = new Set(load("seen", []));
  const fresh = pool.filter((it) => !seen.has(it.key));
  const from = fresh.length ? fresh : pool;
  const same = from.filter((it) => !!it.media === !!media);
  const item = shuffle(same.length ? same : from)[0];
  taken.add(fileOf(item));
  return item.key;
}
function markSeen(cat, item) {
  const seen = new Set(load("seen", []));
  seen.add(item.key);
  // إذا خلصت أسئلة هذا المستوى كلها نبدأ من جديد
  const same = cat.items.filter((it) => it.level === item.level);
  if (same.every((it) => seen.has(it.key))) same.forEach((it) => it.key !== item.key && seen.delete(it.key));
  store("seen", [...seen]);
}
const itemOf = (c, n) => catOf(S.picks[c].id).items.find((it) => it.key === S.cells[c][n]);
const usedFiles = () => new Set(S.cells.flatMap((row, c) => row.map((k, n) => fileOf(itemOf(c, n)))));

$("start").addEventListener("click", () => {
  S.teams.forEach((t, i) => { t.name = teamName(i); t.score = 0; t.used = []; });
  const taken = new Set();
  // من كل قيمة سؤالين: واحد نص والثاني صورة أو مقطع، وترتيبهم عشوائي
  S.cells = S.picks.map((p) => [200, 400, 600].flatMap((v) =>
    shuffle([true, false]).map((media) => draw(catOf(p.id), v, taken, media))));
  S.done = {};
  S.turn = 0;
  S.pit = false;
  S.undo = null;
  show("board");
});


// ===== 2) اللوحة =====
function scoreCards(box, withAids) {
  box.innerHTML = "";
  S.teams.forEach((team, t) => {
    const card = el("section", `score t${t}${withAids && S.turn === t ? " on" : ""}`);
    card.append(el("h2", "", team.name), el("b", "", team.score));
    if (withAids) {
      const list = el("div", "aid-row");
      team.aids.forEach((id) => {
        const used = team.used.includes(id);
        // الحفرة هي الوحيدة اللي تستخدم من اللوحة، قبل السؤال
        if (id === "pit" && S.turn === t && !used) {
          const b = el("button", "chip", S.pit ? "الحفرة جاهزة ✓" : "استخدم الحفرة");
          b.setAttribute("aria-pressed", S.pit);
          b.addEventListener("click", () => { S.pit = !S.pit; save(); drawBoard(); });
          list.appendChild(b);
        } else list.appendChild(el("span", "aid" + (used ? " used" : ""), AIDS[id].name));
      });
      card.appendChild(list);
    }
    box.appendChild(card);
  });
}

function drawBoard() {
  $("turn-title").textContent = `الدور على ${S.teams[S.turn].name}`;
  $("turn-title").className = `t${S.turn}`;
  $("undo").hidden = !S.undo;
  $("panels").innerHTML = "";
  S.picks.forEach((p, c) => {
    const cat = catOf(p.id);
    const panel = el("section", `panel t${p.team}`);
    const head = el("h2");
    const icon = el("span", "emoji", cat.emoji);
    icon.setAttribute("aria-hidden", "true");
    head.append(icon, " " + cat.name);
    const cells = el("div", "cells");
    VALUES.forEach((v, n) => {
      const b = el("button", "cell", v);
      const key = `${c}-${n}`;
      b.disabled = key in S.done;
      b.setAttribute("aria-label", `${cat.name}، ${v} نقطة`);
      b.addEventListener("click", () => openQuestion(c, n));
      cells.appendChild(b);
    });
    panel.append(head, cells);
    $("panels").appendChild(panel);
  });
  scoreCards($("board-scores"), true);
}

$("undo").addEventListener("click", () => {
  const u = S.undo;
  S.teams.forEach((t, i) => { t.score = u.scores[i]; t.used = u.used[i]; });
  delete S.done[u.cell];
  S.turn = u.turn;
  S.pit = false;
  S.undo = null;
  save();
  drawBoard();
});
$("finish").addEventListener("click", () => { $("confirm").returnValue = ""; $("confirm").showModal(); });
$("confirm").addEventListener("close", () => { if ($("confirm").returnValue === "yes") show("end"); });


// ===== 3) السؤال =====
let timer = 0;
const other = () => 1 - S.turn;
const currentItem = () => itemOf(S.q.c, S.q.n);

function openQuestion(c, n) {
  S.undo = { cell: `${c}-${n}`, turn: S.turn, scores: S.teams.map((t) => t.score), used: S.teams.map((t) => [...t.used]) };
  // phase: first (صاحب الدور) ثم second (الفريق الثاني) أو trap، ثم over
  S.q = { c, n, phase: "first", left: FIRST_SECONDS, call: 0, paused: false, open: false, pit: S.pit, notes: [] };
  if (S.pit) {
    S.teams[S.turn].used.push("pit");
    S.q.notes.push("pit");
    S.pit = false;
  }
  markSeen(catOf(S.picks[c].id), currentItem());
  Sound.play("start");
  show("question");
}

function drawQuestion() {
  const q = S.q, item = currentItem();
  $("q-cat").textContent = catOf(S.picks[q.c].id).name;
  $("q-value").textContent = VALUES[q.n];
  $("q-text").textContent = item.text;
  drawMedia(item, q);
  $("q-answer").hidden = !q.open;
  $("q-answer").textContent = q.open ? item.answer : "";

  $("q-notes").innerHTML = "";
  q.notes.forEach((id) => {
    const li = el("li");
    li.append(el("b", "", AIDS[id].name + ": "), AIDS[id].info);
    $("q-notes").appendChild(li);
  });

  // وسائل صاحب الدور، ما دام الوقت وقته
  $("q-aids").innerHTML = "";
  if (!q.open && q.phase === "first") {
    S.teams[S.turn].aids.filter((id) => id !== "pit" && !S.teams[S.turn].used.includes(id)).forEach((id) => {
      const b = el("button", "chip", AIDS[id].name);
      b.disabled = q.call > 0;
      b.addEventListener("click", () => useAid(id));
      $("q-aids").appendChild(b);
    });
  }

  $("q-actions").innerHTML = "";
  const act = (text, cls, fn) => {
    const b = el("button", "btn " + cls, text);
    b.addEventListener("click", fn);
    $("q-actions").appendChild(b);
  };
  if (!q.open) {
    if (q.call > 0) act("خلصت المكالمة", "", () => { q.call = 0; drawQuestion(); });
    else if (q.phase === "first") act(`غلط، الدور لـ ${S.teams[other()].name}`, "", () => { Sound.play("wrong"); setPhase("second"); });
    act("وريني الجواب", "primary", () => { q.open = true; save(); drawQuestion(); });
  } else if (q.notes.includes("trap")) {
    act(`${S.teams[other()].name} جاوب صح`, `t${other()}`, () => settle(other(), 1));
    act(`${S.teams[other()].name} غلط (ينقص ${VALUES[q.n]})`, "", () => settle(other(), -1));
  } else {
    S.teams.forEach((t, i) => act(`${t.name} جاوب صح`, `t${i}`, () => settle(i, 1)));
    act("محد جاوب", "", () => settle(null, 0));
  }
  save();
  drawClock();
  clearInterval(timer);
  if (!q.open) timer = setInterval(tick, 1000);
}

// ملف السؤال: صورة أو فيديو أو صوت أو إيموجي
function drawMedia(item, q) {
  $("q-emoji").hidden = !item.emoji;
  $("q-emoji").replaceChildren(...(item.emoji || "").split("\n").map((row) => el("span", "", row)));
  $("q-photo").hidden = !item.src && !item.video;
  $("q-img").hidden = !item.src;
  $("q-video").hidden = !item.video;
  $("q-sound").hidden = !item.audio;
  // يوتيوب بمشغله الرسمي. اسم المقطع يطلع فوقه، فالسؤال لازم ما يكون عن الاسم
  $("q-yt").hidden = !item.yt;
  const yt = item.yt ? `https://www.youtube-nocookie.com/embed/${item.yt}?autoplay=1&start=${item.start ?? 8}&rel=0&playsinline=1&hl=ar` : "";
  if (yt && $("q-yt").getAttribute("src") !== yt) $("q-yt").src = yt;
  if (item.src) {
    $("q-img").style.transform = item.zoom && !q.open ? `scale(${item.zoom})` : "";
    if ($("q-img").getAttribute("src") !== item.src) $("q-img").src = item.src;
  }
  if (item.video && $("q-video").getAttribute("src") !== item.video) {
    $("q-video").src = item.video;
    $("q-video").play().catch(() => {}); // إذا المتصفح منع التشغيل، الأزرار موجودة
  }
  if (item.audio && $("q-audio").getAttribute("src") !== item.audio) {
    $("q-audio").src = item.audio;
    $("q-audio").play().catch(() => {});
  }
  // اسم المصوّر يطلع مع الجواب بس، عشان ما يكشف شي
  $("q-credit").hidden = !q.open || !item.by;
  $("q-credit").innerHTML = "";
  if (q.open && item.by) {
    const a = el("a", "", `المصدر: ${item.by} · ${item.lic}`);
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener";
    $("q-credit").appendChild(a);
  }
}
function stopMedia() {
  ["q-video", "q-audio"].forEach((id) => { $(id).pause(); $(id).removeAttribute("src"); $(id).load(); });
  $("q-img").removeAttribute("src");
  $("q-yt").removeAttribute("src");
}
$("q-play").addEventListener("click", () => {
  const a = $("q-audio");
  if (a.paused) a.play().catch(() => {});
  else a.pause();
});
["play", "pause", "ended"].forEach((e) => $("q-audio").addEventListener(e, () => {
  $("q-play").textContent = $("q-audio").paused ? "شغّل الصوت" : "وقف الصوت";
}));

function setPhase(phase) {
  S.q.phase = phase;
  S.q.left = phase === "second" ? SECOND_SECONDS : phase === "trap" ? FIRST_SECONDS : 0;
  S.q.paused = false;
  drawQuestion();
}

function useAid(id) {
  S.teams[S.turn].used.push(id);
  S.q.notes.push(id);
  if (id === "trap") return setPhase("trap");
  if (id === "call") S.q.call = CALL_SECONDS;
  drawQuestion();
}

function tick() {
  const q = S.q;
  if (q.paused || q.phase === "over") return;
  if (q.call > 0) {
    if (--q.call === 0) { Sound.play("over"); return drawQuestion(); }
  } else if (--q.left <= 0) { Sound.play("over"); return setPhase(q.phase === "first" ? "second" : "over"); }
  if ($("q-audio").paused && $("q-yt").hidden) Sound.tick(q.call || q.left);     // ما ندق فوق سؤال صوتي
  save();
  drawClock();
}

function drawClock() {
  const q = S.q;
  const left = q.call || q.left;
  const who = S.teams[q.phase === "first" ? S.turn : other()].name;
  $("clock").hidden = q.open;
  $("clock").textContent = q.phase === "over" ? "0" : left;
  $("clock").classList.toggle("low", left <= 10 && !q.paused);
  $("clock").classList.toggle("paused", q.paused);
  const text = q.open ? "مين جاوب صح؟"
    : q.phase === "over" ? "خلص الوقت"
    : q.paused ? "الوقت واقف، اضغط عليه يكمل"
    : q.call ? `${who} يتصل بصديق` : `وقت ${who}`;
  if ($("q-turn").textContent !== text) $("q-turn").textContent = text;
  $("q-turn").className = "q-turn" + (q.open || q.phase === "over" ? "" : ` t${q.phase === "first" ? S.turn : other()}`);
}
$("clock").addEventListener("click", () => {
  if (S.q.phase === "over") return;
  S.q.paused = !S.q.paused;
  save();
  drawClock();
});

// لو الصورة أو المقطع ما حمّل نبدله بغيره
["q-img", "q-video", "q-audio"].forEach((id) => $(id).addEventListener("error", () => {
  const q = S.q;
  if (!q || q.open || S.step !== "question" || !$(id).getAttribute("src")) return;
  const cat = catOf(S.picks[q.c].id);
  q.swaps = (q.swaps || 0) + 1;
  if (q.swaps > 3) {
    $("q-text").textContent = "الملف ما حمّل. تأكد من النت، وبعدها ارجع للوحة.";
    q.paused = true;
    drawClock();
    return;
  }
  S.cells[q.c][q.n] = draw(cat, VALUES[q.n], usedFiles(), true);
  markSeen(cat, currentItem());
  drawQuestion();
}));

function settle(team, sign) {
  const q = S.q, value = VALUES[q.n];
  clearInterval(timer);
  const last = Object.keys(S.done).length === 35;
  Sound.play(last ? "win" : team === null ? "over" : sign > 0 ? "right" : "wrong");
  if (team !== null) {
    S.teams[team].score += sign * value;
    if (q.pit && team === S.turn) S.teams[other()].score -= value;
  }
  S.done[`${q.c}-${q.n}`] = team;
  S.turn = other();
  S.q = null;
  stopMedia();
  show(Object.keys(S.done).length === 36 ? "end" : "board");
}


// ===== 4) النهاية =====
function drawEnd() {
  const [a, b] = S.teams;
  $("end-title").textContent = a.score === b.score ? "تعادل!" : `الفايز: ${(a.score > b.score ? a : b).name} 👑`;
  scoreCards($("end-scores"), false);
}
$("again").addEventListener("click", () => {
  S = newSetup(S.teams.map((t) => ({ ...t, score: 0, used: [] })));
  show("setup");
});


// نكمل اللعبة المحفوظة إذا كانت سليمة، والوقت يرجع واقف
S = load("game", null);
if (!S || !S.picks || S.picks.some((p) => !catOf(p.id))
    || S.cells.some((row, c) => row.some((k) => !catOf(S.picks[c].id).items.some((it) => it.key === k)))) S = newSetup();
if (S.q) S.q.paused = true;
show(S.step);
