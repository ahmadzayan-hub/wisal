// لغة الواجهة، منفصلة عن لغة المسودة واللهجة. كل نص يُكتب كزوج t(عربي، إنجليزي) عند موقع الاستخدام،
// ولا تُترجم الرسائل الشخصية. اللغة المعلنة مدعومة فقط إذا وُجدت كل النصوص الظاهرة فيها.
export const UI_LANGUAGES = Object.freeze([
  { id: 'ar', label: 'العربية', dir: 'rtl', status: 'reviewed' },
  { id: 'en', label: 'English', dir: 'ltr', status: 'partial' },
]);

export function uiDirection(lang) {
  return (UI_LANGUAGES.find((l) => l.id === lang) || UI_LANGUAGES[0]).dir;
}

export function makeT(lang) {
  const isEn = lang === 'en';
  return (ar, en) => (isEn && en ? en : ar);
}

// أسماء العناصر المعرّفة في core.js بالعربية. الإنجليزية هنا كتابة مستقلة، لا ترجمة حرفية للتعريفات.
export const RELATION_EN = Object.freeze({
  partner_wife: 'My wife', partner_husband: 'My husband', son: 'My son', daughter: 'My daughter',
  mother: 'My mother', father: 'My father', brother: 'My brother', sister: 'My sister',
  group_family: 'Family', group_friends: 'Friends',
});
export const INTENT_EN = Object.freeze({
  apology: 'Apology', congrats: 'Congratulations', comfort: 'Comfort', thanks: 'Thank you',
  longing: 'Missing them', reassure: 'Reassurance', support: 'Encouragement', dua: 'Blessing', reconnect: 'Reconnect',
});
export const REFINE_EN = Object.freeze({ shorter: 'Shorter', longer: 'Longer', romantic: 'Warmer', simpler: 'Simpler' });
export function labelIn(lang, map, id, arabic) {
  return lang === 'en' && map[id] ? map[id] : arabic;
}
export const DIALECT_EN = Object.freeze({
  egyptian: 'Egyptian', gulf: 'Gulf', levantine: 'Levantine', msa: 'Standard Arabic', emirati: 'Emirati (beta)',
});
export const MONTHS_EN = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
