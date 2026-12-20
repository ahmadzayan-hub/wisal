import { useEffect, useRef, useState } from 'react';
import { catalog } from '../lib/groq.js';
import { loadRouter, hasProvider, testProvider, readUsage, usageSummary, clearUsage } from '../lib/llm.js';
import { Field, Toggle, Chip } from '../ui.jsx';
import { UI_LANGUAGES } from '../lib/i18n.js';

// قياس محلي لمرحلة التجربة: عدد الاستدعاءات ومتوسط الرموز. أرقام فقط، ولا يُحفظ أي نص.
function UsageReadout({ t }) {
  const [tick, setTick] = useState(0);
  const sum = usageSummary(readUsage());
  if (!sum.calls) return <p className="field-hint">{t('لا توجد استدعاءات مسجّلة بعد.', 'No calls recorded yet.')}</p>;
  return (
    <div className="field-hint">
      <p>{t(
        `استدعاءات مسجّلة: ${sum.calls}. متوسط الرموز: ${sum.avgPromptTokens} مدخلات و${sum.avgCompletionTokens} مخرجات. متوسط الزمن: ${sum.avgMs} ms.`,
        `Calls recorded: ${sum.calls}. Average tokens: ${sum.avgPromptTokens} input and ${sum.avgCompletionTokens} output. Average time: ${sum.avgMs} ms.`)}</p>
      <button type="button" className="ghost" onClick={() => { clearUsage(); setTick(tick + 1); }}>{t('مسح القياس', 'Clear usage data')}</button>
    </div>
  );
}

function KeyField({ label, value, onChange, t }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <span className="key-row">
        <input type={show ? 'text' : 'password'} dir="ltr" value={value} onChange={(e) => onChange(e.target.value.trim())}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <button type="button" className="btn" onClick={() => setShow((v) => !v)}>{show ? t('إخفاء', 'Hide') : t('إظهار', 'Show')}</button>
      </span>
    </Field>
  );
}
const ModelField = ({ label, value, onChange, href, t }) => (
  <Field label={label} hint={href ? <a href={href} target="_blank" rel="noopener noreferrer">{t('صفحة النماذج الرسمية', 'Official model page')}</a> : t('اكتب اسم النموذج كما يظهر في حسابك.', 'Type the model name as it appears in your account.')}>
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
      if (!controller.signal.aborted) setProbe({ state: 'ok', message: t('المفتاح يعمل. الرسائل ستُكتب بالذكاء الاصطناعي.', 'The key works. Messages will be written with AI.') });
    } catch (e) {
      if (!controller.signal.aborted) setProbe({ state: 'bad', message: e.message || t('تعذّر الاختبار.', 'The test could not run.') });
    }
  }
  const probeUi = hasProvider(settings) ? (
    <>
      <button type="button" className="btn" onClick={runProbe} disabled={probe.state === 'busy'}>
        {probe.state === 'busy' ? t('جارٍ الاختبار…', 'Testing…') : t('اختبار المفتاح', 'Test key')}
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
      if (ok) { app.reloadAll(); app.notify(t('تم الاستيراد', 'Imported')); } else app.notify(t('الملف ليس نسخة احتياطية من وصال.', 'This file is not a Wisal backup.'));
    } catch (err) { app.notify(t('تعذّرت قراءة الملف.', 'The file could not be read.')); }
  }
  function clearAll() { app.db.clearAll(); app.reloadAll(); setConfirmClear(false); app.notify(t('تم مسح كل البيانات', 'All data was cleared.')); }

  return (
    <>
      <section className="group">
        <h2 className="group-title">{t('لغة الواجهة', 'Interface language')}</h2>
        <Field label={t('لغة الواجهة', 'Interface language')} hint={t('تغيّر أزرار التطبيق والتنقل. لغة المسودة واللهجة تُحدد لكل شخص على حدة.', 'Changes buttons and navigation. Draft language and dialect are set per person.')}>
          <select value={settings.uiLanguage || 'ar'} onChange={(e) => set({ uiLanguage: e.target.value })}>
            {UI_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}{l.status === 'partial' ? t(' (جزئي)', ' (partial)') : ''}</option>)}
          </select>
        </Field>
        {settings.uiLanguage === 'en' ? <p className="banner">{t('', 'English covers the main screens and Settings. Native review is still pending, so some wording may change.')}</p> : null}
      </section>

      <section className="group">
        <h2 className="group-title">{t('الرسائل', 'Messages')}</h2>
        <Field label={t('اسمك (اختياري)', 'Your name (optional)')}><input type="text" value={settings.myName} onChange={(e) => set({ myName: e.target.value })} maxLength={60} dir="auto" autoComplete="off" /></Field>
        <span className="field-label">{t('طول الرسالة', 'Message length')}</span>
        <div className="chips">
          <Chip active={settings.messageLength !== 'medium'} onClick={() => set({ messageLength: 'short' })}>{t('قصيرة', 'Short')}</Chip>
          <Chip active={settings.messageLength === 'medium'} onClick={() => set({ messageLength: 'medium' })}>{t('متوسطة', 'Medium')}</Chip>
        </div>
        <Toggle label={t('إيموجي', 'Emoji')} checked={settings.emoji} onChange={(v) => set({ emoji: v })} />
        <Toggle label={t('لمسة دعابة خفيفة', 'A light touch of humour')} checked={settings.humor} onChange={(v) => set({ humor: v })} />
      </section>

      <section className="group">
        <h2 className="group-title">{t('الذكاء الاصطناعي', 'AI')}</h2>
        <p className="muted">{t('اختياري ومقفول افتراضياً. عند التفعيل يُرسل نص الطلب (الاسم والملاحظات والسياق وأمثلة أسلوبك) من جهازك مباشرة إلى المزوّد الذي تختاره، والتكلفة على حسابك لديه.', 'Optional and off by default. When on, the request text (name, notes, context and your style examples) is sent from this device directly to the provider you choose, and the cost is charged to your account with that provider.')}</p>
        <p className="banner warn">{t('المفاتيح تُحفظ في متصفح هذا الجهاز فقط ولا تدخل النسخة الاحتياطية. لا تستخدم جهازاً مشتركاً، واستخدم مفتاحاً بحد إنفاق.', 'Keys are saved only in this device’s browser and are not included in the backup. Do not use a shared device, and use a key with a spending limit.')}</p>

        <Toggle label={t('أوافق على إرسال نص الرسالة المُلصقة إلى المزوّد الذي أختاره', 'I agree to send the pasted message text to the provider I choose')} hint={t('بدون هذه الموافقة لا يُرسل أي نص إلى أي مزوّد.', 'Without this consent, no text is sent to any provider.')}
          checked={!!settings.aiConsent}
          onChange={(v) => set(v ? { aiConsent: true } : { aiConsent: false, groqEnabled: false, multiEnabled: false })} />
        <Toggle label="Groq" hint={settings.aiConsent ? t('مسار واحد سريع.', 'One fast route.') : t('فعّل الموافقة أولاً.', 'Turn on consent first.')} checked={settings.groqEnabled && !settings.multiEnabled}
          onChange={(v) => { if (!settings.aiConsent) return; set(v ? { groqEnabled: true, multiEnabled: false } : { groqEnabled: false }); }} />
        {settings.groqEnabled && !settings.multiEnabled ? (
          <div className="sub">
            <KeyField label={t('مفتاح Groq', 'Groq key')} value={settings.groqKey} onChange={(v) => set({ groqKey: v })} t={t} />
            <Field label={t('النموذج', 'Model')} hint={t('قائمة معتمدة بتاريخ ', 'Approved list dated ') + catalog.reviewed}>
              <select value={settings.model} onChange={(e) => set({ model: e.target.value })}>
                {catalog.models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <p className="field-hint">{t('لا تملك مفتاحاً؟ ', 'No key yet? ')}<a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">{t('أنشئه من صفحة المفاتيح في Groq', 'Create one on the Groq keys page')}</a>.</p>
            {probeUi}
            <UsageReadout t={t} />
          </div>
        ) : null}

        <details className="adv" open={settings.multiEnabled}>
          <summary>{t('متقدم: التوليد المتعدد', 'Advanced: multi-provider generation')}</summary>
        <Toggle label={t('التوليد المتعدد', 'Multi-provider generation')} hint={t('OpenAI و Claude يكتبان، ثم Gemini يختار ويعدّل. ثلاثة حسابات وثلاث تكاليف.', 'OpenAI and Claude write, then Gemini picks and edits. Three accounts, three costs.')}
          checked={settings.multiEnabled} onChange={(v) => set({ multiEnabled: v })} />
        {settings.multiEnabled ? (
          <div className="sub">
            <p className="muted">{t('يكفي كاتب واحد (OpenAI أو Claude). بدون Gemini تُعرض أول مسودة كما هي.', 'One writer is enough (OpenAI or Claude). Without Gemini, the first draft is shown as it is.')}</p>
            <KeyField label={t('مفتاح OpenAI', 'OpenAI key')} value={settings.openaiKey} onChange={(v) => set({ openaiKey: v })} t={t} />
            <ModelField label={t('نموذج OpenAI', 'OpenAI model')} value={settings.openaiModel} onChange={(v) => set({ openaiModel: v })} href={docs.openai} t={t} />
            <KeyField label={t('مفتاح Claude (Anthropic)', 'Claude (Anthropic) key')} value={settings.anthropicKey} onChange={(v) => set({ anthropicKey: v })} t={t} />
            <ModelField label={t('نموذج Claude', 'Claude model')} value={settings.anthropicModel} onChange={(v) => set({ anthropicModel: v })} href={docs.anthropic} t={t} />
            <KeyField label={t('مفتاح Gemini', 'Gemini key')} value={settings.geminiKey} onChange={(v) => set({ geminiKey: v })} t={t} />
            <ModelField label={t('نموذج Gemini', 'Gemini model')} value={settings.geminiModel} onChange={(v) => set({ geminiModel: v })} href={docs.gemini} t={t} />
            {probeUi}
          </div>
        ) : null}
        </details>
      </section>

      <section className="group">
        <h2 className="group-title">{t('بياناتك', 'Your data')}</h2>
        <p className="muted">{t('كل شيء محفوظ على هذا الجهاز. مسح بيانات المتصفح يحذفه، فاحتفظ بنسخة احتياطية.', 'Everything is stored on this device. Clearing browser data deletes it, so keep a backup.')}</p>
        <div className="row">
          <button type="button" className="btn grow" onClick={exportData}>{t('تصدير نسخة احتياطية', 'Export backup')}</button>
          <button type="button" className="btn grow" onClick={() => fileRef.current && fileRef.current.click()}>{t('استيراد', 'Import')}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importData} />
        </div>
        {confirmClear
          ? <div className="row"><button type="button" className="btn danger grow" onClick={clearAll}>{t('تأكيد مسح كل شيء', 'Confirm clear everything')}</button><button type="button" className="btn" onClick={() => setConfirmClear(false)}>{t('تراجع', 'Undo')}</button></div>
          : <button type="button" className="link danger" onClick={() => setConfirmClear(true)}>{t('مسح كل البيانات والمفاتيح من هذا الجهاز', 'Clear all data and keys from this device')}</button>}
      </section>
      <p className="meta center">
        <a href="/privacy">{t('الخصوصية', 'Privacy')}</a> · <a href="/ai-principles">{t('مبادئ الذكاء الاصطناعي', 'AI principles')}</a> · <a href="/">{t('موقع وصال', 'Wisal website')}</a>
      </p>
    </>
  );
}
