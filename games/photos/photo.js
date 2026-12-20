// تحدي الصور: تطلع صورة واللاعب يكتب وش هي. لاعب واحد.
// الجولة وقت واحد (60 أو 90 أو 120 ثانية)، والنتيجة عدد الصور اللي جاوبها صح.

(() => {
  const HINT_COST = 5;   // التلميح ينقص 5 ثواني
  const $ = (id) => document.getElementById(id);
  const CATS = (window.PHOTO_CATS || []).filter((c) => c.items.length);

  const store = {
    get(k, d) { try { const v = localStorage.getItem("dg:photos:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("dg:photos:" + k, JSON.stringify(v)); } catch (e) {} },
  };

  // ===== الإعدادات =====
  let chosen = new Set(store.get("cats", CATS.map((c) => c.id)).filter((id) => CATS.some((c) => c.id === id)));
  if (!chosen.size) chosen = new Set(CATS.map((c) => c.id));
  let seconds = store.get("seconds", 60);
  if (![60, 90, 120].includes(seconds)) seconds = 60;

  function renderSetup() {
    const box = $("cats");
    box.innerHTML = "";
    CATS.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cat";
      b.setAttribute("aria-pressed", chosen.has(c.id));
      const img = document.createElement("img");
      img.src = c.items[0].src;
      img.alt = "";
      img.loading = "lazy";
      const text = document.createElement("span");
      text.innerHTML = `<b></b><small>${c.items.length} صورة</small>`;
      text.querySelector("b").textContent = c.name;
      b.append(img, text);
      b.addEventListener("click", () => {
        chosen.has(c.id) ? chosen.delete(c.id) : chosen.add(c.id);
        store.set("cats", [...chosen]);
        renderSetup();
      });
      box.appendChild(b);
    });
    $("toggle-all").textContent = chosen.size === CATS.length ? "شيل الكل" : "اختر الكل";
    $("count-note").textContent = chosen.size === CATS.length
      ? "كل الفئات مختارة، فنتيجتك تدخل الليدربورد وتزيد رتبتك إذا كنت مسجل دخولك."
      : "عشان تدخل نتيجتك الليدربورد وتزيد رتبتك، اختر كل الفئات.";
    [...$("seconds").children].forEach((b) => b.setAttribute("aria-checked", Number(b.dataset.n) === seconds));

    const best = store.get("best:" + seconds, 0);
    $("best").hidden = !best;
    $("best").textContent = `أعلى نتيجة لك في ${seconds} ثانية: ${best} صح`;
  }

  $("toggle-all").addEventListener("click", () => {
    chosen = chosen.size === CATS.length ? new Set() : new Set(CATS.map((c) => c.id));
    store.set("cats", [...chosen]);
    renderSetup();
  });
  $("seconds").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    seconds = Number(b.dataset.n);
    store.set("seconds", seconds);
    renderSetup();
  });

  // ===== اللعب =====
  let G = null;  // حالة الجولة
  let raf = 0;

  function show(id) {
    ["setup", "play", "end"].forEach((s) => ($(s).hidden = s !== id));
    window.scrollTo(0, 0);
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  const shortName = (item) => item.a.replace(/\(.*?\)/g, " ").trim();

  const byId = new Map();
  CATS.forEach((c) => c.items.forEach((it) => byId.set(it.src.replace(/^images\/|\.jpg$/g, ""), { ...it, cat: c.name })));

  let player = null;      // اللاعب المسجل (أو null)
  let starting = false;

  // mode: "normal" أو "daily"
  async function startGame(mode) {
    if (starting) return;
    if (mode !== "daily" && !chosen.size) {
      $("setup-err").textContent = "اختر فئة وحدة على الأقل.";
      return;
    }
    $("setup-err").textContent = "";

    // الجولة تنحسب في الليدربورد إذا اللاعب مسجل ومختار كل الفئات
    let run = null;
    if (mode === "daily" || (player && chosen.size === CATS.length)) {
      starting = true;
      const { data, error } = await sb.rpc("start_run", { p_game: "photos", p_mode: mode === "daily" ? "daily" : String(seconds) });
      starting = false;
      if (error && mode === "daily") {
        $("setup-err").textContent = error.message.includes("daily_done")
          ? "لعبت تحدي اليوم. ارجع بكرة لصور جديدة." : "ما قدرنا نبدأ تحدي اليوم. تأكد من النت وجرّب مرة ثانية.";
        loadDaily();
        return;
      }
      if (!error) run = data;
    }

    let list;
    if (run) {
      list = run.items.map((id, n) => ({ ...byId.get(id), n }));
    } else {
      const pool = [];
      CATS.filter((c) => chosen.has(c.id)).forEach((c) => c.items.forEach((it) => pool.push({ ...it, cat: c.name })));
      list = shuffle(pool);
    }
    const time = mode === "daily" ? 60 : seconds;
    G = { mode, run: run && run.run, answers: [], list, i: 0, right: 0, results: [], seconds: time, left: time, running: false, locked: true };
    $("score").textContent = 0;
    drawTimer();
    show("play");
    Sound.play("start");
    showPhoto();
    startClock(G);
  }

  function drawTimer() {
    const low = G.left <= 10;
    $("timebar").style.transform = `scaleX(${G.left / G.seconds})`;
    $("timebar").classList.toggle("low", low);
    $("secs").classList.toggle("low", low);
    $("secs").textContent = Math.ceil(G.left);
    if (G.running) Sound.tick(G.left);
  }

  // الوقت يوقف بس وقت تحميل الصورة وبعد الجواب الصح
  function startClock(game) {
    cancelAnimationFrame(raf);
    let last = performance.now();
    const step = (now) => {
      if (G !== game) return;
      if (game.running) {
        game.left = Math.max(0, game.left - Math.max(0, now - last) / 1000);
        drawTimer();
        if (game.left <= 0) return timeUp();
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // خانة الكتابة ما نقفلها، عشان كيبورد الجوال ما يتسكر بين الصور
  function setControls(on) {
    ["hint", "skip"].forEach((id) => ($(id).disabled = !on));
  }
  document.querySelectorAll("#play .answer button, #hint, #skip").forEach((b) =>
    b.addEventListener("mousedown", (e) => e.preventDefault()));

  function say(text, kind = "") {
    $("feedback").textContent = text;
    $("feedback").className = ("feedback " + kind).trim();
  }

  function showPhoto() {
    const game = G;
    const item = game.list[game.i];
    game.locked = true;
    game.running = false;
    setControls(false);
    $("cat-tag").textContent = item.cat;
    $("count").textContent = `الصورة ${game.i + 1}`;
    $("verdict").hidden = true;
    $("credit").textContent = "";
    say("");
    $("answer").value = "";

    const pic = $("pic");
    pic.onload = () => {
      if (G !== game) return;
      game.locked = false;
      game.running = true;
      setControls(true);
      $("answer").focus();
    };
    pic.onerror = () => { if (G === game) next(game); };   // صورة ما نزلت: نتخطاها
    pic.src = item.src;

    // نجهز الصورة الجاية
    const after = game.list[game.i + 1];
    if (after) new Image().src = after.src;
  }

  $("answer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!G || G.locked) return;
    const value = $("answer").value.trim();
    if (!value) return;
    if (isCorrect(value, G.list[G.i])) {
      G.answers.push({ i: G.i, a: value });
      return reveal(true);
    }

    const form = $("answer-form");
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    say("مو هذا، جرّب مرة ثانية", "bad");
    Sound.play("wrong");
    $("answer").select();
  });

  $("hint").addEventListener("click", () => {
    if (!G || G.locked) return;
    $("hint").disabled = true;
    G.left = Math.max(0, G.left - HINT_COST);
    say(shortName(G.list[G.i]).split(/\s+/).map((w) => w[0] + " _".repeat(w.length - 1)).join("    "), "hint");
    $("answer").focus();
  });

  $("skip").addEventListener("click", () => {
    if (G && !G.locked) reveal(false);
  });

  function reveal(ok) {
    const game = G;
    const item = game.list[game.i];
    game.locked = true;
    game.running = !ok;      // التخطي ياكل من الوقت
    if (ok) { game.right++; Sound.play("right"); }
    game.results.push({ item, ok });
    $("score").textContent = game.right;
    setControls(false);
    say("");

    const v = $("verdict");
    v.className = "verdict " + (ok ? "ok" : "miss");
    v.textContent = ok ? "صح!" : shortName(item);
    const small = document.createElement("small");
    small.textContent = ok ? item.a : "هذا كان الجواب";
    v.appendChild(small);
    v.hidden = false;

    // حقوق الصورة (نعرضها بعد الجواب عشان الرابط ما يكشف الاسم)
    $("credit").innerHTML = "";
    if (item.url) {
      const a = document.createElement("a");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = `الصورة: ${item.by || "Wikimedia Commons"} · ${item.lic || ""}`;
      $("credit").appendChild(a);
    }

    setTimeout(() => next(game), ok ? 700 : 1200);
  }

  function next(game) {
    if (G !== game) return;   // الجولة انتهت أو بدأت غيرها
    game.i++;
    if (game.i < game.list.length) showPhoto();
    else finish();
  }

  function timeUp() {
    // الصورة اللي خلص الوقت عليها تطلع في الملخص
    if (!G.locked) G.results.push({ item: G.list[G.i], ok: false });
    finish();
  }

  function finish() {
    const game = G;
    G = null;
    cancelAnimationFrame(raf);
    setControls(false);
    const daily = game.mode === "daily";
    const key = "best:" + game.seconds;
    const best = store.get(key, 0);
    const record = !daily && game.right > best;
    if (record) store.set(key, game.right);
    Sound.play(record ? "win" : "over");

    $("end-score").textContent = game.right;
    $("end-sub").textContent = `خلال ${game.seconds} ثانية، من ${game.results.length} صورة`;
    $("end-best").textContent = daily ? "تحدي اليوم" : record ? "رقم قياسي جديد! 🔥" : best ? `أعلى نتيجة لك في ${game.seconds} ثانية: ${best}` : "";

    const list = $("recap");
    list.innerHTML = "";
    game.results.forEach((r) => {
      const li = document.createElement("li");
      li.className = r.ok ? "ok" : "miss";
      const img = document.createElement("img");
      img.src = r.item.src;
      img.alt = "";
      img.loading = "lazy";
      const span = document.createElement("span");
      span.textContent = shortName(r.item);
      li.append(img, span);
      list.appendChild(li);
    });
    show("end");
    $("again").hidden = daily;
    sendResult(game);
  }

  // نرسل الأجوبة للسيرفر، وهو يصححها ويحط النتيجة في الليدربورد
  async function sendResult(game) {
    const note = $("board-note");
    note.textContent = "";
    $("retry-send").hidden = true;
    if (!game.run) {
      note.textContent = player ? "نتيجتك تدخل الليدربورد إذا لعبت بكل الفئات." : "سجّل دخولك عشان تدخل نتيجتك الليدربورد.";
      return;
    }
    note.textContent = "نحفظ نتيجتك...";
    let error;
    for (let n = 0; n < 3; n++) {
      ({ error } = await sb.rpc("finish_run", { p_run: game.run, p_answers: game.answers }));
      if (!error || error.code === "P0001") break;     // P0001: السيرفر رفضها، الإعادة ما تفيد
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!$("retry-send")) return;
    if (!error) note.textContent = "انحفظت نتيجتك في الليدربورد.";
    else if (error.code === "P0001") note.textContent = "ما انحسبت النتيجة لأن الجولة طوّلت أكثر من وقتها.";
    else {
      note.textContent = "ما انحفظت نتيجتك. تأكد من النت.";
      $("retry-send").hidden = false;
      $("retry-send").onclick = () => sendResult(game);
    }
    const status = await loadDaily();
    if (error) return;
    const news = await rankNews(player);
    player = news.profile;
    if (G) return;     // بدأ جولة ثانية
    if (game.mode === "daily" && status && status.streak) note.textContent += ` 🔥 ستريك ${daysText(status.streak)}.`;
    note.textContent += " " + news.text;
    if (news.up) Sound.play("win");
  }

  // ===== تحدي اليوم =====
  async function loadDaily() {
    const btn = $("daily-btn");
    if (!player) {
      $("daily-text").textContent = "60 ثانية، وصور من كل الفئات، ونفسها لكل الكلان. لك محاولة وحدة في اليوم. سجّل دخولك عشان تلعب.";
      btn.textContent = "دخول بديسكورد";
      btn.disabled = false;
      btn.onclick = () => { rememberNext(location.href); location.href = "../../login/"; };
      return;
    }
    const { data, error } = await sb.rpc("daily_status");
    drawStreak(data);
    if (error) {
      $("daily-text").textContent = "ما قدرنا نجيب تحدي اليوم. حدّث الصفحة.";
      btn.disabled = true;
      return;
    }
    if (data.played) {
      $("daily-text").textContent = data.score == null
        ? "استخدمت محاولة اليوم. ارجع بكرة لصور جديدة." : `جبت ${data.score} صح اليوم. ارجع بكرة لصور جديدة.`;
      btn.textContent = "شوف الترتيب";
      btn.disabled = false;
      btn.onclick = () => { location.href = "../../leaderboard/?board=daily"; };
    } else {
      $("daily-text").textContent = "60 ثانية، وصور من كل الفئات، ونفسها لكل الكلان. لك محاولة وحدة، وإذا طلعت في نصها تنحسب عليك.";
      btn.textContent = "العب تحدي اليوم";
      btn.disabled = false;
      btn.onclick = () => startGame("daily");
    }
    return data;
  }

  // الستريك: كم يوم ورا بعض كمّل تحدي اليوم
  function drawStreak(d) {
    const line = $("streak");
    line.hidden = !d || !d.best_streak;
    if (line.hidden) return;
    line.textContent = !d.streak ? `انقطع الستريك. أطول ستريك لك: ${daysText(d.best_streak)}.`
      : `🔥 ستريك ${daysText(d.streak)}.` + (d.played ? "" : " العب اليوم عشان ما ينقطع.")
        + (d.best_streak > d.streak ? ` أطول ستريك لك: ${daysText(d.best_streak)}.` : "");
  }

  $("start").addEventListener("click", () => startGame("normal"));
  $("again").addEventListener("click", () => startGame("normal"));
  $("change").addEventListener("click", () => { renderSetup(); show("setup"); });
  $("quit").addEventListener("click", () => {
    if (!confirm(G && G.mode === "daily" ? "إذا طلعت الحين تروح محاولة اليوم. تطلع؟" : "تنهي الجولة؟")) return;
    G = null;
    cancelAnimationFrame(raf);
    renderSetup();
    show("setup");
    loadDaily();
  });


  renderSetup();
  getMyProfile().then((p) => {
    player = p && p.username ? p : null;
    loadDaily();
  });
})();
