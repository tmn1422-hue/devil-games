// "عامل الخدمة": يخلي الموقع قابل للتثبيت، ويحفظ نسخة منه عشان يفتح حتى لو النت ضعيف.
// الطريقة: نجيب أحدث نسخة من النت أول، وإذا ما فيه نت نستخدم النسخة المحفوظة.

const CACHE = "devil-games-v5";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  // ملفات موقعنا بس. طلبات Supabase (الحسابات والبيانات) ما نحفظها أبداً
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        // الفيديو والصوت ينطلبون على أجزاء (206)، والأجزاء ما تنحفظ
        if (response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
