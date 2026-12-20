import { useEffect, useRef, useState } from 'react';
import { catalog } from '../lib/groq.js';
import { loadRouter, hasProvider, testProvider, readUsage, usageSummary, clearUsage } from '../lib/llm.js';
import { Field, Toggle, Chip } from '../ui.jsx';
import { UI_LANGUAGES } from '../lib/i18n.js';

// قياس محلي لمرحلة التجربة: عدد الاستدعاءات ومتوسط الرموز. أرقام فقط، ولا يُحفظ أي نص.
function UsageReadout() {
  const [tick, setTick] = useState(0);
  const sum = usageSummary(readUsage());
  if (!sum.calls) return <p className="field-hint">لا توجد استدعاءات مسجّلة بعد.</p>;
  return (
    <div className="field-hint">
      <p>استدعاءات مسجّلة: {sum.calls}. متوسط الرموز: {sum.avgPromptTokens} مدخلات و{sum.avgCompletionTokens} مخرجات. متوسط الزمن: {sum.avgMs} ms.</p>
      <button type="button" className="ghost" onClick={() => { clearUsage(); setTick(tick + 1); }}>مسح القياس</button>
    </div>
  );
}

function KeyField({ label, value, onChange }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <span className="key-row">
        <input type={show ? 'text' : 'password'} dir="ltr" value={value} onChange={(e) => onChange(e.target.value.trim())}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <button type="button" className="btn" onClick={() => setShow((v) => !v)}>{show ? 'إخفاء' : 'إظهار'}</button>
      </span>
    </Field>
  );
}
const ModelField = ({ label, value, onChange, href }) => (
  <Field label={label} hint={href ? <a href={href} target="_blank" rel="noopener noreferrer">صفحة النماذج الرسمية</a> : 'اكتب اسم النموذج كما يظهر في حسابك.'}>
    <input type="text" dir="ltr" value={value} onChange={(e) => onChange(e.target.value.trim())} autoComplete="off" autoCapitalize="off" spellCheck={false} />
  </Field>
);

export default function Settings({ app, settings, t = (ar) => ar }) {
  const fileRef = useRef(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const set = app.setSettings;
  // روابط صفحات النماذج تأتي من نفس ملف المسار المتعدد، ويُحمَّل عند تفعيله فقط.
  const [docs, setDocs] = useState({});
  useEffect(() => {
    if (!settings.multiEnabled) return undefined;
    let alive = true;
    loadRouter().then((m) => { if (alive) setDocs(m.docs); }).catch(() => {});
    return () => { alive = false; };
  }, [settings.multiEnabled]);

  const [probe, setProbe] = useState({ state: 'idle', message: '' });
  const probeAbort = useRef(null);
  useEffect(() => () => probeAbort.current?.abort(), []);
  async function runProbe() {
    probeAbort.current?.abort();
    const controller = new AbortController(); probeAbort.current = controller;
    setProbe({ state: 'busy', message: '' });
    try {
      await testProvider(settings, controller.signal);
      if (!controller.signal.aborted) setProbe({ state: 'ok', message: 'المفتاح يعمل. الرسائل ستُكتب بالذكاء الاصطناعي.' });
    } catch (e) {
      if (!controller.signal.aborted) setProbe({ state: 'bad', message: e.message || 'تعذّر الاختبار.' });
    }
  }
  const probeUi = hasProvider(settings) ? (
    <>
      <button type="button" className="btn" onClick={runProbe} disabled={probe.state === 'busy'}>
        {probe.state === 'busy' ? 'جارٍ الاختبار…' : 'اختبار المفتاح'}
      </button>
      {probe.message ? <p className={'banner' + (probe.state === 'bad' ? ' warn' : ' good')} role="status">{probe.message}</p> : null}
    </>
  ) : null;

  function exportData() {
    const blob = new Blob([JSON.stringify(app.db.exportData(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'wisal-backup.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importData(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const ok = app.db.importData(JSON.parse(await file.text()));
      if (ok) { app.reloadAll(); app.notify('تم الاستيراد'); } else app.notify('الملف ليس نسخة احتياطية من وصال.');
    } catch (err) { app.notify('تعذّرت قراءة الملف.'); }
  }
  function clearAll() { app.db.clearAll(); app.reloadAll(); setConfirmClear(false); app.notify('تم مسح كل البيانات'); }

  return (
    <>
      <section className="group">
        <h2 className="group-title">{t('لغة الواجهة', 'Interface language')}</h2>
        <Field label={t('لغة الواجهة', 'Interface language')} hint={t('تغيّر أزرار التطبيق والتنقل. لغة المسودة واللهجة تُحدد لكل شخص على حدة.', 'Changes buttons and navigation. Draft language and dialect are set per person.')}>
          <select value={settings.uiLanguage || 'ar'} onChange={(e) => set({ uiLanguage: e.target.value })}>
            {UI_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}{l.status === 'partial' ? ' (جزئي / partial)' : ''}</option>)}
          </select>
        </Field>
        {settings.uiLanguage === 'en' ? <p className="banner">{t('', 'The English interface is partial. Most screens still show Arabic text until they are translated and reviewed.')}</p> : null}
      </section>

      <section className="group">
        <h2 className="group-title">الرسائل</h2>
        <Field label="اسمك (اختياري)"><input type="text" value={settings.myName} onChange={(e) => set({ myName: e.target.value })} maxLength={60} dir="auto" autoComplete="off" /></Field>
        <span className="field-label">طول الرسالة</span>
        <div className="chips">
          <Chip active={settings.messageLength !== 'medium'} onClick={() => set({ messageLength: 'short' })}>قصيرة</Chip>
          <Chip active={settings.messageLength === 'medium'} onClick={() => set({ messageLength: 'medium' })}>متوسطة</Chip>
        </div>
        <Toggle label="إيموجي" checked={settings.emoji} onChange={(v) => set({ emoji: v })} />
        <Toggle label="لمسة دعابة خفيفة" checked={settings.humor} onChange={(v) => set({ humor: v })} />
      </section>

      <section className="group">
        <h2 className="group-title">الذكاء الاصطناعي</h2>
        <p className="muted">اختياري ومقفول افتراضياً. عند التفعيل يُرسل نص الطلب (الاسم والملاحظات والسياق وأمثلة أسلوبك) من جهازك مباشرة إلى المزوّد الذي تختاره، والتكلفة على حسابك لديه.</p>
        <p className="banner warn">المفاتيح تُحفظ في متصفح هذا الجهاز فقط ولا تدخل النسخة الاحتياطية. لا تستخدم جهازاً مشتركاً، واستخدم مفتاحاً بحد إنفاق.</p>

        <Toggle label="أوافق على إرسال نص الرسالة المُلصقة إلى المزوّد الذي أختاره" hint="بدون هذه الموافقة لا يُرسل أي نص إلى أي مزوّد."
          checked={!!settings.aiConsent}
          onChange={(v) => set(v ? { aiConsent: true } : { aiConsent: false, groqEnabled: false, multiEnabled: false })} />
        <Toggle label="Groq" hint={settings.aiConsent ? 'مسار واحد سريع.' : 'فعّل الموافقة أولاً.'} checked={settings.groqEnabled && !settings.multiEnabled}
          onChange={(v) => { if (!settings.aiConsent) return; set(v ? { groqEnabled: true, multiEnabled: false } : { groqEnabled: false }); }} />
        {settings.groqEnabled && !settings.multiEnabled ? (
          <div className="sub">
            <KeyField label="مفتاح Groq" value={settings.groqKey} onChange={(v) => set({ groqKey: v })} />
            <Field label="النموذج" hint={'قائمة معتمدة بتاريخ ' + catalog.reviewed}>
              <select value={settings.model} onChange={(e) => set({ model: e.target.value })}>
                {catalog.models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <p className="field-hint">لا تملك مفتاحاً؟ <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">أنشئه من صفحة المفاتيح في Groq</a>.</p>
            {probeUi}
            <UsageReadout />
          </div>
        ) : null}

        <details className="adv" open={settings.multiEnabled}>
          <summary>متقدم: التوليد المتعدد</summary>
        <Toggle label="التوليد المتعدد" hint="OpenAI و Claude يكتبان، ثم Gemini يختار ويعدّل. ثلاثة حسابات وثلاث تكاليف."
          checked={settings.multiEnabled} onChange={(v) => set({ multiEnabled: v })} />
        {settings.multiEnabled ? (
          <div className="sub">
            <p className="muted">يكفي كاتب واحد (OpenAI أو Claude). بدون Gemini تُعرض أول مسودة كما هي.</p>
            <KeyField label="مفتاح OpenAI" value={settings.openaiKey} onChange={(v) => set({ openaiKey: v })} />
            <ModelField label="نموذج OpenAI" value={settings.openaiModel} onChange={(v) => set({ openaiModel: v })} href={docs.openai} />
            <KeyField label="مفتاح Claude (Anthropic)" value={settings.anthropicKey} onChange={(v) => set({ anthropicKey: v })} />
            <ModelField label="نموذج Claude" value={settings.anthropicModel} onChange={(v) => set({ anthropicModel: v })} href={docs.anthropic} />
            <KeyField label="مفتاح Gemini" value={settings.geminiKey} onChange={(v) => set({ geminiKey: v })} />
            <ModelField label="نموذج Gemini" value={settings.geminiModel} onChange={(v) => set({ geminiModel: v })} href={docs.gemini} />
            {probeUi}
          </div>
        ) : null}
        </details>
      </section>

      <section className="group">
        <h2 className="group-title">بياناتك</h2>
        <p className="muted">كل شيء محفوظ على هذا الجهاز. مسح بيانات المتصفح يحذفه، فاحتفظ بنسخة احتياطية.</p>
        <div className="row">
          <button type="button" className="btn grow" onClick={exportData}>تصدير نسخة احتياطية</button>
          <button type="button" className="btn grow" onClick={() => fileRef.current && fileRef.current.click()}>استيراد</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importData} />
        </div>
        {confirmClear
          ? <div className="row"><button type="button" className="btn danger grow" onClick={clearAll}>تأكيد مسح كل شيء</button><button type="button" className="btn" onClick={() => setConfirmClear(false)}>تراجع</button></div>
          : <button type="button" className="link danger" onClick={() => setConfirmClear(true)}>مسح كل البيانات والمفاتيح من هذا الجهاز</button>}
      </section>
      <p className="meta center">
        <a href="/privacy">الخصوصية</a> · <a href="/ai-principles">مبادئ الذكاء الاصطناعي</a> · <a href="/">موقع وصال</a>
      </p>
    </>
  );
}
