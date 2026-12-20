// منطق تحدي الأسئلة.
// أي سطر يبدأ بـ // هو تعليق للشرح بس، والمتصفح يتجاهله.

// ===== 1) إعدادات اللعبة (غيّرها براحتك) =====
const QUESTION_COUNT = 10;        // كم سؤال في الجولة
const TIME_PER_QUESTION = 15;   // كم ثانية لكل سؤال
const MAX_POINTS = 100;         // نقاط الإجابة الصحيحة لو جاوبت فوراً
const MIN_POINTS = 50;          // أقل نقاط للإجابة الصحيحة لو جاوبت في آخر ثانية
const WAIT_BEFORE_NEXT = 2000;  // كم ننتظر قبل السؤال الجاي (2000 = ثانيتين)

const $ = (id) => document.getElementById(id);
const MARKS = ["أ", "ب", "ج", "د"];  // الحروف اللي جنب الاختيارات

// ===== 2) متغيرات تتغير أثناء اللعب =====
let round = [];         // أسئلة الجولة الحالية
let run = null;         // رقم الجولة في السيرفر (إذا كانت محسوبة)
let sent = [];          // الأجوبة اللي نرسلها للسيرفر
let player = null;      // اللاعب المسجل (أو null)
let starting = false;
let current = 0;        // رقم السؤال الحالي
let score = 0;          // مجموع النقاط
let correctCount = 0;   // كم سؤال جاوبه صح
let answered = false;   // هل جاوب على السؤال الحالي؟
let deadline = 0;       // متى يخلص وقت السؤال
let frameId = null;     // رقم تحديث التايمر (عشان نوقفه)


// ===== الفئات واختيار الأسئلة =====
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem("dg:quiz:" + key)) ?? fallback; } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem("dg:quiz:" + key, JSON.stringify(value)); } catch (e) {}
}

let chosen = new Set(load("cats", []).filter((id) => QUIZ_CATS.some((c) => c.id === id)));
if (!chosen.size) chosen = new Set(QUIZ_CATS.map((c) => c.id));

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// نبدأ بالأسئلة اللي ما طلعت لك من قبل، وإذا خلصت نعيد
function pickQuestions() {
  const pool = [];
  QUIZ_CATS.filter((c) => chosen.has(c.id)).forEach((c) => c.items.forEach((item) => pool.push({ item, cat: c.name })));
  const seen = new Set(load("seen", []));
  const fresh = shuffle(pool.filter((q) => !seen.has(q.item[0])));
  const old = shuffle(pool.filter((q) => seen.has(q.item[0])));
  const picked = [...fresh, ...old].slice(0, QUESTION_COUNT);

  if (fresh.length <= QUESTION_COUNT) pool.forEach((q) => seen.delete(q.item[0]));
  picked.forEach((q) => seen.add(q.item[0]));
  save("seen", [...seen]);

  return shuffle(picked).map(prepare);
}

// يخلط الاختيارات ويعرف وين صار الجواب الصح
function prepare({ item, cat }) {
  const choices = shuffle(item.slice(1));
  return { text: item[0], cat, choices, correct: choices.indexOf(item[1]) };
}

// السؤال من رقمه في السيرفر، مثل general-3
function findItem(id) {
  const [cat, n] = id.split("-");
  const c = QUIZ_CATS.find((x) => x.id === cat);
  return c && c.items[n] ? { item: c.items[n], cat: c.name } : null;
}

function renderCats() {
  $("quiz-cats").innerHTML = "";
  QUIZ_CATS.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "quiz-cat";
    b.setAttribute("aria-pressed", chosen.has(c.id));
    b.textContent = `${c.emoji} ${c.name}`;
    b.addEventListener("click", () => {
      chosen.has(c.id) ? chosen.delete(c.id) : chosen.add(c.id);
      save("cats", [...chosen]);
      renderCats();
    });
    $("quiz-cats").appendChild(b);
  });
}


// تبدّل بين الشاشات: البداية، الأسئلة، النهاية
function showScreen(id) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.toggle("active", screen.id === id);
  });
}


async function startGame() {
  if (starting) return;
  if (!chosen.size) {
    $("quiz-err").textContent = "اختر فئة وحدة على الأقل.";
    return;
  }
  $("quiz-err").textContent = "";

  // الجولة تنحسب في الليدربورد إذا اللاعب مسجل ومختار كل الفئات
  run = null;
  sent = [];
  round = null;
  if (player && chosen.size === QUIZ_CATS.length) {
    starting = true;
    const { data, error } = await sb.rpc("start_run", { p_game: "quiz", p_mode: "quiz" });
    starting = false;
    if (!error) {
      const items = data.items.map(findItem);
      if (items.every(Boolean)) {
        run = data.run;
        round = items.map(prepare);
      }
    }
  }
  if (!round) round = pickQuestions();
  current = 0;
  score = 0;
  correctCount = 0;
  $("score").textContent = 0;
  showScreen("game-screen");
  Sound.play("start");
  showQuestion();
}


// تعرض السؤال الحالي وأزرار الإجابات، وتشغّل التايمر
function showQuestion() {
  const q = round[current];
  answered = false;

  $("q-cat").textContent = q.cat;
  $("question").textContent = q.text;
  $("counter").textContent = `${current + 1} من ${round.length}`;
  $("result").textContent = "";
  $("result").className = "result";

  const box = $("answers");
  box.innerHTML = "";
  q.choices.forEach((choice, i) => {
    const button = document.createElement("button");
    button.className = "answer";

    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = MARKS[i];

    const label = document.createElement("span");
    label.textContent = choice;

    button.append(mark, label);
    button.addEventListener("click", () => onAnswer(i));
    box.appendChild(button);
  });

  deadline = performance.now() + TIME_PER_QUESTION * 1000;
  tick();
}


function timeLeft() {
  return Math.max(0, (deadline - performance.now()) / 1000);
}


// تحدّث شكل التايمر باستمرار
function tick() {
  const left = timeLeft();
  const low = left <= 5;  // آخر 5 ثواني يصير أحمر
  $("timer").textContent = Math.ceil(left);
  $("time-fill").style.width = (left / TIME_PER_QUESTION) * 100 + "%";
  $("time-bar").classList.toggle("low", low);
  $("time-stat").classList.toggle("low", low);

  Sound.tick(left);
  if (left <= 0) {
    onTimeUp();
    return;
  }
  frameId = requestAnimationFrame(tick);
}


// تشتغل لما اللاعب يضغط على إجابة
function onAnswer(chosen) {
  if (answered) return;
  answered = true;

  // نحفظ الوقت الباقي قبل ما نوقف التايمر
  const left = timeLeft();
  cancelAnimationFrame(frameId);

  const q = round[current];
  const buttons = $("answers").children;
  sent.push({ i: current, a: q.choices[chosen], left });

  if (chosen === q.correct) {
    // كل ما جاوب أسرع، أخذ نقاط أكثر
    const points = MIN_POINTS + Math.round((MAX_POINTS - MIN_POINTS) * (left / TIME_PER_QUESTION));
    score += points;
    correctCount++;
    $("score").textContent = score;
    $("score").classList.remove("bump");
    void $("score").offsetWidth;
    $("score").classList.add("bump");
    setResult(`صح! +${points} نقطة`, "good");
    Sound.play("right");
  } else {
    setResult("خطأ! الإجابة الصحيحة: " + q.choices[q.correct], "bad");
    buttons[chosen].classList.add("wrong");
    Sound.play("wrong");
  }

  revealAnswer();
  goToNext();
}


function onTimeUp() {
  if (answered) return;
  answered = true;
  const q = round[current];
  Sound.play("over");
  setResult("خلص الوقت! الإجابة: " + q.choices[q.correct], "warn");
  revealAnswer();
  goToNext();
}


function setResult(text, type) {
  $("result").textContent = text;
  $("result").className = "result " + type;
}


// تلوّن الإجابة الصحيحة بالأخضر وتقفل الأزرار
function revealAnswer() {
  const buttons = $("answers").children;
  buttons[round[current].correct].classList.add("correct");
  for (const button of buttons) button.disabled = true;
}


function goToNext() {
  setTimeout(() => {
    current++;
    if (current < round.length) {
      showQuestion();
    } else {
      endGame();
    }
  }, WAIT_BEFORE_NEXT);
}


function endGame() {
  $("final-score").textContent = score;
  $("rank").textContent = getVerdict(score / (round.length * MAX_POINTS));
  $("final-detail").textContent = `جاوبت صح على ${correctCount} من ${round.length}`;
  showScreen("end-screen");
  Sound.play(correctCount >= round.length / 2 ? "win" : "over");
  sendResult(run, sent);
}


// نرسل الأجوبة للسيرفر، وهو يصححها ويحط النتيجة في الليدربورد
async function sendResult(runId, answers) {
  const note = $("board-note");
  if (!runId) {
    note.textContent = player ? "نتيجتك تدخل الليدربورد إذا لعبت بكل الفئات." : "سجّل دخولك عشان تدخل نتيجتك الليدربورد.";
    return;
  }
  note.textContent = "نحفظ نتيجتك...";
  let error;
  for (let n = 0; n < 3; n++) {
    ({ error } = await sb.rpc("finish_run", { p_run: runId, p_answers: answers }));
    if (!error || error.code === "P0001") break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  note.textContent = error ? "ما انحفظت نتيجتك في الليدربورد." : "انحفظت نتيجتك في الليدربورد.";
  if (error) return;
  const news = await rankNews(player);
  player = news.profile;
  if (run !== runId) return;     // بدأ جولة ثانية
  note.textContent += " " + news.text;
  if (news.up) Sound.play("win");
}


// تعليق على الجولة حسب نسبة النقاط (رقم بين 0 و 1). الرتب الثابتة في js/account.js
function getVerdict(ratio) {
  if (ratio >= 0.8) return "وحش!";
  if (ratio >= 0.55) return "كفو!";
  if (ratio >= 0.3) return "زين";
  return "يبي لك تدريب";
}


// ===== 3) نربط الأزرار =====
getMyProfile().then((p) => { player = p && p.username ? p : null; });
renderCats();
$("rules").textContent = `${QUESTION_COUNT} أسئلة، و${TIME_PER_QUESTION} ثانية لكل سؤال`;
$("start-btn").addEventListener("click", startGame);
$("restart-btn").addEventListener("click", startGame);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("../../sw.js");
