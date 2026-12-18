// محدّد معدّل بسيط في الذاكرة (sliding window) — نفس نمط wisal-cloud-api/lib/wa.js.
// ملاحظة: في serverless ده لكل instance منفصلة — حماية best-effort، مش ضمان صارم.
function makeRateLimiter({ limit = 60, windowMs = 60000 } = {}) {
  const hits = [];
  return function allow(now) {
    const t = typeof now === 'number' ? now : Date.now();
    while (hits.length && t - hits[0] > windowMs) hits.shift();
    if (hits.length >= limit) return false;
    hits.push(t);
    return true;
  };
}

// محدّد معدّل لكل مفتاح (مثلاً لكل جهاز مُرسِل) — عشان جهاز واحد ما يستهلكش
// الحصة العامة كلها. عدد المفاتيح محدود (الأقدم يخرج) فالذاكرة ما تكبرش بلا حد.
// نفس ملاحظة serverless: لكل instance، حماية best-effort.
function makeKeyedRateLimiter({ limit = 20, windowMs = 60000, maxKeys = 5000 } = {}) {
  const buckets = new Map(); // key -> timestamps
  return function allow(key, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const k = String(key);
    const hits = buckets.get(k) || [];
    while (hits.length && t - hits[0] > windowMs) hits.shift();
    if (hits.length >= limit) { buckets.set(k, hits); return false; }
    hits.push(t);
    buckets.delete(k); // إعادة الإدراج بتخلّي المفتاح الأحدث في آخر الترتيب
    buckets.set(k, hits);
    if (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value);
    return true;
  };
}

module.exports = { makeRateLimiter, makeKeyedRateLimiter };
