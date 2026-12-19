import { useEffect, useRef, useState } from 'react';
import { INTENTS, REFINE_STYLES, RELATIONS, relationById, localISO, waNumber, upcomingOccasions, occasionWhen } from '../lib/core.js';
import { generate, refine, hasProvider, providerLabel } from '../lib/llm.js';
import { Chip, AutoTextarea, copyText, shareText, openWhatsApp } from '../ui.jsx';

const SLOTS = [{ id: 'manual', label: 'الآن' }, { id: 'morning', label: 'صباحية ☀️' }, { id: 'evening', label: 'مسائية 🌙' }];

const quickPerson = (relation) => ({ id: '', name: '', relation, dialect: 'egyptian', language: '', number: '', notes: '', tone: '' });

export default function Compose({ app, settings, people, store, occasions }) {
  // بدون أشخاص محفوظين: كتابة سريعة حسب العلاقة فقط، حتى تظهر القيمة من أول دقيقة.
  const [quickRelation, setQuickRelation] = useState('partner_wife');
  const saved = people.find((p) => p.id === settings.selectedRecipientId) || people[0] || null;
  const quick = !saved;
  const recipient = saved || quickPerson(quickRelation);
  const [intentId, setIntentId] = useState('');
  const [slot, setSlot] = useState('manual');
  const [context, setContext] = useState('');
  const [items, setItems] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refining, setRefining] = useState(-1);
  const abortRef = useRef(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  // تغيير الشخص يلغي اقتراحات كُتبت لغيره حتى لا تُرسل لشخص خطأ.
  const recipientId = recipient.id + '|' + recipient.relation;
  useEffect(() => { abortRef.current?.abort(); setItems([]); setNote(''); }, [recipientId]);

  const soon = upcomingOccasions(occasions, localISO(), 7);
  function writeFor(o) {
    if (o.personId && people.some((p) => p.id === o.personId)) app.setSettings({ selectedRecipientId: o.personId });
    setContext(o.title);
    setIntentId('');
  }

  async function onGenerate() {
    abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setBusy(true); setRefining(-1); setNote('');
    try {
      const examples = store.styleExamples.filter((e) => e.recipientId === recipient.id).slice(-30);
      const result = await generate({ settings, recipient, examples, weights: store.themeWeights, intentId, slot, context, signal: controller.signal });
      if (controller.signal.aborted) return;
      setItems(result.items.map((it) => ({ ...it, original: it.text })));
      setNote(result.note || '');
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

  const rel = relationById(recipient.relation);
  const canAI = hasProvider(settings);
  const working = busy || refining >= 0;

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
      <section className="card">
        <h2 className="label">لمن الرسالة؟</h2>
        <div className="chips scroll">
          {quick ? RELATIONS.map((r) => (
            <Chip key={r.id} active={r.id === quickRelation} onClick={() => setQuickRelation(r.id)}>{r.emoji} {r.label}</Chip>
          )) : null}
          {people.map((p) => (
            <Chip key={p.id} active={p.id === recipient.id} onClick={() => app.setSettings({ selectedRecipientId: p.id })}>
              {relationById(p.relation).emoji} {p.name || relationById(p.relation).label}
            </Chip>
          ))}
          <button type="button" className="chip ghost" onClick={() => app.go('people')}>+ شخص</button>
        </div>
        {quick ? <p className="meta">اكتب بسرعة حسب العلاقة. احفظ الشخص بالاسم والرقم لتكون الرسالة أدق.</p> : null}

        <h2 className="label">نوع الرسالة</h2>
        <div className="chips">
          <Chip active={!intentId} onClick={() => setIntentId('')}>💌 من القلب</Chip>
          {INTENTS.map((it) => (
            <Chip key={it.id} active={intentId === it.id} onClick={() => setIntentId(it.id)}>{it.emoji} {it.label}</Chip>
          ))}
        </div>

        <h2 className="label">التوقيت</h2>
        <div className="chips">
          {SLOTS.map((s) => <Chip key={s.id} active={slot === s.id} onClick={() => setSlot(s.id)}>{s.label}</Chip>)}
        </div>

        <label className="label" htmlFor="ctx">سياق اختياري</label>
        <textarea id="ctx" rows={2} maxLength={600} dir="auto" value={context} onChange={(e) => setContext(e.target.value)}
          placeholder="مثال: امتحان بكرة، أو رجوع من سفر" />

        <div className="row">
          <button type="button" className="btn primary grow" onClick={onGenerate} disabled={busy}>
            {busy ? 'جارٍ الكتابة…' : (items.length ? 'اقتراحات جديدة' : 'اقترح رسالتين')}
          </button>
          {working ? <button type="button" className="btn" onClick={onCancel}>إلغاء</button> : null}
        </div>
        <p className="meta">
          المصدر: {providerLabel(settings)}
          {!canAI ? <> · <button type="button" className="link" onClick={() => app.go('settings')}>فعّل الذكاء الاصطناعي</button></> : null}
        </p>
      </section>

      {!canAI && !settings.guideDismissed ? (
        <section className="card guide" aria-label="تفعيل الذكاء الاصطناعي">
          <h2>رسائل مكتوبة لك خصيصاً</h2>
          <p className="muted">التطبيق يعمل الآن بقوالب جاهزة. لتُكتب الرسالة حسب الشخص والسياق وأسلوبك، فعّل Groq. له خطة مجانية بحدود يومية حسب حسابك.</p>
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

      {items.map((item, i) => {
        const fav = store.favorites.includes(item.text.trim());
        return (
          <article className="card suggestion" key={i} aria-busy={refining === i}>
            <div className="suggestion-head">
              <span className="tag">{item.theme}</span>
              <button type="button" className={'icon-btn' + (fav ? ' on' : '')} aria-pressed={fav} aria-label={fav ? 'إزالة من المفضلة' : 'حفظ في المفضلة'} onClick={() => onFavorite(item)}>
                {fav ? '★' : '☆'}
              </button>
            </div>
            <AutoTextarea value={item.text} onChange={(t) => setText(i, t)} aria-label={'الاقتراح ' + (i + 1)} maxLength={1200} />
            {canAI ? (
              <div className="chips small">
                {REFINE_STYLES.map((s) => <Chip key={s.id} disabled={working} onClick={() => onRefine(i, s.id)}>{s.label}</Chip>)}
                {item.text !== item.original ? <button type="button" className="chip ghost" onClick={() => setText(i, item.original)}>رجوع للأصل</button> : null}
              </div>
            ) : null}
            <div className="row">
              <button type="button" className="btn primary grow" onClick={() => onShare(item)}>مشاركة</button>
              <button type="button" className="btn wa" onClick={() => onWhatsApp(item)}>
                واتساب{waNumber(recipient.number) ? ' · ' + (recipient.name || rel.label) : ''}
              </button>
              <button type="button" className="btn" onClick={() => onCopy(item)}>نسخ</button>
            </div>
          </article>
        );
      })}
      {items.length ? <p className="meta center">راجع النص قبل الإرسال. الإرسال دائماً بيدك أنت.</p> : null}
    </>
  );
}
