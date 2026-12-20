import { makeT, uiDirection } from './lib/i18n.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDb } from './lib/db.js';
import { computeStreak, localISO, todayItems } from './lib/core.js';
import Today from './screens/Today.jsx';
import Compose from './screens/Compose.jsx';
import People from './screens/People.jsx';
import Library from './screens/Library.jsx';
import Settings from './screens/Settings.jsx';
import { Icon } from './ui.jsx';

const TABS = [
  { id: 'today', ar: 'اليوم', en: 'Today', icon: 'sun' },
  { id: 'compose', ar: 'اكتب', en: 'Write', icon: 'pen' },
  { id: 'people', ar: 'الأشخاص', en: 'People', icon: 'users' },
  { id: 'library', ar: 'المحفوظات', en: 'Saved', icon: 'star' },
  { id: 'settings', ar: 'الإعدادات', en: 'Settings', icon: 'sliders' },
];

function safeStorage() {
  try { const s = window.localStorage; s.setItem('wisal.probe', '1'); s.removeItem('wisal.probe'); return { storage: s, persistent: true }; }
  catch (e) {
    const m = new Map();
    return { persistent: false, storage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } };
  }
}

// نص مُشارَك من تطبيق آخر (مثل واتساب) إلى وصال عبر قائمة المشاركة. يُقرأ مرة واحدة ثم يُمسح من العنوان.
function readShared() {
  try {
    const q = new URLSearchParams(window.location.search);
    const text = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
    if (text) window.history.replaceState(null, '', window.location.pathname);
    return text.slice(0, 1500);
  } catch (e) { return ''; }
}

export default function App() {
  const { db, persistent } = useMemo(() => { const s = safeStorage(); return { db: createDb(s.storage), persistent: s.persistent }; }, []);
  const [settings, setSettingsState] = useState(() => db.getSettings());
  const [people, setPeopleState] = useState(() => db.getPeople());
  const [store, setStore] = useState(() => db.getStore());
  const [occasions, setOccasionsState] = useState(() => db.getOccasions());
  const [shared] = useState(readShared);
  // نفتح على «اليوم» إن كان فيه ما ينتظر، وإلا على الكتابة مباشرة. النص المشارَك يفتح الرد.
  const [tab, setTab] = useState(() => (!shared && todayItems({ people: db.getPeople(), occasions: db.getOccasions(), settings: db.getSettings(), lastContacted: db.getStore().lastContacted, todayISO: localISO() }).length ? 'today' : 'compose'));
  const [seed, setSeed] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(0);

  const notify = useCallback((message) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const app = useMemo(() => ({
    db, notify,
    setSettings: (patch) => setSettingsState(db.setSettings(patch)),
    setPeople: (list) => setPeopleState(db.setPeople(list)),
    setOccasions: (list) => setOccasionsState(db.setOccasions(list)),
    refreshStore: () => setStore(db.getStore()),
    reloadAll: () => { setSettingsState(db.getSettings()); setPeopleState(db.getPeople()); setOccasionsState(db.getOccasions()); setStore(db.getStore()); },
    go: setTab,
    // فتح شاشة الكتابة لشخص وسياق محددين (من شاشة «اليوم»).
    compose: (s) => { setSeed({ ...s, n: Date.now() }); setTab('compose'); },
  }), [db, notify]);

  const streak = computeStreak(store.feedback.map((f) => f.date), localISO());
  const uiLang = settings.uiLanguage === 'en' ? 'en' : 'ar';
  const t = makeT(uiLang);
  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiDirection(uiLang);
  }, [uiLang]);

  const props = { app, settings, people, store, occasions, shared, seed, t };

  return (
    <div className="shell">
      <header className="top">
        <img src="/app/icon.svg" alt="" width="34" height="34" />
        <h1>وصال</h1>
        {streak > 0 ? <span className="streak" title="أيام متتالية فيها رسالة">🔥 {streak}</span> : null}
      </header>
      {!persistent ? <p className="banner warn" role="status">المتصفح يمنع التخزين في هذا الوضع. بياناتك ستضيع عند إغلاق الصفحة.</p> : null}
      <main className="content">
        {/* شاشة الكتابة تبقى محمّلة حتى لا تضيع الاقتراحات عند زيارة تبويب آخر. */}
        <div className="pane" hidden={tab !== 'compose'}><Compose {...props} /></div>
        {tab === 'today' ? <Today {...props} /> : null}
        {tab === 'people' ? <People {...props} /> : null}
        {tab === 'library' ? <Library {...props} /> : null}
        {tab === 'settings' ? <Settings {...props} /> : null}
      </main>
      <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">{toast}</div>
      <nav className="tabs" aria-label={t('التنقل الرئيسي', 'Main navigation')}>
        {TABS.map((t2) => (
          <button key={t2.id} type="button" className={tab === t2.id ? 'on' : ''} aria-current={tab === t2.id ? 'page' : undefined} onClick={() => setTab(t2.id)}>
            <Icon name={t2.icon} />{t(t2.ar, t2.en)}
          </button>
        ))}
      </nav>
    </div>
  );
}
