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
