// لعبة الغرفة: نفس الصور أو الأسئلة للكل، واللي يجاوب أكثر خلال الوقت يفوز.
// المتصفح يصحح عشان الرد يكون فوري، والسيرفر يصحح من جديد وهو اللي يحسب النقاط.
// room.js ينادي RoomGame.update كل ما تغيّر شي في الغرفة.

const RoomGame = (() => {
  const $ = (id) => document.getElementById(id);
  const photos = new Map();
  PHOTO_CATS.forEach((c) => c.items.forEach((it) => photos.set(it.src.replace(/^images\/|\.jpg$/g, ""), it)));

  const questions = new Map();
  QUIZ_CATS.forEach((c) => c.items.forEach((q, n) => questions.set(c.id + "-" + n, q)));
  const MARKS = ["أ", "ب", "ج", "د"];
  const AFTER_RIGHT = 600, AFTER_WRONG = 3000;   // الغلط يكلفك وقت، عشان التخمين ما يفيد

  let quiz = false;        // الجولة أسئلة ولا صور
  let offset = null;       // فرق ساعة الجهاز عن ساعة السيرفر
  let current = null;      // وقت بداية الجولة الحالية (عشان نعرف الجولة الجديدة)
  let items = [];
  let idx = 0;
  let right = 0;
  let startsAt = 0, endsAt = 0;
  let timer = 0;
  let locked = true;
  let failed = 0;
  let played = null;       // الجولة اللي لعبناها هنا، عشان صوت الفوز يطلع مرة وحدة

  const now = () => Date.now() + (offset || 0);

  async function syncClock() {
    const before = Date.now();
    const { data } = await sb.rpc("server_now");
    const after = Date.now();
    if (data) offset = new Date(data).getTime() - (before + after) / 2;
  }

  function update(room, players) {
    const sorted = [...players].sort((a, b) =>
      b.score - a.score || String(a.last_right_at || "z").localeCompare(String(b.last_right_at || "z")));
    if (room.status === "playing") {
      if (current !== room.starts_at) begin(room, players);
      draw($("live"), sorted);
    } else {
      stop();
      finish(room, sorted);
    }
  }

  async function begin(room, players) {
    current = room.starts_at;
    const round = current;
    quiz = room.game === "quiz";
    items = room.items.map((id) => (quiz ? questions : photos).get(id));
    $("photo-ui").hidden = quiz;
    $("skip").hidden = quiz;
    $("quiz-ui").hidden = !quiz;
    const mine = players.find((p) => p.player_id === me.id);
    right = mine ? mine.score : 0;
    idx = Number(sessionStorage.getItem("dg:room:" + round) || 0);    // لو حدّث الصفحة يكمل من مكانه
    failed = 0;
    locked = true;
    $("my-score").textContent = right;
    $("pic-no").textContent = "";
    $("game-msg").textContent = "";
    $("playing").hidden = true;
    $("ready").hidden = false;
    $("ready").textContent = "استعد";
    startsAt = new Date(room.starts_at).getTime();
    endsAt = new Date(room.ends_at).getTime();
    preload();
    if (offset === null) await syncClock();
    if (current !== round) return;
    clearInterval(timer);
    timer = setInterval(tick, 200);
    tick();
  }

  function tick() {
    const t = now();
    if (t < startsAt) {
      $("ready").textContent = Math.ceil((startsAt - t) / 1000);
      Sound.tick((startsAt - t) / 1000, 3);
      $("secs").textContent = "";
      return;
    }
    const left = Math.max(0, (endsAt - t) / 1000);
    $("secs").textContent = Math.ceil(left);
    $("secs").classList.toggle("low", left <= 10);
    if (left > 0) Sound.tick(left);
    if (left > 0 && $("playing").hidden) {
      if (startsAt > t - 1500) Sound.play("start");
      played = current;
      $("ready").hidden = true;
      $("playing").hidden = false;
      show();
    }
    if (left <= 0) {
      stop();
      $("playing").hidden = true;
      $("ready").hidden = false;
      $("ready").textContent = "خلص الوقت!";
      Sound.play("over");
      end();
    }
  }

  // نطلب من السيرفر ينهي الجولة، ونعيد لين تنتهي
  async function end() {
    const round = current;
    for (let n = 0; n < 10 && current === round && room && room.status === "playing"; n++) {
      await new Promise((r) => setTimeout(r, 1300));
      await sb.rpc("finish_room", { p_code: code });
      await refresh();
    }
  }

  function stop() {
    clearInterval(timer);
    locked = true;
  }

  function preload() {
    if (quiz) return;
    items.slice(idx, idx + 4).forEach((it) => { if (it) new Image().src = "../games/photos/" + it.src; });
  }

  function show() {
    sessionStorage.setItem("dg:room:" + current, idx);
    if (idx >= items.length) {
      locked = true;
      $("game-msg").textContent = `خلصت كل ${quiz ? "الأسئلة" : "الصور"}! انتظر الباقين.`;
      return;
    }
    $("pic-no").textContent = `${quiz ? "السؤال" : "الصورة"} ${idx + 1}`;
    if (quiz) { showQuestion(items[idx]); return; }
    $("answer").value = "";
    $("pic").onerror = next;
    $("pic").src = "../games/photos/" + items[idx].src;
    locked = false;
    $("answer").focus();
    preload();
  }

  function showQuestion([text, answer, ...wrong]) {
    const choices = [answer, ...wrong];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    $("game-msg").textContent = "";
    $("question").textContent = text;
    $("answers").innerHTML = "";
    choices.forEach((choice, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "answer";
      const mark = document.createElement("span");
      mark.className = "mark";
      mark.textContent = MARKS[i];
      const label = document.createElement("span");
      label.textContent = choice;
      button.append(mark, label);
      button.addEventListener("click", () => choose(button, choice, answer));
      $("answers").appendChild(button);
    });
    locked = false;
  }

  function choose(button, choice, answer) {
    if (locked) return;
    locked = true;
    const round = current;
    const ok = choice === answer;
    [...$("answers").children].forEach((b) => {
      b.disabled = true;
      if (b.lastChild.textContent === answer) b.classList.add("correct");
    });
    if (!ok) button.classList.add("wrong");
    $("game-msg").textContent = ok ? "صح!" : "غلط! السؤال الجاي بعد 3 ثواني";
    if (ok) $("my-score").textContent = ++right;
    Sound.play(ok ? "right" : "wrong");
    send(round, idx, choice);
    sessionStorage.setItem("dg:room:" + round, idx + 1);   // لو حدّث الصفحة ما يرجع لنفس السؤال
    setTimeout(() => { if (current === round && now() < endsAt) next(); }, ok ? AFTER_RIGHT : AFTER_WRONG);
  }

  function next() {
    idx++;
    show();
  }

  async function send(round, i, value) {
    for (let n = 0; n < 3; n++) {
      const { error } = await sb.rpc("room_answer", { p_code: code, p_idx: i, p_answer: value });
      if (!error) return;
      if (error.code === "P0001") break;
      await new Promise((r) => setTimeout(r, 400));
    }
    if (current !== round) return;
    failed++;
    $("game-msg").textContent = `${failed} من أجوبتك ما وصلت السيرفر. تأكد من النت.`;
  }

  $("answer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = $("answer").value.trim();
    if (locked || !value) return;
    if (isCorrect(value, items[idx])) {
      right++;
      $("my-score").textContent = right;
      $("game-msg").textContent = "صح! " + items[idx].a;
      Sound.play("right");
      send(current, idx, value);
      next();
    } else {
      $("game-msg").textContent = "مو هذا، جرّب مرة ثانية";
      Sound.play("wrong");
      $("answer").select();
    }
  });
  $("skip").addEventListener("click", () => {
    if (locked) return;
    $("game-msg").textContent = "كان الجواب: " + items[idx].a;
    next();
  });
  // عشان كيبورد الجوال ما يتسكر
  document.querySelectorAll("#answer-form button, #skip").forEach((b) =>
    b.addEventListener("mousedown", (e) => e.preventDefault()));

  function draw(list, players) {
    list.innerHTML = "";
    players.forEach((p, n) => {
      const li = document.createElement("li");
      li.className = "row" + (p.player_id === me.id ? " me" : "") + (n === 0 && p.score ? " top" : "");
      const place = document.createElement("span");
      place.className = "place";
      place.textContent = n + 1;
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = `${p.profiles.username} ${rankOf(p.profiles).emoji}`;
      const score = document.createElement("span");
      score.className = "score";
      const b = document.createElement("b");
      b.textContent = p.score;
      score.append(b, " صح");
      li.append(place, avatarElement(p.profiles, 36), name, score);
      list.appendChild(li);
    });
  }

  function finish(room, players) {
    const top = players[0];
    $("winner").textContent = !top || !top.score ? "محد جاوب صح"
      : top.player_id === me.id ? "فزت! 👑" : `الفايز: ${top.profiles.username} 👑`;
    draw($("final"), players);
    if (played && top && top.score) Sound.play("win");
    played = null;
    const host = room.host_id === me.id;
    $("again").hidden = !host;
    $("again-wait").hidden = host;
  }

  return { update };
})();
