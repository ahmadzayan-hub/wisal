// تخزين محلي على الجهاز فقط (localStorage). لا خادم ولا مزامنة.
export const DEFAULT_SETTINGS = Object.freeze({
  myName: '', messageLength: 'short', emoji: true, humor: false,
  uiLanguage: 'ar', aiConsent: false, groqEnabled: false, groqKey: '', model: 'openai/gpt-oss-20b',
  multiEnabled: false, openaiKey: '', openaiModel: '', anthropicKey: '', anthropicModel: 'claude-opus-5-5',
  geminiKey: '', geminiModel: '', selectedRecipientId: '', guideDismissed: false,
  // المناسبات العامة في شاشة «اليوم». الجمعة مقفولة افتراضياً لأنها أسبوعية.
  calRamadan: true, calFitr: true, calAdha: true, calMothers: true, calFriday: false,
});
export const EMPTY_STORE = Object.freeze({ styleExamples: [], themeWeights: {}, feedback: [], favorites: [], lastContacted: {} });
const KEYS = { settings: 'wisal.settings', people: 'wisal.people', store: 'wisal.store', occasions: 'wisal.occasions' };
const MAX_EXAMPLES_PER_PERSON = 30;
const MAX_FEEDBACK = 500;

export function createDb(storage) {
  const read = (key, def) => {
    try { const v = JSON.parse(storage.getItem(key)); return v == null ? def : v; } catch (e) { return def; }
  };
  const write = (key, value) => {
    try { storage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  };
  const getStore = () => {
    const s = read(KEYS.store, {});
    return {
      styleExamples: Array.isArray(s.styleExamples) ? s.styleExamples : [],
      themeWeights: s.themeWeights && typeof s.themeWeights === 'object' ? s.themeWeights : {},
      feedback: Array.isArray(s.feedback) ? s.feedback : [],
      favorites: Array.isArray(s.favorites) ? s.favorites : [],
      lastContacted: s.lastContacted && typeof s.lastContacted === 'object' ? s.lastContacted : {},
    };
  };
  const db = {
    getSettings: () => ({ ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) }),
    setSettings(patch) { const s = { ...db.getSettings(), ...(patch || {}) }; write(KEYS.settings, s); return s; },
    getPeople: () => { const p = read(KEYS.people, []); return Array.isArray(p) ? p : []; },
    setPeople(list) { write(KEYS.people, Array.isArray(list) ? list : []); return db.getPeople(); },
    getStore,
    getOccasions: () => { const o = read(KEYS.occasions, []); return Array.isArray(o) ? o.filter((x) => x && typeof x.id === 'string') : []; },
    setOccasions(list) { write(KEYS.occasions, Array.isArray(list) ? list : []); return db.getOccasions(); },
    // تسجيل رسالة استُخدمت فعلاً: سجل + مثال أسلوب + ترجيح الموضوع + آخر تواصل.
    recordUse({ text, theme, recipientId, date }) {
      const s = getStore();
      const clean = String(text || '').trim();
      if (!clean) return s;
      const last = s.feedback[s.feedback.length - 1];
      const repeat = last && last.finalText === clean && last.date === date && last.recipientId === (recipientId || '');
      if (!repeat) {
        s.feedback.push({ date, finalText: clean, theme: theme || '', recipientId: recipientId || '' });
        if (s.feedback.length > MAX_FEEDBACK) s.feedback = s.feedback.slice(-MAX_FEEDBACK);
        s.styleExamples.push({ text: clean, theme: theme || null, recipientId: recipientId || '' });
        const mine = s.styleExamples.filter((e) => e.recipientId === (recipientId || ''));
        if (mine.length > MAX_EXAMPLES_PER_PERSON) {
          let drop = mine.length - MAX_EXAMPLES_PER_PERSON;
          s.styleExamples = s.styleExamples.filter((e) => !(e.recipientId === (recipientId || '') && drop-- > 0));
        }
        if (theme) s.themeWeights[theme] = Math.max(0.2, Math.min(5, (s.themeWeights[theme] || 1) + 0.25));
      }
      if (recipientId) s.lastContacted[recipientId] = date;
      write(KEYS.store, s);
      return s;
    },
    // تواصل خارج التطبيق (اتصال أو زيارة): يحدّث «آخر تواصل» بدون تسجيل رسالة.
    markContacted(recipientId, date) {
      const s = getStore();
      if (recipientId) s.lastContacted[recipientId] = date;
      write(KEYS.store, s); return s;
    },
    toggleFavorite(text) {
      const s = getStore(); const i = s.favorites.indexOf(text);
      if (i >= 0) s.favorites.splice(i, 1); else s.favorites.push(text);
      write(KEYS.store, s); return s;
    },
    deleteHistory(index) {
      const s = getStore();
      if (index >= 0 && index < s.feedback.length) s.feedback.splice(index, 1);
      write(KEYS.store, s); return s;
    },
    // حذف شخص يحذف كل ما اشتُقّ من رسائله: أمثلة الأسلوب والتغذية الراجعة، وأي مفضّلة كانت نص رسالة له.
    removePersonData(recipientId) {
      const s = getStore();
      const id = recipientId || '';
      const texts = new Set(s.feedback.filter((f) => f.recipientId === id).map((f) => f.finalText));
      s.styleExamples = s.styleExamples.filter((e) => e.recipientId !== id);
      s.feedback = s.feedback.filter((f) => f.recipientId !== id);
      s.favorites = s.favorites.filter((t) => !texts.has(t));
      delete s.lastContacted[id];
      write(KEYS.store, s); return s;
    },
    // نسخة احتياطية بدون مفاتيح: المفاتيح لا تغادر الجهاز داخل ملف.
    exportData() {
      const { groqKey, openaiKey, anthropicKey, geminiKey, ...settings } = db.getSettings();
      return { app: 'wisal', version: 1, settings, people: db.getPeople(), occasions: db.getOccasions(), store: getStore() };
    },
    importData(data) {
      if (!data || data.app !== 'wisal' || typeof data !== 'object') return false;
      // نجهّز كل جزء أولاً ثم نكتب: نسخة تالفة لا تترك حالة نصف مستعادة.
      const people = Array.isArray(data.people) ? data.people.filter((p) => p && typeof p.id === 'string') : null;
      const occasions = Array.isArray(data.occasions) ? data.occasions.filter((o) => o && typeof o.id === 'string' && typeof o.title === 'string') : null;
      const storeIn = data.store && typeof data.store === 'object' ? data.store : null;
      const store = storeIn ? {
        styleExamples: Array.isArray(storeIn.styleExamples) ? storeIn.styleExamples : [],
        themeWeights: storeIn.themeWeights && typeof storeIn.themeWeights === 'object' ? storeIn.themeWeights : {},
        feedback: Array.isArray(storeIn.feedback) ? storeIn.feedback : [],
        favorites: Array.isArray(storeIn.favorites) ? storeIn.favorites : [],
        lastContacted: storeIn.lastContacted && typeof storeIn.lastContacted === 'object' ? storeIn.lastContacted : {},
      } : null;
      const { groqKey, openaiKey, anthropicKey, geminiKey, ...incoming } = data.settings || {};
      // الاستعادة لا تنقل موافقة ولا تفعيل مزوّد: يبدأ الإعداد من جديد بعد الاستعادة.
      const { aiConsent, groqEnabled, multiEnabled, ...safe } = incoming;
      const allowed = Object.fromEntries(Object.entries(safe).filter(([k]) => k in DEFAULT_SETTINGS));
      db.setSettings(allowed);
      if (people) db.setPeople(people);
      if (occasions) db.setOccasions(occasions);
      if (store) write(KEYS.store, store);
      return true;
    },
    clearAll() {
      Object.values(KEYS).forEach((k) => { try { storage.removeItem(k); } catch (e) { /* ignore */ } });
      try { storage.removeItem('wisal.usage'); } catch (e) { /* ignore */ }
    },
  };
  return db;
}
