import { useEffect, useRef, useState } from 'react';
import { INTENTS, REFINE_STYLES, RELATIONS, relationById, localISO, waNumber } from '../lib/core.js';
import { generate, reply, refine, hasProvider, providerLabel } from '../lib/llm.js';
import { Chip, Icon, Initial, AutoTextarea, copyText, shareText, openWhatsApp } from '../ui.jsx';
import { RELATION_EN, INTENT_EN, REFINE_EN, labelIn } from '../lib/i18n.js';

const quickPerson = (relation) => ({ id: '', name: '', relation, dialect: 'egyptian', language: '', number: '', notes: '', tone: '' });
// الأنواع الأكثر استعمالاً تظهر أولاً، والباقي خلف «المزيد» حتى لا تزدحم الشاشة.
const MAIN_INTENTS = ['thanks', 'apology', 'longing', 'congrats'];

export default function Compose({ app, settings, people, store, shared, seed, t = (ar) => ar }) {
  const en = settings.uiLanguage === 'en';
  const relLabel = (r) => labelIn(en ? 'en' : 'ar', RELATION_EN, r.id, r.label);
  const intentLabel = (it) => labelIn(en ? 'en' : 'ar', INTENT_EN, it.id, it.label);
  const styleLabel = (st) => labelIn(en ? 'en' : 'ar', REFINE_EN, st.id, st.label);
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
  const STATUS_TEXT = { copied: t('منسوخة', 'Copied'), handed_off: t('سُلّمت للتطبيق الآخر', 'Handed off to another app'), confirmed: t('أكّدت أنك أرسلتها', 'You confirmed you sent it') };
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refining, setRefining] = useState(-1);
  // رقم الدفعة: يتغيّر مع كل اقتراحات جديدة حتى تُفتح الأوراق من جديد، ولا يتغيّر عند تعديل النص.
  const [batch, setBatch] = useState(0);
  const firstSheet = useRef(null);
  const abortRef = useRef(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  // تغيير الشخص أو الوضع يلغي اقتراحات كُتبت لغيره حتى لا تُرسل لشخص خطأ.
  // فتح بند آخر من «اليوم» يلغي الاقتراحات القديمة أيضاً، حتى لا تبقى قابلة للإرسال بسياق غير صحيح.
  const resetKey = recipient.id + '|' + recipient.relation + '|' + mode + '|' + (seed ? seed.n : '');
  useEffect(() => { abortRef.current?.abort(); setItems([]); setNote(''); setAnalysis(''); setBusy(false); setRefining(-1); }, [resetKey]);

  // طلب قادم من شاشة «اليوم»: شخص وسياق جاهزان.
  useEffect(() => {
    if (!seed) return;
    if (seed.personId && people.some((p) => p.id === seed.personId)) app.setSettings({ selectedRecipientId: seed.personId });
    setMode('write'); setIntentId(''); setContext(seed.context || ''); setShowContext(!!seed.context);
  }, [seed && seed.n]);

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
      if (!controller.signal.aborted) setNote(e.message || t('تعذّر التوليد.', 'Could not generate a draft.'));
    } finally {
      if (abortRef.current === controller) { setBusy(false); abortRef.current = null; }
    }
  }
  function onCancel() { abortRef.current?.abort(); abortRef.current = null; setBusy(false); setRefining(-1); }

  // تعديل النص يعيد الحالة إلى مسودة: النص المُسلَّم سابقاً لم يعد النص الحالي.
  const setText = (i, text) => setItems((list) => list.map((it, k) => (k === i ? { ...it, text, status: 'draft' } : it)));
  // حالة كل مسودة: مسودة، منسوخة، سُلّمت للتطبيق، أكّد المستخدم الإرسال. النسخ أو فتح تطبيق آخر ليس دليلاً على الإرسال.
  const setStatus = (i, status) => setItems((list) => list.map((it, k) => (k === i ? { ...it, status } : it)));

  async function onRefine(i, styleId) {
    const text = items[i].text.trim(); if (!text) return;
    abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setRefining(i);
    try {
      const out = await refine({ settings, recipient, text, styleId, signal: controller.signal });
      if (!controller.signal.aborted && out) setText(i, out);
    } catch (e) {
      if (!controller.signal.aborted) app.notify(e.message || t('تعذّرت إعادة الصياغة.', 'Could not rephrase.'));
    } finally {
      if (abortRef.current === controller) { setRefining(-1); abortRef.current = null; }
    }
  }

  function recordUse(item) {
    app.db.recordUse({ text: item.text, theme: item.theme, recipientId: recipient.id, date: localISO() });
    app.refreshStore();
  }
  async function onShare(item, i) {
    const text = item.text.trim(); if (!text) return;
    const outcome = await shareText(text);
    if (outcome !== 'cancelled') { recordUse(item); setStatus(i, 'handed_off'); }
  }
  function onWhatsApp(item, i) {
    const text = item.text.trim(); if (!text) return;
    openWhatsApp(text, recipient.number); recordUse(item); setStatus(i, 'handed_off');
  }
  async function onCopy(item, i) {
    const text = item.text.trim(); if (!text) return;
    if (await copyText(text)) { recordUse(item); setStatus(i, 'copied'); app.notify(t('تم النسخ', 'Copied')); } else app.notify(t('تعذّر النسخ. انسخ النص يدوياً.', 'Could not copy. Copy the text manually.'));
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
      <div className="seg" role="group" aria-label={t('نوع العمل', 'Type of task')}>
        <button type="button" className={!replyMode ? 'on' : ''} aria-pressed={!replyMode} onClick={() => setMode('write')}>{t('اكتب رسالة', 'Write a message')}</button>
        <button type="button" className={replyMode ? 'on' : ''} aria-pressed={replyMode} onClick={() => setMode('reply')}>{t('رد على رسالة', 'Reply to a message')}</button>
      </div>

      <section className="setup">
        <h2 className="label">{replyMode ? t('ممن وصلتك الرسالة؟', 'Who sent you the message?') : t('لمن الرسالة؟', 'Who is it for?')}</h2>
        <div className="chips scroll">
          {quick ? RELATIONS.map((r) => (
            <Chip key={r.id} active={r.id === quickRelation} onClick={() => setQuickRelation(r.id)}><Initial text={relLabel(r)} />{relLabel(r)}</Chip>
          )) : null}
          {people.map((p) => (
            <Chip key={p.id} active={p.id === recipient.id} onClick={() => app.setSettings({ selectedRecipientId: p.id })}>
              <Initial text={p.name || relationById(p.relation).label} />{p.name || relationById(p.relation).label}
            </Chip>
          ))}
          <button type="button" className="chip ghost" onClick={() => app.go('people')}>{t('+ شخص', '+ Person')}</button>
        </div>
        {quick ? <p className="meta">{t('احفظ الشخص بالاسم والرقم لتكون الرسالة أدق.', 'Save the person with a name and number for a more accurate message.')}</p> : null}

        {replyMode ? (
          <>
            <label className="label" htmlFor="incoming">{t('الصق الرسالة التي وصلتك', 'Paste the message you received')}</label>
            <textarea id="incoming" rows={4} maxLength={1500} dir="auto" value={incoming} onChange={(e) => setIncoming(e.target.value)}
              placeholder={t('انسخ الرسالة من واتساب أو أي تطبيق والصقها هنا', 'Copy the message from WhatsApp or any app and paste it here')} />
            <p className="meta">
              {canAI ? t('النص يُرسل إلى ' + providerLabel(settings, en ? 'en' : 'ar') + ' فقط ليحلله، ولا يُحفظ في التطبيق.', 'The text is sent only to ' + providerLabel(settings, 'en') + ' to analyse it. It is not saved in the app.') : t('بدون ذكاء اصطناعي يكون التحليل بالكلمات المفتاحية فقط.', 'Without AI, analysis uses keywords only.')}
            </p>
          </>
        ) : (
          <>
            <h2 className="label">{t('نوع الرسالة', 'Message type')}</h2>
            <div className="chips">
              <Chip active={!intentId} onClick={() => setIntentId('')}>{t('من القلب', 'From the heart')}</Chip>
              {visibleIntents.map((it) => (
                <Chip key={it.id} active={intentId === it.id} onClick={() => setIntentId(it.id)}>{intentLabel(it)}</Chip>
              ))}
              {hiddenCount > 0 ? <button type="button" className="chip ghost" onClick={() => setMoreIntents(true)}>{t('المزيد', 'More')} ({hiddenCount})</button> : null}
            </div>
          </>
        )}

        {showContext || context ? (
          <>
            <label className="label" htmlFor="ctx">{replyMode ? t('ما الذي تريد قوله في ردك؟ (اختياري)', 'What do you want to say in your reply? (optional)') : t('تفصيلة تريدها في الرسالة (اختياري)', 'A detail to include (optional)')}</label>
            <textarea id="ctx" rows={2} maxLength={600} dir="auto" value={context} onChange={(e) => setContext(e.target.value)}
              placeholder={replyMode ? t('مثال: أوافق لكن بعد الظهر', 'Example: I agree, but after noon') : t('مثال: امتحان بكرة، أو رجوع من سفر', 'Example: an exam tomorrow, or coming back from a trip')} />
          </>
        ) : (
          <button type="button" className="link" onClick={() => setShowContext(true)}>
            + {replyMode ? t('أضف ما تريد قوله', 'Add what you want to say') : t('أضف تفصيلة', 'Add a detail')}
          </button>
        )}

        <p className="meta">
          {t('المصدر', 'Source')}: {providerLabel(settings, en ? 'en' : 'ar')}
          {!canAI ? <> · <button type="button" className="link" onClick={() => app.go('settings')}>{t('فعّل الذكاء الاصطناعي', 'Turn on AI')}</button></> : null}
        </p>
      </section>

      {!canAI && !settings.guideDismissed ? (
        <section className="card guide" aria-label={t('تفعيل الذكاء الاصطناعي', 'Turn on AI')}>
          <h2>{t('رسائل مكتوبة لك خصيصاً', 'Messages written for you')}</h2>
          <p className="muted">{t('التطبيق يعمل الآن بقوالب جاهزة. لتُكتب الرسالة حسب الشخص والسياق وأسلوبك، ولتُحلَّل الرسائل التي تصلك، فعّل Groq. له خطة مجانية بحدود يومية حسب حسابك.', 'The app is running on ready-made templates now. To have messages written for the person, context and your style, and to analyse the messages you receive, turn on Groq. It has a free plan with daily limits based on your account.')}</p>
          <ol>
            <li>{t('افتح صفحة المفاتيح في Groq وسجّل دخولك.', 'Open the Groq keys page and sign in.')}</li>
            <li>{t('أنشئ مفتاحاً جديداً (Create API Key) وانسخه.', 'Create a new key (Create API Key) and copy it.')}</li>
            <li>{t('الصقه في الإعدادات واضغط «اختبار المفتاح».', 'Paste it in Settings and tap “Test key”.')}</li>
          </ol>
          <div className="row">
            <a className="btn primary grow" href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">{t('فتح صفحة المفاتيح', 'Open keys page')}</a>
            <button type="button" className="btn" onClick={() => app.go('settings')}>{t('إدخال المفتاح', 'Enter key')}</button>
            <button type="button" className="btn" onClick={() => app.setSettings({ guideDismissed: true })}>{t('لاحقاً', 'Later')}</button>
          </div>
        </section>
      ) : null}

      {note ? <p className="banner" role="status">{note}</p> : null}
      {analysis ? <p className="banner good analysis" role="status"><b>{t('فهمت من الرسالة:', 'What I understood:')}</b> {analysis}</p> : null}

      {items.map((item, i) => {
        const fav = store.favorites.includes(item.text.trim());
        return (
          <article className="sheet" key={batch + '-' + i} ref={i === 0 ? firstSheet : null} aria-busy={refining === i} style={{ '--i': i }}>
            <div className="sheet-head">
              <span className="sheet-kind">{replyMode ? t('رد ', 'Reply ') + (i + 1) : item.theme}</span>
              <button type="button" className={'icon-btn' + (fav ? ' on' : '')} aria-pressed={fav} aria-label={fav ? t('إزالة من المفضلة', 'Remove from favourites') : t('حفظ في المفضلة', 'Save to favourites')} onClick={() => onFavorite(item)}>
                <Icon name={fav ? 'starFull' : 'star'} />
              </button>
            </div>
            <AutoTextarea className="sheet-text" value={item.text} onChange={(t) => setText(i, t)} aria-label={(replyMode ? t('الرد ', 'Reply ') : t('الاقتراح ', 'Suggestion ')) + (i + 1)} maxLength={1200} />
            {/\[[^\]]*\]/.test(item.text) ? <p className="meta">{t('فيه مكان فاضي بين أقواس مربعة. اكتب فيه المعلومة قبل الإرسال.', 'There is a blank in square brackets. Fill it in before sending.')}</p> : null}
            {canAI ? (
              <div className="tones" role="group" aria-label={t('إعادة الصياغة', 'Rephrase')}>
                {REFINE_STYLES.map((s) => <button type="button" key={s.id} disabled={working} onClick={() => onRefine(i, s.id)}>{styleLabel(s)}</button>)}
                {item.text !== item.original ? <button type="button" className="undo" onClick={() => setText(i, item.original)}>{t('رجوع للأصل', 'Back to original')}</button> : null}
              </div>
            ) : null}
            {item.status && item.status !== 'draft' ? (
              <p className="meta" role="status">
                <b>{STATUS_TEXT[item.status]}</b>
                {item.status === 'handed_off' ? ' ' + t('لا نعرف إن أُرسلت.', 'We do not know whether it was sent.') : null}
                {item.status === 'copied' ? ' ' + t('النسخ لا يعني الإرسال.', 'Copying does not mean it was sent.') : null}
              </p>
            ) : null}
            <div className="row">
              <button type="button" className="btn primary grow" onClick={() => onShare(item, i)}>{t('مشاركة', 'Share')}</button>
              {hasNumber ? (
                <button type="button" className="btn wa" onClick={() => onWhatsApp(item, i)}>WhatsApp · {recipient.name || relLabel(rel)}</button>
              ) : null}
              <button type="button" className="btn" onClick={() => onCopy(item, i)}>{t('نسخ', 'Copy')}</button>
            </div>
            {item.status === 'copied' || item.status === 'handed_off' ? (
              <button type="button" className="link" onClick={() => setStatus(i, 'confirmed')}>{t('أرسلتها بنفسي', 'I sent it myself')}</button>
            ) : null}
          </article>
        );
      })}
      {items.length ? <p className="meta center">{t('راجع النص قبل الإرسال. الإرسال دائماً بيدك أنت.', 'Review the text before sending. You always send it yourself.')}</p> : null}

      {/* الزر الأساسي ثابت في مدى الإبهام، فوق شريط التنقل. */}
      <div className="action-spacer" aria-hidden="true" />
      <div className="action-bar">
        <div className="row">
          <button type="button" className="btn primary grow" onClick={onGenerate} disabled={generateDisabled}>
            {busy ? t('جارٍ الكتابة…', 'Writing…') : replyMode ? t('حلّل واقترح رداً', 'Analyse and suggest a reply') : (items.length ? t('اقتراحات جديدة', 'New suggestions') : t('اقترح رسالتين', 'Suggest two messages'))}
          </button>
          {working ? <button type="button" className="btn" onClick={onCancel}>{t('إلغاء', 'Cancel')}</button> : null}
        </div>
      </div>
    </>
  );
}
