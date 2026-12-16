// صفحة الحساب: اختيار الاسم والأفتار

const $ = (id) => document.getElementById(id);

let profile = null;     // بيانات اللاعب من قاعدة البيانات
let chosenAvatar = "";  // الأفتار المختار حالياً
let firstTime = false;  // أول مرة يدخل؟ (ما عنده اسم)


async function start() {
  const user = await getUser();
  if (!user) {
    location.replace("../login/");
    return;
  }

  profile = await getMyProfile();
  if (!profile) {
    $("loading").textContent = "صار خطأ في تحميل حسابك. حدّث الصفحة.";
    return;
  }

  firstTime = !profile.username;
  chosenAvatar = profile.avatar;

  // جاي من رابط غرفة وعنده اسم من قبل: رجّعه للغرفة على طول
  if (!firstTime) {
    const next = takeNext();
    if (next) {
      location.replace(next);
      return;
    }
  }

  // أول مرة: نقترح عليه اسمه في الديسكورد
  const meta = user.user_metadata || {};
  const discordName = (meta.custom_claims && meta.custom_claims.global_name) || meta.full_name || meta.name || "";
  $("username").value = profile.username || discordName.slice(0, 20);

  $("title").textContent = firstTime ? "اختر اسمك وأفتارك" : "حسابي";
  $("save-btn").textContent = firstTime ? "يلا نبدأ" : "احفظ";

  renderAvatars();
  renderPreview();

  $("loading").hidden = true;
  $("profile-form").hidden = false;
}


// شبكة الأفتارات: صورة الديسكورد (لو موجودة) + الأفتارات الجاهزة
function renderAvatars() {
  const grid = $("avatar-grid");
  grid.innerHTML = "";

  const options = [];
  if (profile.discord_avatar_url) options.push("discord");
  AVATARS.forEach((a) => options.push(a.id));

  options.forEach((id) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "avatar-choice";
    button.setAttribute("aria-pressed", String(id === chosenAvatar));
    button.setAttribute("aria-label", id === "discord" ? "صورتي في الديسكورد" : "أفتار " + id);
    button.appendChild(avatarElement({ avatar: id, discord_avatar_url: profile.discord_avatar_url }, 56));
    button.addEventListener("click", () => {
      chosenAvatar = id;
      renderAvatars();
      renderPreview();
    });
    grid.appendChild(button);
  });
}


function renderPreview() {
  const holder = $("preview-avatar");
  holder.innerHTML = "";
  holder.appendChild(avatarElement({ avatar: chosenAvatar, discord_avatar_url: profile.discord_avatar_url }, 64));
  $("preview-name").textContent = $("username").value.trim() || "اسمك هنا";
}


$("username").addEventListener("input", renderPreview);


$("profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = $("username").value.trim();
  $("err").textContent = "";

  if (username.length < 2) {
    $("err").textContent = "الاسم لازم يكون حرفين على الأقل.";
    return;
  }

  $("save-btn").disabled = true;
  const { error } = await sb
    .from("profiles")
    .update({ username, avatar: chosenAvatar })
    .eq("id", profile.id);
  $("save-btn").disabled = false;

  if (error) {
    // 23505 = الاسم مستخدم من لاعب ثاني
    $("err").textContent = error.code === "23505"
      ? "هذا الاسم مأخوذ. اختر اسم ثاني."
      : "ما انحفظ. جرّب مرة ثانية.";
    return;
  }

  if (firstTime) {
    location.href = takeNext() || "../";
  } else {
    $("save-btn").textContent = "انحفظ ✓";
    setTimeout(() => ($("save-btn").textContent = "احفظ"), 1500);
  }
});


$("logout-btn").addEventListener("click", signOut);

start();
