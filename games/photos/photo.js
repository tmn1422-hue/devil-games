// تحدي الصور: تطلع صورة واللاعب يكتب وش هي. لاعب واحد.
// النقاط: 50 + حسب السرعة لين 100. التلميح ينصّف النقاط.

(() => {
  const SECONDS = 20;
  const $ = (id) => document.getElementById(id);
  const CATS = (window.PHOTO_CATS || []).filter((c) => c.items.length);

  const store = {
    get(k, d) { try { const v = localStorage.getItem("dg:photos:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("dg:photos:" + k, JSON.stringify(v)); } catch (e) {} },
  };

  // ===== تصحيح الجواب =====
  // نوحّد الكتابة: الهمزات، التاء المربوطة، الألف المقصورة، التشكيل، و"ال" في أول الكلمة
  function words(text) {
    let s = String(text).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
         .replace(/ؤ/g, "و").replace(/ئ/g, "ي")
         .replace(/[ً-ٰٟـ]/g, "")
         .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    return s.split(/[\s\-_.,،؛:!?؟"'()/]+/).filter(Boolean)
      .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w));
  }

  function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const keep = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = keep;
      }
    }
    return row[b.length];
  }

  // غلطة وحدة مسموحة من 5 حروف، وغلطتين من 9.
  // الكلمات القصيرة (3-4 حروف): بس آخر حرف يختلف، مثل "قطو" و"قطة"
  function close(a, b) {
    const len = Math.max(a.length, b.length);
    if (len >= 3 && len <= 4 && a.length === b.length && a.slice(0, -1) === b.slice(0, -1)) return true;
    const allowed = len >= 9 ? 2 : len >= 5 ? 1 : 0;
    return distance(a, b) <= allowed;
  }

  // الأجوبة المقبولة: الاسم، واللي بين القوسين، والاسم الإنجليزي
  function variants(item) {
    const main = item.a.replace(/\(.*?\)/g, " ").trim();
    const inParens = [...item.a.matchAll(/\((.*?)\)/g)].map((m) => m[1]);
    return {
      arabic: [main, ...inParens],
      english: item.wiki ? [item.wiki.replace(/\(.*?\)/g, " ").trim()] : [],
    };
  }

  function isCorrect(input, item) {
    const typed = words(input).join("");
    if (typed.length < 2) return false;
    const v = variants(item);

    for (const answer of [...v.arabic, ...v.english]) {
      if (close(typed, words(answer).join(""))) return true;
    }

    // جزء من الاسم يكفي إذا كان هو المهم: "ايفل" بدل "برج إيفل"، "سور الصين" بدل "سور الصين العظيم"
    for (const answer of v.arabic) {
      const w = words(answer);
      const total = w.join("").length;
      if (w.length < 2) continue;
      for (let i = 0; i < w.length; i++) {
        for (let j = i + 1; j <= w.length; j++) {
          if (j - i === w.length) continue;
          const single = j - i === 1;
          if (single && j !== w.length) continue;      // كلمة وحدة: بس لو كانت الأخيرة
          const part = w.slice(i, j).join("");
          const need = single ? 0.45 : 0.55;
          if (part.length >= 3 && part.length / total >= need && close(typed, part)) return true;
        }
      }
    }
    return false;
  }

  // ===== الإعدادات =====
  let chosen = new Set(store.get("cats", CATS.map((c) => c.id)).filter((id) => CATS.some((c) => c.id === id)));
  if (!chosen.size) chosen = new Set(CATS.map((c) => c.id));
  let rounds = store.get("rounds", 10);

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
    [...$("rounds").children].forEach((b) => b.setAttribute("aria-checked", Number(b.dataset.n) === rounds));

    const best = store.get("best", 0);
    $("best").hidden = !best;
    $("best").textContent = `أعلى نتيجة لك: ${best} نقطة`;
  }

  $("toggle-all").addEventListener("click", () => {
    chosen = chosen.size === CATS.length ? new Set() : new Set(CATS.map((c) => c.id));
    store.set("cats", [...chosen]);
    renderSetup();
  });
  $("rounds").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    rounds = Number(b.dataset.n);
    store.set("rounds", rounds);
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

  function startGame() {
    if (!chosen.size) {
      $("setup-err").textContent = "اختر فئة وحدة على الأقل.";
      return;
    }
    $("setup-err").textContent = "";
    const pool = [];
    CATS.filter((c) => chosen.has(c.id)).forEach((c) => c.items.forEach((it) => pool.push({ ...it, cat: c.name })));
    G = { list: shuffle(pool).slice(0, rounds), i: 0, score: 0, results: [] };
    $("score").textContent = 0;
    show("play");
    showRound();
  }

  function showRound() {
    const item = G.list[G.i];
    G.locked = true;      // ما نبدأ الوقت لين تنزل الصورة
    G.hint = false;
    $("count").textContent = `صورة ${G.i + 1} من ${G.list.length}`;
    $("cat-tag").textContent = item.cat;
    $("verdict").hidden = true;
    $("credit").textContent = "";
    $("feedback").textContent = "";
    $("feedback").className = "feedback";
    $("answer").value = "";
    $("answer").disabled = false;
    $("hint").disabled = false;
    $("skip").disabled = false;
    setTimer(1);

    const pic = $("pic");
    pic.onload = () => {
      G.locked = false;
      G.start = performance.now();
      $("answer").focus();
      loop();
    };
    pic.onerror = () => { G.i++; next(); };   // صورة ما نزلت: نتخطاها
    pic.src = item.src;

    // نجهز الصورة الجاية
    const after = G.list[G.i + 1];
    if (after) new Image().src = after.src;
  }

  function setTimer(fraction) {
    const left = Math.max(0, fraction * SECONDS);
    $("timebar").style.transform = `scaleX(${fraction})`;
    const low = left <= 5;
    $("timebar").classList.toggle("low", low);
    $("secs").classList.toggle("low", low);
    $("secs").textContent = Math.ceil(left);
  }

  function remaining() {
    return Math.max(0, SECONDS - (performance.now() - G.start) / 1000);
  }

  function loop() {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!G || G.locked) return;
      const left = remaining();
      setTimer(left / SECONDS);
      if (left <= 0) return reveal(false);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  $("answer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!G || G.locked) return;
    const value = $("answer").value.trim();
    if (!value) return;
    const item = G.list[G.i];

    if (isCorrect(value, item)) {
      let points = Math.round(50 + 50 * (remaining() / SECONDS));
      if (G.hint) points = Math.round(points / 2);
      reveal(true, points);
    } else {
      const form = $("answer-form");
      form.classList.remove("shake");
      void form.offsetWidth;
      form.classList.add("shake");
      $("feedback").textContent = "مو هذا، جرّب مرة ثانية";
      $("feedback").className = "feedback bad";
      $("answer").select();
    }
  });

  $("hint").addEventListener("click", () => {
    if (!G || G.locked || G.hint) return;
    G.hint = true;
    $("hint").disabled = true;
    const main = G.list[G.i].a.replace(/\(.*?\)/g, " ").trim();
    const pattern = main.split(/\s+/).map((w) => w[0] + " _".repeat(w.length - 1)).join("    ");
    $("feedback").textContent = pattern;
    $("feedback").className = "feedback hint";
    $("answer").focus();
  });

  $("skip").addEventListener("click", () => {
    if (G && !G.locked) reveal(false);
  });

  function reveal(ok, points = 0) {
    G.locked = true;
    cancelAnimationFrame(raf);
    const item = G.list[G.i];
    G.score += points;
    G.results.push({ item, ok, points });
    $("score").textContent = G.score;
    $("answer").disabled = true;
    $("hint").disabled = true;
    $("skip").disabled = true;
    $("feedback").textContent = "";

    const v = $("verdict");
    v.className = "verdict " + (ok ? "ok" : "miss");
    v.innerHTML = "";
    v.append(ok ? `صح! +${points}` : item.a.replace(/\(.*?\)/g, "").trim());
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

    setTimeout(() => { G.i++; next(); }, ok ? 1400 : 2200);
  }

  function next() {
    if (G.i < G.list.length) showRound();
    else finish();
  }

  function finish() {
    const right = G.results.filter((r) => r.ok).length;
    const best = store.get("best", 0);
    const record = G.score > best;
    if (record) store.set("best", G.score);

    $("end-score").textContent = G.score;
    $("end-sub").textContent = `جاوبت ${right} من ${G.results.length} صح`;
    $("end-best").textContent = record && G.score > 0 ? "رقم قياسي جديد! 🔥" : best ? `أعلى نتيجة لك: ${best}` : "";

    const list = $("recap");
    list.innerHTML = "";
    G.results.forEach((r) => {
      const li = document.createElement("li");
      li.className = r.ok ? "ok" : "miss";
      const img = document.createElement("img");
      img.src = r.item.src;
      img.alt = "";
      img.loading = "lazy";
      const span = document.createElement("span");
      span.textContent = r.item.a.replace(/\(.*?\)/g, "").trim();
      li.append(img, span);
      list.appendChild(li);
    });
    show("end");
  }

  $("start").addEventListener("click", startGame);
  $("again").addEventListener("click", startGame);
  $("change").addEventListener("click", () => { renderSetup(); show("setup"); });
  $("quit").addEventListener("click", () => {
    if (!confirm("تنهي الجولة؟")) return;
    G.locked = true;
    cancelAnimationFrame(raf);
    renderSetup();
    show("setup");
  });

  // نسمح بتجربة التصحيح من الكونسول وقت الاختبار
  window.__photoCheck = isCorrect;

  renderSetup();
})();
