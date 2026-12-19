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

  // ===== تصحيح الجواب =====
  // نوحّد الكتابة: الهمزات، التاء المربوطة، الألف المقصورة، التشكيل، و"ال" في أول الكلمة
  function words(text) {
    let s = String(text).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
         .replace(/ؤ/g, "و").replace(/ئ/g, "ي")
         .replace(/[ً-ٰٟـ]/g, "")
         .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    return s.split(/[\s\-_.,،؛:!?؟"'()/]+/).filter(Boolean)
      .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
      .map((w) => (w === "طايره" ? "طياره" : w));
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

  const set = (text) => new Set(words(text));

  // كلمات عامة ما تكفي لحالها، لأنها ما تقول وش الشي بالضبط
  const NEVER_ALONE = set(`
    برج أبراج جبل قصر ملعب استاد تمثال جسر قلعة مسجد جامع متحف مبنى معبد نافورة كاتدرائية كنيسة
    قوس بوابة ساعة هرم دار عين نصب لافتة بلد مركز مدينة حديقة سوق شجرة فوهة قديس سان أبو الملك
    السلطان لندن دبي جدة الكويت قطر البحرين الدوحة مسقط أبوظبي سيدني بالدوحة بالكويت بجدة البيت الشيخ الدين
    محمد ياسر علي ديفيد مايكل كيفين روبرت لويس عبدالله مين
    كرة لعبة سباق ركوب سيارة عربة حاملة حمار فرس وحيد بان كيك مكينة لوح
    نهر خليج صخرة بحر درب شلالات الفئة موديل كلاس`);

  // كلمات وصف: ما تكفي إذا جت بعد الاسم، مثل "أصلع" في "نسر أصلع"
  const DESCRIPTION = set(`
    أصلع قطبي بني عربي عربية وحشي مرقط النهر القرن
    العظيم المائل الأبيض الأزرق الذهبية الشرقية الكبير الوطني الإسلامي الفن التجاري الدولي الرياضية السلطانية
    الأمريكية الطاولة طائرة الثلج الجليد العالم القدم
    مقلي مقلية سفر حريق أسنان سقف خبز قهوة صحون ضغط تقطيع شاي ملابس كهربائية كهربائي
    سياحية دورين شوكية أربع كفرات قولف جبلي مغناطيسي بخاري حربية شراعية مائية فضاء طائرات حاويات
    جليدي جليدية مرجانية رملية حارة حار ثلجي بركانية الشمس السابعة طبيعي`);

  function isCorrect(input, item) {
    const typed = words(input).join("");
    if (typed.length < 2) return false;
    const v = variants(item);

    for (const answer of [...v.arabic, ...v.english]) {
      if (close(typed, words(answer).join(""))) return true;
    }

    // ما يلزم الاسم كامل: "نسر" بدل "نسر أصلع"، و"إيفل" بدل "برج إيفل"، و"كامري" بدل "تويوتا كامري"
    for (const answer of v.arabic) {
      const w = words(answer);
      if (w.length < 2) continue;

      // كلمة وحدة
      for (let i = 0; i < w.length; i++) {
        if (NEVER_ALONE.has(w[i]) || (i > 0 && DESCRIPTION.has(w[i]))) continue;
        if (w[i].length < 3 && w[i] !== "دب") continue;
        if (w[i].length >= 5 ? !NEVER_ALONE.has(typed) && close(typed, w[i]) : typed === w[i]) return true;
      }

      // كلمتين ورا بعض أو أكثر، بشرط تغطي أغلب الاسم
      const total = w.join("").length;
      for (let i = 0; i < w.length; i++) {
        for (let j = i + 2; j <= w.length; j++) {
          const part = w.slice(i, j).join("");
          if (part.length / total >= 0.5 && close(typed, part)) return true;
        }
      }
    }
    return false;
  }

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

  function startGame() {
    if (!chosen.size) {
      $("setup-err").textContent = "اختر فئة وحدة على الأقل.";
      return;
    }
    $("setup-err").textContent = "";
    const pool = [];
    CATS.filter((c) => chosen.has(c.id)).forEach((c) => c.items.forEach((it) => pool.push({ ...it, cat: c.name })));
    G = { list: shuffle(pool), i: 0, right: 0, results: [], seconds, left: seconds, running: false, locked: true };
    $("score").textContent = 0;
    drawTimer();
    show("play");
    showPhoto();
    startClock(G);
  }

  function drawTimer() {
    const low = G.left <= 10;
    $("timebar").style.transform = `scaleX(${G.left / G.seconds})`;
    $("timebar").classList.toggle("low", low);
    $("secs").classList.toggle("low", low);
    $("secs").textContent = Math.ceil(G.left);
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
    if (isCorrect(value, G.list[G.i])) return reveal(true);

    const form = $("answer-form");
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    say("مو هذا، جرّب مرة ثانية", "bad");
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
    if (ok) game.right++;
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
    const key = "best:" + game.seconds;
    const best = store.get(key, 0);
    const record = game.right > best;
    if (record) store.set(key, game.right);

    $("end-score").textContent = game.right;
    $("end-sub").textContent = `خلال ${game.seconds} ثانية، من ${game.results.length} صورة`;
    $("end-best").textContent = record ? "رقم قياسي جديد! 🔥" : best ? `أعلى نتيجة لك في ${game.seconds} ثانية: ${best}` : "";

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
  }

  $("start").addEventListener("click", startGame);
  $("again").addEventListener("click", startGame);
  $("change").addEventListener("click", () => { renderSetup(); show("setup"); });
  $("quit").addEventListener("click", () => {
    if (!confirm("تنهي الجولة؟")) return;
    G = null;
    cancelAnimationFrame(raf);
    renderSetup();
    show("setup");
  });

  // نسمح بتجربة التصحيح من الكونسول وقت الاختبار
  window.__photoCheck = isCorrect;

  renderSetup();
})();
