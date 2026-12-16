// ===== الحسابات: الاتصال بـ Supabase والدخول بالديسكورد =====
// هذا الملف تستخدمه كل الصفحات اللي تحتاج تعرف مين اللاعب.
// لازم يجي بعد سكربت مكتبة supabase في الصفحة.

// رابط المشروع والمفتاح العام. المفتاح هذا مصمم يكون في الموقع ومو سري،
// والحماية الحقيقية في قواعد قاعدة البيانات (RLS).
const SUPABASE_URL = "https://ftgiqpdhmtvgmmmvjyrl.supabase.co";
const SUPABASE_KEY = "sb_publishable_W6EeszKvY32j6Eo0fr7Wcg_eWzADAMe";

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// جذر الموقع (عشان الروابط تشتغل من أي صفحة، وبعدين لما نرفعه أونلاين)
const SITE_ROOT = new URL("../", document.currentScript.src).href;

// ===== الأفتارات الجاهزة =====
// لو أضفت أفتار جديد هنا يطلع للاعبين على طول. الـ id لازم حروف إنجليزية صغيرة.
const AVATARS = [
  { id: "devil",    emoji: "😈", bg: "#9479FF" },
  { id: "ogre",     emoji: "👹", bg: "#FF5A4C" },
  { id: "skull",    emoji: "💀", bg: "#FFD43B" },
  { id: "fire",     emoji: "🔥", bg: "#17141F" },
  { id: "wolf",     emoji: "🐺", bg: "#8FD3FF" },
  { id: "scorpion", emoji: "🦂", bg: "#FFB86B" },
  { id: "snake",    emoji: "🐍", bg: "#1FBF74" },
  { id: "eagle",    emoji: "🦅", bg: "#E6DEFF" },
  { id: "crown",    emoji: "👑", bg: "#FFF1B8" },
  { id: "swords",   emoji: "⚔️", bg: "#F4EEE2" },
  { id: "ghost",    emoji: "👻", bg: "#B8F0D2" },
  { id: "alien",    emoji: "👽", bg: "#FFC2E0" },
];


// ترجع عنصر الأفتار (دائرة) للاعب
function avatarElement(profile, size = 48) {
  const el = document.createElement("span");
  el.className = "avatar";
  el.style.setProperty("--size", size + "px");

  const preset = AVATARS.find((a) => a.id === profile.avatar);
  if (preset) {
    el.textContent = preset.emoji;
    el.style.background = preset.bg;
  } else if (profile.discord_avatar_url) {
    const img = document.createElement("img");
    img.src = profile.discord_avatar_url;
    img.alt = "";
    el.appendChild(img);
  } else {
    el.textContent = "😈";
    el.style.background = AVATARS[0].bg;
  }
  return el;
}


// اللاعب الحالي (أو null لو ما سجل دخول)
async function getUser() {
  const { data } = await sb.auth.getSession();
  return data.session ? data.session.user : null;
}


// صف اللاعب من جدول profiles
async function getMyProfile() {
  const user = await getUser();
  if (!user) return null;
  const { data, error } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (error) {
    console.error(error);
    return null;
  }
  return data;
}


// ===== "ارجع لي بعد الدخول" =====
// لو أحد فتح رابط غرفة وهو مو مسجل، نحفظ الرابط ونرجّعه له بعد الدخول.
function rememberNext(url) {
  try {
    if (new URL(url).origin === location.origin) localStorage.setItem("dg:next", url);
  } catch (e) {}
}
function takeNext() {
  const url = localStorage.getItem("dg:next");
  localStorage.removeItem("dg:next");
  return url;
}

// يتأكد إن اللاعب داخل وعنده اسم، وإلا يوديه يسجل. يرجع صفه من profiles
async function requirePlayer() {
  const profile = await getMyProfile();
  if (!profile || !profile.username) {
    rememberNext(location.href);
    location.replace(SITE_ROOT + (profile ? "profile/" : "login/"));
    return null;
  }
  return profile;
}

// رسائل أخطاء دوال الغرف بالعربي
function roomErrorText(error) {
  const msg = (error && error.message) || "";
  if (msg.includes("room_not_found")) return "ما فيه غرفة بهذا الرمز. تأكد منه.";
  if (msg.includes("room_started")) return "التحدي في هذي الغرفة بدأ خلاص.";
  if (msg.includes("room_full")) return "الغرفة مليانة.";
  if (msg.includes("not_host")) return "المضيف بس يقدر يبدأ التحدي.";
  if (msg.includes("no_name")) return "اختر اسمك أول.";
  return "صار خطأ. جرّب مرة ثانية.";
}


// الدخول بالديسكورد. بعدها يرجع اللاعب لصفحة الحساب
function signInWithDiscord() {
  return sb.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: SITE_ROOT + "profile/" },
  });
}


async function signOut() {
  await sb.auth.signOut();
  location.href = SITE_ROOT;
}
