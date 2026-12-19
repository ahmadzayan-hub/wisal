import { useEffect, useRef, useState } from 'react';
import { INTENTS, REFINE_STYLES, RELATIONS, relationById, localISO, waNumber, upcomingOccasions, occasionWhen } from '../lib/core.js';
import { generate, reply, refine, hasProvider, providerLabel } from '../lib/llm.js';
import { Chip, Icon, Initial, AutoTextarea, copyText, shareText, openWhatsApp } from '../ui.jsx';

const quickPerson = (relation) => ({ id: '', name: '', relation, dialect: 'egyptian', language: '', number: '', notes: '', tone: '' });
// الأنواع الأكثر استعمالاً تظهر أولاً، والباقي خلف «المزيد» حتى لا تزدحم الشاشة.
const MAIN_INTENTS = ['thanks', 'apology', 'longing', 'congrats'];

export default function Compose({ app, settings, people, store, occasions, shared }) {
  // بدون أشخاص محفوظين: كتابة سريعة حسب العلاقة فقط، حتى تظهر القيمة من أول دقيقة.
  const [quickRelation, setQuickRelation] = useState('partner_wife');
  const saved = people.find((p) => p.id === settings.selectedRecipientId) || people[0] || null;
  const quick = !saved;
  const recipient = saved || quickPerson(quickRelation);

  const [mode, setMode] = useState(shared ? 'reply' : 'write');
  const [intentId, setIntentId] = useState('');
  const [moreIntents, setMoreIntents] = useState(false);
  const [context, setContext] = useState('');
  const [showContext, setShowContext] = useState(false);
  const [incoming, setIncoming] = useState(shared || '');
  const [analysis, setAnalysis] = useState('');
  const [items, setItems] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refining, setRefining] = useState(-1);
  // رقم الدفعة: يتغيّر مع كل اقتراحات جديدة حتى تُفتح الأوراق من جديد، ولا يتغيّر عند تعديل النص.
  const [batch, setBatch] = useState(0);
  const firstSheet = useRef(null);
  const abortRef = useRef(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  // تغيير الشخص أو الوضع يلغي اقتراحات كُتبت لغيره حتى لا تُرسل لشخص خطأ.
  const resetKey = recipient.id + '|' + recipient.relation + '|' + mode;
  useEffect(() => { abortRef.current?.abort(); setItems([]); setNote(''); setAnalysis(''); setBusy(false); setRefining(-1); }, [resetKey]);

  const soon = upcomingOccasions(occasions, localISO(), 7);
  function writeFor(o) {
    if (o.personId && people.some((p) => p.id === o.personId)) app.setSettings({ selectedRecipientId: o.personId });
    setMode('write'); setContext(o.title); setShowContext(true); setIntentId('');
  }

  const examplesFor = () => store.styleExamples.filter((e) => e.recipientId === recipient.id).slice(-30);

  async function onGenerate() {
    abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setBusy(true); setRefining(-1); setNote(''); setAnalysis('');
    try {
      const result = mode === 'reply'
        ? await reply({ settings, recipient, examples: examplesFor(), incoming, context, signal: controller.signal })
        : await generate({ settings, recipient, examples: examplesFor(), weights: store.themeWeights, intentId, slot: 'manual', context, signal: controller.signal });
      if (controller.signal.aborted) return;
      setItems(result.items.map((it) => ({ ...it, original: it.text })));
      setNote(result.note || ''); setAnalysis(result.analysis || ''); setBatch((n) => n + 1);
    } catch (e) {
      if (!controller.signal.aborted) setNote(e.message || 'تعذّر التوليد.');
    } finally {
      if (abortRef.current === controller) { setBusy(false); abortRef.current = null; }
    }
  }
  function onCancel() { abortRef.current?.abort(); abortRef.current = null; setBusy(false); setRefining(-1); }

  const setText = (i, text) => setItems((list) => list.map((it, k) => (k === i ? { ...it, text } : it)));

  async function onRefine(i, styleId) {
    const text = items[i].text.trim(); if (!text) return;
    abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setRefining(i);
    try {
      const out = await refine({ settings, recipient, text, styleId, signal: controller.signal });
      if (!controller.signal.aborted && out) setText(i, out);
    } catch (e) {
      if (!controller.signal.aborted) app.notify(e.message || 'تعذّرت إعادة الصياغة.');
    } finally {
      if (abortRef.current === controller) { setRefining(-1); abortRef.current = null; }
    }
  }

  function recordUse(item) {
    app.db.recordUse({ text: item.text, theme: item.theme, recipientId: recipient.id, date: localISO() });
    app.refreshStore();
  }
  async function onShare(item) {
    const text = item.text.trim(); if (!text) return;
    const outcome = await shareText(text);
    if (outcome !== 'cancelled') recordUse(item);
  }
  function onWhatsApp(item) {
    const text = item.text.trim(); if (!text) return;
    openWhatsApp(text, recipient.number); recordUse(item);
  }
  async function onCopy(item) {
    const text = item.text.trim(); if (!text) return;
    if (await copyText(text)) { recordUse(item); app.notify('تم النسخ'); } else app.notify('تعذّر النسخ. انسخ النص يدوياً.');
  }
  function onFavorite(item) {
    const text = item.text.trim(); if (!text) return;
    app.db.toggleFavorite(text); app.refreshStore();
  }

  // الزر ثابت أسفل الشاشة، فننزل بالمستخدم إلى النتيجة حين تصل.
  useEffect(() => {
    if (!batch || !firstSheet.current) return;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    firstSheet.current.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [batch]);

  const rel = relationById(recipient.relation);
  const canAI = hasProvider(settings);
  const working = busy || refining >= 0;
  const replyMode = mode === 'reply';
  const hasNumber = !!waNumber(recipient.number);
  const visibleIntents = INTENTS.filter((it) => moreIntents || MAIN_INTENTS.includes(it.id) || it.id === intentId);
  const hiddenCount = INTENTS.length - visibleIntents.length;
  const generateDisabled = busy || (replyMode && !incoming.trim());

  return (
    <>
      {soon.length ? (
        <section className="card soon" aria-label="مناسبات قريبة">
          <h2>قريباً</h2>
          <ul>
            {soon.map((o) => (
              <li key={o.id}>
                <span className="grow"><b>{o.title}</b><small>{occasionWhen(o.days)}</small></span>
                <button type="button" className="btn" onClick={() => writeFor(o)}>اكتب</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="seg" role="group" aria-label="نوع العمل">
        <button type="button" className={!replyMode ? 'on' : ''} aria-pressed={!replyMode} onClick={() => setMode('write')}>اكتب رسالة</button>
        <button type="button" className={replyMode ? 'on' : ''} aria-pressed={replyMode} onClick={() => setMode('reply')}>رد على رسالة</button>
      </div>

      <section className="setup">
        <h2 className="label">{replyMode ? 'ممن وصلتك الرسالة؟' : 'لمن الرسالة؟'}</h2>
        <div className="chips scroll">
          {quick ? RELATIONS.map((r) => (
            <Chip key={r.id} active={r.id === quickRelation} onClick={() => setQuickRelation(r.id)}><Initial text={r.label} />{r.label}</Chip>
          )) : null}
          {people.map((p) => (
            <Chip key={p.id} active={p.id === recipient.id} onClick={() => app.setSettings({ selectedRecipientId: p.id })}>
              <Initial text={p.name || relationById(p.relation).label} />{p.name || relationById(p.relation).label}
            </Chip>
          ))}
          <button type="button" className="chip ghost" onClick={() => app.go('people')}>+ شخص</button>
        </div>
        {quick ? <p className="meta">احفظ الشخص بالاسم والرقم لتكون الرسالة أدق.</p> : null}

        {replyMode ? (
          <>
            <label className="label" htmlFor="incoming">الصق الرسالة التي وصلتك</label>
            <textarea id="incoming" rows={4} maxLength={1500} dir="auto" value={incoming} onChange={(e) => setIncoming(e.target.value)}
              placeholder="انسخ الرسالة من واتساب أو أي تطبيق والصقها هنا" />
            <p className="meta">
              {canAI ? 'النص يُرسل إلى ' + providerLabel(settings) + ' فقط ليحلله، ولا يُحفظ في التطبيق.' : 'بدون ذكاء اصطناعي يكون التحليل بالكلمات المفتاحية فقط.'}
            </p>
          </>
        ) : (
          <>
            <h2 className="label">نوع الرسالة</h2>
            <div className="chips">
              <Chip active={!intentId} onClick={() => setIntentId('')}>من القلب</Chip>
              {visibleIntents.map((it) => (
                <Chip key={it.id} active={intentId === it.id} onClick={() => setIntentId(it.id)}>{it.label}</Chip>
              ))}
              {hiddenCount > 0 ? <button type="button" className="chip ghost" onClick={() => setMoreIntents(true)}>المزيد ({hiddenCount})</button> : null}
            </div>
          </>
        )}

        {showContext || context ? (
          <>
            <label className="label" htmlFor="ctx">{replyMode ? 'ما الذي تريد قوله في ردك؟ (اختياري)' : 'تفصيلة تريدها في الرسالة (اختياري)'}</label>
            <textarea id="ctx" rows={2} maxLength={600} dir="auto" value={context} onChange={(e) => setContext(e.target.value)}
              placeholder={replyMode ? 'مثال: أوافق لكن بعد الظهر' : 'مثال: امتحان بكرة، أو رجوع من سفر'} />
          </>
        ) : (
          <button type="button" className="link" onClick={() => setShowContext(true)}>
            + {replyMode ? 'أضف ما تريد قوله' : 'أضف تفصيلة'}
          </button>
        )}

        <p className="meta">
          المصدر: {providerLabel(settings)}
          {!canAI ? <> · <button type="button" className="link" onClick={() => app.go('settings')}>فعّل الذكاء الاصطناعي</button></> : null}
        </p>
      </section>

      {!canAI && !settings.guideDismissed ? (
        <section className="card guide" aria-label="تفعيل الذكاء الاصطناعي">
          <h2>رسائل مكتوبة لك خصيصاً</h2>
          <p className="muted">التطبيق يعمل الآن بقوالب جاهزة. لتُكتب الرسالة حسب الشخص والسياق وأسلوبك، ولتُحلَّل الرسائل التي تصلك، فعّل Groq. له خطة مجانية بحدود يومية حسب حسابك.</p>
          <ol>
            <li>افتح صفحة المفاتيح في Groq وسجّل دخولك.</li>
            <li>أنشئ مفتاحاً جديداً (Create API Key) وانسخه.</li>
            <li>الصقه في الإعدادات واضغط «اختبار المفتاح».</li>
          </ol>
          <div className="row">
            <a className="btn primary grow" href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">فتح صفحة المفاتيح</a>
            <button type="button" className="btn" onClick={() => app.go('settings')}>إدخال المفتاح</button>
            <button type="button" className="btn" onClick={() => app.setSettings({ guideDismissed: true })}>لاحقاً</button>
          </div>
        </section>
      ) : null}

      {note ? <p className="banner" role="status">{note}</p> : null}
      {analysis ? <p className="banner good analysis" role="status"><b>فهمت من الرسالة:</b> {analysis}</p> : null}

      {items.map((item, i) => {
        const fav = store.favorites.includes(item.text.trim());
        return (
          <article className="sheet" key={batch + '-' + i} ref={i === 0 ? firstSheet : null} aria-busy={refining === i} style={{ '--i': i }}>
            <div className="sheet-head">
              <span className="sheet-kind">{replyMode ? 'رد ' + (i + 1) : item.theme}</span>
              <button type="button" className={'icon-btn' + (fav ? ' on' : '')} aria-pressed={fav} aria-label={fav ? 'إزالة من المفضلة' : 'حفظ في المفضلة'} onClick={() => onFavorite(item)}>
                <Icon name={fav ? 'starFull' : 'star'} />
              </button>
            </div>
            <AutoTextarea className="sheet-text" value={item.text} onChange={(t) => setText(i, t)} aria-label={(replyMode ? 'الرد ' : 'الاقتراح ') + (i + 1)} maxLength={1200} />
            {/\[[^\]]*\]/.test(item.text) ? <p className="meta">فيه مكان فاضي بين أقواس مربعة. اكتب فيه المعلومة قبل الإرسال.</p> : null}
            {canAI ? (
              <div className="tones" role="group" aria-label="إعادة الصياغة">
                {REFINE_STYLES.map((s) => <button type="button" key={s.id} disabled={working} onClick={() => onRefine(i, s.id)}>{s.label}</button>)}
                {item.text !== item.original ? <button type="button" className="undo" onClick={() => setText(i, item.original)}>رجوع للأصل</button> : null}
              </div>
            ) : null}
            <div className="row">
              <button type="button" className="btn primary grow" onClick={() => onShare(item)}>مشاركة</button>
              {hasNumber ? (
                <button type="button" className="btn wa" onClick={() => onWhatsApp(item)}>واتساب · {recipient.name || rel.label}</button>
              ) : null}
              <button type="button" className="btn" onClick={() => onCopy(item)}>نسخ</button>
            </div>
          </article>
        );
      })}
      {items.length ? <p className="meta center">راجع النص قبل الإرسال. الإرسال دائماً بيدك أنت.</p> : null}

      {/* الزر الأساسي ثابت في مدى الإبهام، فوق شريط التنقل. */}
      <div className="action-spacer" aria-hidden="true" />
      <div className="action-bar">
        <div className="row">
          <button type="button" className="btn primary grow" onClick={onGenerate} disabled={generateDisabled}>
            {busy ? 'جارٍ الكتابة…' : replyMode ? 'حلّل واقترح رداً' : (items.length ? 'اقتراحات جديدة' : 'اقترح رسالتين')}
          </button>
          {working ? <button type="button" className="btn" onClick={onCancel}>إلغاء</button> : null}
        </div>
      </div>
    </>
  );
}
