// صالة انتظار الغرفة: تعرض الرمز واللاعبين، وتتحدث لحظياً لما أحد يدخل أو يطلع.

const $ = (id) => document.getElementById(id);
const code = (new URLSearchParams(location.search).get("code") || "").toUpperCase();

let me = null;       // اللاعب الحالي
let room = null;     // بيانات الغرفة
let channel = null;  // اشتراك التحديث اللحظي
let leaving = false;


async function start() {
  me = await requirePlayer();
  if (!me) return;

  if (!code) {
    location.replace("../rooms/");
    return;
  }

  // ندخل الغرفة (لو جاي من رابط). لو كان فيها من قبل ما يصير شي
  const { error } = await sb.rpc("join_room", { p_code: code });
  if (error) {
    showNotice("ما قدرت تدخل", roomErrorText(error));
    return;
  }

  $("room-code").textContent = code;
  await refresh();
  if (!room || !$("notice").hidden) return;

  listenForChanges();
  // احتياط: لو انقطع التحديث اللحظي، نحدّث كل 5 ثواني
  setInterval(refresh, 5000);

  $("loading").hidden = true;
}


// نجيب حالة الغرفة واللاعبين من جديد ونرسمها
async function refresh() {
  if (leaving) return;

  const { data: roomRow } = await sb.from("rooms").select("*").eq("code", code).maybeSingle();
  if (!roomRow) {
    showNotice("الغرفة انقفلت", "كل اللاعبين طلعوا منها.");
    return;
  }
  room = roomRow;

  const { data: players } = await sb
    .from("room_players")
    .select("player_id, joined_at, score, last_right_at, profiles(username, avatar, discord_avatar_url, correct_answers, wins)")
    .eq("room_id", room.id)
    .order("joined_at");

  // لو أحد طلّعني (أو طلعت من جهاز ثاني)
  if (players && !players.some((p) => p.player_id === me.id)) {
    showNotice("طلعت من الغرفة", "تقدر ترجع لها بنفس الرمز.");
    return;
  }

  if (!players) return;
  const view = room.status === "lobby" ? "lobby" : room.status === "playing" ? "game" : "results";
  ["lobby", "game", "results"].forEach((id) => ($(id).hidden = id !== view));
  if (view === "lobby") renderPlayers(players);
  else RoomGame.update(room, players);
}


function renderPlayers(players) {
  const list = $("players");
  const before = new Set([...list.children].map((li) => li.dataset.id));
  list.innerHTML = "";

  players.forEach((p) => {
    const li = document.createElement("li");
    li.className = "player" + (p.player_id === me.id ? " me" : "");
    li.dataset.id = p.player_id;
    // الحركة بس للي دخل جديد
    if (before.has(p.player_id)) li.style.animation = "none";

    li.appendChild(avatarElement(p.profiles, 40));

    const text = document.createElement("div");
    text.style.minWidth = "0";
    const name = document.createElement("div");
    name.className = "player-name";
    name.textContent = p.profiles.username;
    text.append(name, rankBadge(p.profiles));
    if (p.player_id === room.host_id) {
      const badge = document.createElement("div");
      badge.className = "host-badge";
      badge.textContent = "👑 المضيف";
      text.appendChild(badge);
    }
    li.appendChild(text);
    list.appendChild(li);
  });

  $("count").textContent = `${players.length} من ${room.max_players}`;

  const iAmHost = room.host_id === me.id;
  $("start-btn").hidden = !iAmHost;
  $("length").hidden = !iAmHost;
  $("game-pick").hidden = !iAmHost;
  $("waiting").innerHTML = "";
  if (iAmHost) {
    $("waiting").textContent = players.length < 2
      ? "ننتظر اللاعبين يدخلون. شارك الرمز معهم."
      : "إذا اكتملوا، ابدأ التحدي.";
  } else {
    $("waiting").append("ننتظر المضيف يبدأ التحدي");
    const dots = document.createElement("span");
    dots.className = "dots";
    $("waiting").appendChild(dots);
  }
}


// التحديث اللحظي: أي تغيير في الغرفة أو لاعبينها نعيد الرسم
function listenForChanges() {
  channel = sb
    .channel("room-" + room.id)
    .on("postgres_changes",
      { event: "*", schema: "public", table: "room_players", filter: `room_id=eq.${room.id}` },
      refresh)
    .on("postgres_changes",
      // الحذف ما يقبل فلتر، فنتأكد إنه من غرفتنا
      { event: "DELETE", schema: "public", table: "room_players" },
      (payload) => { if (payload.old && payload.old.room_id === room.id) refresh(); })
    .on("postgres_changes",
      { event: "*", schema: "public", table: "rooms", filter: `id=eq.${room.id}` },
      refresh)
    .on("postgres_changes",
      { event: "DELETE", schema: "public", table: "rooms" },
      (payload) => { if (payload.old && payload.old.id === room.id) refresh(); })
    .subscribe();
}


function showNotice(title, text) {
  if (channel) sb.removeChannel(channel);
  $("loading").hidden = true;
  ["lobby", "game", "results"].forEach((id) => ($(id).hidden = true));
  $("notice-title").textContent = title;
  $("notice-text").textContent = text;
  $("notice").hidden = false;
}


// ===== الأزرار =====
let roundSeconds = 90;
function pickLength(n) {
  roundSeconds = n;
  [...$("length").children].forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.n) === n));
}
$("length").addEventListener("click", (e) => { if (e.target.dataset.n) pickLength(Number(e.target.dataset.n)); });
pickLength(90);

let roundGame = "photos";
function pickGame(game) {
  roundGame = game;
  [...$("game-pick").children].forEach((b) => b.setAttribute("aria-pressed", b.dataset.game === game));
}
$("game-pick").addEventListener("click", (e) => { if (e.target.dataset.game) pickGame(e.target.dataset.game); });
pickGame("photos");

$("again").addEventListener("click", async () => {
  $("again").disabled = true;
  await sb.rpc("back_to_lobby", { p_code: code });
  $("again").disabled = false;
  refresh();
});

$("start-btn").addEventListener("click", async () => {
  $("start-btn").disabled = true;
  const { error } = await sb.rpc("start_room", { p_code: code, p_seconds: roundSeconds, p_game: roundGame });
  $("start-btn").disabled = false;
  if (error) $("err").textContent = roomErrorText(error);
  else refresh();
});

$("leave-btn").addEventListener("click", async () => {
  leaving = true;
  $("leave-btn").disabled = true;
  await sb.rpc("leave_room", { p_code: code });
  location.href = "../rooms/";
});

$("copy-code").addEventListener("click", async () => {
  await navigator.clipboard.writeText(code);
  flash($("copy-code"), "انتسخ ✓");
});

$("share-link").addEventListener("click", async () => {
  const link = SITE_ROOT + "room/?code=" + code;
  const text = "تعال تحدّاني في ألعاب ديفل! رمز الغرفة: " + code;
  if (navigator.share) {
    try { await navigator.share({ title: "ألعاب ديفل", text, url: link }); } catch (e) {}
  } else {
    await navigator.clipboard.writeText(text + "\n" + link);
    flash($("share-link"), "انتسخ الرابط ✓");
  }
});

function flash(button, text) {
  const old = button.textContent;
  button.textContent = text;
  setTimeout(() => (button.textContent = old), 1500);
}

start();
