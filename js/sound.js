// ===== أصوات الألعاب =====
// كلها تتولد بالمتصفح، ما فيه ملفات تتحمل. الاستخدام: Sound.play("right")
// زر الكتم يطلع لحاله في أي صفحة فيها هذا الملف، واختيار اللاعب ينحفظ.
const Sound = (() => {
  // كل نغمة: [التردد، متى تبدأ، مدتها، الشكل، التردد في النهاية]
  const TUNES = {
    tick:  [[900, 0, .05, "square"]],
    start: [[440, 0, .1, "square"], [660, .1, .1, "square"], [880, .2, .18, "square"]],
    right: [[660, 0, .1, "triangle"], [990, .09, .2, "triangle"]],
    wrong: [[220, 0, .14, "sawtooth"], [155, .13, .24, "sawtooth"]],
    over:  [[392, 0, .18, "square"], [311, .18, .18, "square"], [233, .36, .4, "square", 160]],
    win:   [[523, 0, .12, "square"], [659, .12, .12, "square"], [784, .24, .12, "square"], [1047, .36, .45, "square"], [784, .36, .45, "triangle"]],
  };
  const LOUD = { tick: .05, start: .07, right: .22, wrong: .09, over: .08, win: .08 };

  let muted = false, ctx = null, lastTick = null;
  try { muted = localStorage.getItem("dg:mute") === "1"; } catch (e) {}

  function play(name) {
    if (muted) return;
    try {
      ctx = ctx || new AudioContext();
      if (ctx.state === "suspended") ctx.resume();
      TUNES[name].forEach(([freq, at, length, type, to]) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (to) o.frequency.linearRampToValueAtTime(to, t + length);
        g.gain.setValueAtTime(LOUD[name], t);
        g.gain.exponentialRampToValueAtTime(.0001, t + length);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + length);
      });
    } catch (e) {}
  }

  // دقة العداد: تنادى بالثواني الباقية كل ما تغيّرت، وتدق مرة لكل ثانية في آخر الوقت
  function tick(left, from = 5) {
    const s = Math.ceil(left);
    if (s === lastTick) return;
    lastTick = s;
    if (s >= 1 && s <= from) play("tick");
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "mute-btn";
  const draw = () => {
    button.textContent = muted ? "🔇" : "🔊";
    button.setAttribute("aria-label", muted ? "شغّل الأصوات" : "اكتم الأصوات");
    button.title = button.getAttribute("aria-label");
  };
  button.addEventListener("mousedown", (e) => e.preventDefault());   // عشان كيبورد الجوال ما يتسكر
  button.addEventListener("click", () => {
    muted = !muted;
    try { localStorage.setItem("dg:mute", muted ? "1" : "0"); } catch (e) {}
    draw();
    play("right");
  });
  draw();
  document.body.appendChild(button);

  return { play, tick };
})();
