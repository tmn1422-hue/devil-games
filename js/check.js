// تصحيح أجوبة الصور. يستخدمه تحدي الصور والغرف.
// لو غيّرت القواعد هنا، غيّرها في supabase/003_play.sql وشغّل tools/build-items.pl من جديد.

const isCorrect = (() => {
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

  return isCorrect;
})();
