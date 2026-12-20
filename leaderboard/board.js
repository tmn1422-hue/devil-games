// الليدربورد: أفضل نتيجة لكل لاعب، من دالة get_board في السيرفر.
const $ = (id) => document.getElementById(id);

const BOARDS = [
  { id: "daily", name: "تحدي اليوم", game: "photos", mode: "daily", unit: "صح", href: "../games/photos/" },
  { id: "p60", name: "الصور 60 ثانية", game: "photos", mode: "60", unit: "صح", href: "../games/photos/" },
  { id: "p90", name: "الصور 90 ثانية", game: "photos", mode: "90", unit: "صح", href: "../games/photos/" },
  { id: "p120", name: "الصور 120 ثانية", game: "photos", mode: "120", unit: "صح", href: "../games/photos/" },
  { id: "quiz", name: "الأسئلة", game: "quiz", mode: "quiz", unit: "نقطة", href: "../games/quiz/" },
];
const PERIODS = [
  { id: "week", name: "آخر 7 أيام" },
  { id: "all", name: "كل الأوقات" },
];

const asked = new URLSearchParams(location.search).get("board");
let board = BOARDS.find((b) => b.id === asked) || BOARDS[0];
let period = PERIODS[0];
let request = 0;

function tabs(box, list, current, pick) {
  box.innerHTML = "";
  list.forEach((item) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = item.name;
    b.setAttribute("aria-pressed", item === current);
    b.addEventListener("click", () => { pick(item); load(); });
    box.appendChild(b);
  });
}

async function load() {
  tabs($("boards"), BOARDS, board, (b) => (board = b));
  tabs($("periods"), PERIODS, period, (p) => (period = p));
  $("periods").hidden = board.mode === "daily";
  $("play").href = board.href;
  $("rows").innerHTML = "";
  $("msg").textContent = "لحظة...";

  const mine = ++request;
  const { data, error } = await sb.rpc("get_board", { p_game: board.game, p_mode: board.mode, p_period: period.id });
  if (mine !== request) return;     // ضغط على تبويب ثاني قبل ما يوصل الرد

  // الرتبة من إحصائيات اللاعبين
  const ranks = new Map();
  if (data && data.length) {
    const { data: stats } = await sb.from("profiles").select("username, correct_answers, wins").in("username", data.map((r) => r.username));
    if (mine !== request) return;
    (stats || []).forEach((p) => ranks.set(p.username, p));
  }

  if (error) { $("msg").textContent = "ما قدرنا نجيب الترتيب. تأكد من النت وحدّث الصفحة."; return; }
  $("msg").textContent = data.length ? "" : "ما فيه نتائج للحين. العب وصير أول واحد.";
  data.forEach((r) => {
    const li = document.createElement("li");
    li.className = "row" + (r.is_me ? " me" : "") + (r.place <= 3 ? " top" : "");
    const place = document.createElement("span");
    place.className = "place";
    place.textContent = r.place;
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = r.username || "لاعب";
    const score = document.createElement("span");
    score.className = "score";
    const b = document.createElement("b");
    b.textContent = r.score;
    score.append(b, " " + board.unit);
    li.append(place, avatarElement(r, 40), name);
    if (ranks.has(r.username)) li.append(rankBadge(ranks.get(r.username)));
    li.append(score);
    $("rows").appendChild(li);
  });
}

load();
