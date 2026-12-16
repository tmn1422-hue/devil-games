// منطق تحدي الأسئلة.
// أي سطر يبدأ بـ // هو تعليق للشرح بس، والمتصفح يتجاهله.

// ===== 1) إعدادات اللعبة (غيّرها براحتك) =====
const TIME_PER_QUESTION = 15;   // كم ثانية لكل سؤال
const MAX_POINTS = 100;         // نقاط الإجابة الصحيحة لو جاوبت فوراً
const MIN_POINTS = 50;          // أقل نقاط للإجابة الصحيحة لو جاوبت في آخر ثانية
const WAIT_BEFORE_NEXT = 2000;  // كم ننتظر قبل السؤال الجاي (2000 = ثانيتين)

const $ = (id) => document.getElementById(id);
const MARKS = ["أ", "ب", "ج", "د"];  // الحروف اللي جنب الاختيارات

// ===== 2) متغيرات تتغير أثناء اللعب =====
let current = 0;        // رقم السؤال الحالي
let score = 0;          // مجموع النقاط
let correctCount = 0;   // كم سؤال جاوبه صح
let answered = false;   // هل جاوب على السؤال الحالي؟
let deadline = 0;       // متى يخلص وقت السؤال
let frameId = null;     // رقم تحديث التايمر (عشان نوقفه)


// تبدّل بين الشاشات: البداية، الأسئلة، النهاية
function showScreen(id) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.toggle("active", screen.id === id);
  });
}


function startGame() {
  current = 0;
  score = 0;
  correctCount = 0;
  $("score").textContent = 0;
  showScreen("game-screen");
  showQuestion();
}


// تعرض السؤال الحالي وأزرار الإجابات، وتشغّل التايمر
function showQuestion() {
  const q = QUESTIONS[current];
  answered = false;

  $("question").textContent = q.text;
  $("counter").textContent = `${current + 1} من ${QUESTIONS.length}`;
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

  const q = QUESTIONS[current];
  const buttons = $("answers").children;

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
  } else {
    setResult("خطأ! الإجابة الصحيحة: " + q.choices[q.correct], "bad");
    buttons[chosen].classList.add("wrong");
  }

  revealAnswer();
  goToNext();
}


function onTimeUp() {
  if (answered) return;
  answered = true;
  const q = QUESTIONS[current];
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
  buttons[QUESTIONS[current].correct].classList.add("correct");
  for (const button of buttons) button.disabled = true;
}


function goToNext() {
  setTimeout(() => {
    current++;
    if (current < QUESTIONS.length) {
      showQuestion();
    } else {
      endGame();
    }
  }, WAIT_BEFORE_NEXT);
}


function endGame() {
  $("final-score").textContent = score;
  $("rank").textContent = getRank(score / (QUESTIONS.length * MAX_POINTS));
  $("final-detail").textContent = `جاوبت صح على ${correctCount} من ${QUESTIONS.length}`;
  showScreen("end-screen");
}


// الرتبة حسب نسبة النقاط (رقم بين 0 و 1)
function getRank(ratio) {
  if (ratio >= 0.8) return "أسطورة ديفل";
  if (ratio >= 0.55) return "مقاتل ديفل";
  if (ratio >= 0.3) return "عضو ديفل";
  return "مبتدئ ديفل";
}


// ===== 3) نربط الأزرار =====
$("rules").textContent = `${QUESTIONS.length} أسئلة، و${TIME_PER_QUESTION} ثانية لكل سؤال`;
$("start-btn").addEventListener("click", startGame);
$("restart-btn").addEventListener("click", startGame);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("../../sw.js");
