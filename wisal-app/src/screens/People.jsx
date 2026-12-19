import { useState } from 'react';
import { RELATIONS, DIALECTS, CADENCES, CALENDAR_EVENTS, MAX_MEMOS, cadenceOf, cleanMemos, relationById, waNumber, daysUntilOccasion, occasionWhen, localISO } from '../lib/core.js';
import { Field, Toggle, Initial } from '../ui.jsx';

const BLANK = { id: '', name: '', relation: 'partner_wife', dialect: 'egyptian', language: '', number: '', notes: '', tone: '', cadenceDays: 7, memos: [] };
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const BLANK_OCC = { title: '', month: '1', day: '1', personId: '' };

function Occasions({ app, settings, people, occasions }) {
  const [form, setForm] = useState(null);
  const bad = form && (daysUntilOccasion(form.month, form.day, localISO()) === null || form.title.trim() === '');
  function add(e) {
    e.preventDefault();
    if (bad) return;
    const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    app.setOccasions([...occasions, { id, title: form.title.trim(), month: Number(form.month), day: Number(form.day), personId: form.personId }]);
    setForm(null); app.notify('تمت إضافة المناسبة');
  }
  const today = localISO();
  const sorted = occasions.map((o) => ({ ...o, days: daysUntilOccasion(o.month, o.day, today) })).sort((a, b) => a.days - b.days);
  return (
    <section className="card">
      <div className="head-row"><h2>المناسبات</h2>{form ? null : <button type="button" className="btn" onClick={() => setForm({ ...BLANK_OCC })}>+ مناسبة</button>}</div>
      {form ? (
        <form onSubmit={add} className="sub">
          <Field label="اسم المناسبة" hint="مثل: عيد ميلاد سارة، أو ذكرى زواجنا.">
            <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={60} dir="auto" autoComplete="off" />
          </Field>
          <div className="date-row">
            <Field label="الشهر">
              <select value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
            <Field label="اليوم">
              <input type="number" inputMode="numeric" min="1" max="31" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
            </Field>
          </div>
          {people.length ? (
            <Field label="لمن؟ (اختياري)">
              <select value={form.personId} onChange={(e) => setForm({ ...form, personId: e.target.value })}>
                <option value="">بدون</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name || relationById(p.relation).label}</option>)}
              </select>
            </Field>
          ) : null}
          <div className="row">
            <button type="submit" className="btn primary grow" disabled={!!bad}>حفظ</button>
            <button type="button" className="btn" onClick={() => setForm(null)}>إلغاء</button>
          </div>
        </form>
      ) : null}
      {sorted.length === 0 && !form ? <p className="muted">أضف مناسبة سنوية وسيظهر لك تنبيه في شاشة الكتابة قبلها بأسبوع.</p> : null}
      <ul className="list">
        {sorted.map((o) => (
          <li key={o.id} className="list-item">
            <span className="grow"><b>{o.title}</b><small>{o.day} {MONTHS[o.month - 1]} · {occasionWhen(o.days)}</small></span>
            <button type="button" className="link danger" onClick={() => app.setOccasions(occasions.filter((x) => x.id !== o.id))}>حذف</button>
          </li>
        ))}
      </ul>
      <details className="adv">
        <summary>مناسبات عامة تظهر في «اليوم»</summary>
        {CALENDAR_EVENTS.map((ev) => (
          <Toggle key={ev.id} label={ev.title} checked={settings[ev.id] === true} onChange={(v) => app.setSettings({ [ev.id]: v })}
            hint={ev.approx ? 'حسب تقويم أم القرى، وقد يختلف يوماً عن الرؤية في بلدك.' : ev.weekday !== undefined ? 'تظهر كل يوم جمعة.' : '21 مارس.'} />
        ))}
      </details>
      <p className="meta">التنبيه يظهر عند فتح التطبيق فقط. لا يوجد إشعار في الخلفية.</p>
    </section>
  );
}

export default function People({ app, settings, people, store, occasions }) {
  const [draft, setDraft] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [memo, setMemo] = useState({ text: '', followUp: '' });
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const edit = (p) => { setDraft(p ? { ...BLANK, ...p, cadenceDays: cadenceOf(p), memos: cleanMemos(p.memos) } : { ...BLANK }); setConfirmDelete(false); setMemo({ text: '', followUp: '' }); };
  function addMemo() {
    const text = memo.text.trim(); if (!text) return;
    const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    set({ memos: cleanMemos([...(draft.memos || []), { id, text, date: localISO(), followUp: memo.followUp }]) });
    setMemo({ text: '', followUp: '' });
  }

  function save(e) {
    e.preventDefault();
    // ملاحظة كُتبت ولم يُضغط «إضافة» تُحفظ مع الشخص حتى لا تضيع.
    const pending = memo.text.trim() ? [{ id: 'm' + Date.now().toString(36), text: memo.text, date: localISO(), followUp: memo.followUp }] : [];
    const clean = { ...draft, name: draft.name.trim(), number: draft.number.trim(), notes: draft.notes.trim(), tone: draft.tone.trim(), cadenceDays: Number(draft.cadenceDays) || 0, memos: cleanMemos([...(draft.memos || []), ...pending]) };
    if (clean.id) app.setPeople(people.map((p) => (p.id === clean.id ? clean : p)));
    else {
      clean.id = newId();
      app.setPeople([...people, clean]);
      app.setSettings({ selectedRecipientId: clean.id });
    }
    setDraft(null); app.notify('تم الحفظ');
  }
  function remove() {
    app.setPeople(people.filter((p) => p.id !== draft.id));
    app.db.removePersonData(draft.id); app.refreshStore();
    if (settings.selectedRecipientId === draft.id) app.setSettings({ selectedRecipientId: '' });
    setDraft(null); app.notify('تم الحذف');
  }

  if (draft) {
    const numberBad = draft.number.trim() !== '' && !waNumber(draft.number);
    return (
      <form className="card" onSubmit={save}>
        <h2>{draft.id ? 'تعديل شخص' : 'شخص جديد'}</h2>
        <Field label="الاسم" hint="كما تناديه. يُستخدم داخل الرسالة.">
          <input type="text" value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} dir="auto" autoComplete="off" />
        </Field>
        <Field label="العلاقة">
          <select value={draft.relation} onChange={(e) => set({ relation: e.target.value })}>
            {RELATIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
        <Field label="ذكّرني بالتواصل" hint="يظهر في شاشة «اليوم» عندما يمر هذا الوقت بدون رسالة.">
          <select value={String(draft.cadenceDays)} onChange={(e) => set({ cadenceDays: Number(e.target.value) })}>
            {CADENCES.map((c) => <option key={c.days} value={c.days}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="رقم واتساب (اختياري)" hint={numberBad ? 'اكتب الرقم بالصيغة الدولية، مثل 9715XXXXXXXX+' : 'بالصيغة الدولية ليفتح المحادثة مباشرة.'}>
          <input type="tel" inputMode="tel" dir="ltr" value={draft.number} onChange={(e) => set({ number: e.target.value })} maxLength={20} aria-invalid={numberBad} autoComplete="off" />
        </Field>
        <Field label="ملاحظات عنه (اختياري)" hint="اهتمامات أو تفاصيل تجعل الرسالة شخصية.">
          <textarea rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={400} dir="auto" />
        </Field>
        <fieldset className="memos">
          <legend className="field-label">آخر أخباره</legend>
          <p className="field-hint">شيء تريد أن تتذكره وتسأل عنه، مثل: امتحانه الخميس. يبقى على جهازك، ويدخل في الرسالة فقط إذا اخترت الكتابة عنه.</p>
          {(draft.memos || []).length ? (
            <ul className="list">
              {draft.memos.map((m) => (
                <li key={m.id} className="memo-row">
                  <span className="grow"><span dir="auto">{m.text}</span><small>{m.followUp ? 'متابعة يوم ' + Number(m.followUp.slice(8)) + ' ' + MONTHS[Number(m.followUp.slice(5, 7)) - 1] : 'بدون موعد متابعة'}</small></span>
                  <button type="button" className="link danger" onClick={() => set({ memos: draft.memos.filter((x) => x.id !== m.id) })}>حذف</button>
                </li>
              ))}
            </ul>
          ) : null}
          {(draft.memos || []).length < MAX_MEMOS ? (
            <>
              <input type="text" aria-label="خبر جديد" placeholder="مثال: عنده مقابلة عمل" value={memo.text} onChange={(e) => setMemo({ ...memo, text: e.target.value })} maxLength={200} dir="auto" autoComplete="off" />
              <div className="memo-add">
                <label className="grow"><span className="field-hint">ذكّرني أسأل يوم (اختياري)</span>
                  <input type="date" value={memo.followUp} min={localISO()} onChange={(e) => setMemo({ ...memo, followUp: e.target.value })} />
                </label>
                <button type="button" className="btn" onClick={addMemo} disabled={!memo.text.trim()}>إضافة</button>
              </div>
            </>
          ) : <p className="field-hint">وصلت للحد الأقصى ({MAX_MEMOS}). احذف خبراً قديماً لتضيف جديداً.</p>}
        </fieldset>
        <details className="adv">
          <summary>خيارات متقدمة (اللهجة واللغة والنبرة)</summary>
        <div className="grid2">
          <Field label="اللهجة">
            <select value={draft.dialect} onChange={(e) => set({ dialect: e.target.value })}>
              {DIALECTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </Field>
          <Field label="لغة الرسالة">
            <select value={draft.language} onChange={(e) => set({ language: e.target.value })}>
              <option value="">تلقائي من الاسم</option><option value="ar">عربي</option><option value="en">English</option>
            </select>
          </Field>
        </div>
        <Field label="نبرة خاصة (اختياري)" hint={'الافتراضي: ' + relationById(draft.relation).tone}>
          <input type="text" value={draft.tone} onChange={(e) => set({ tone: e.target.value })} maxLength={160} dir="auto" />
        </Field>
        </details>
        <div className="row">
          <button type="submit" className="btn primary grow" disabled={numberBad}>حفظ</button>
          <button type="button" className="btn" onClick={() => setDraft(null)}>إلغاء</button>
        </div>
        {draft.id ? (
          confirmDelete
            ? <div className="row"><button type="button" className="btn danger grow" onClick={remove}>تأكيد الحذف</button><button type="button" className="btn" onClick={() => setConfirmDelete(false)}>تراجع</button></div>
            : <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>حذف هذا الشخص وأمثلة أسلوبه</button>
        ) : null}
      </form>
    );
  }

  return (
    <>
      <section className="card">
        <div className="head-row"><h2>الأشخاص</h2><button type="button" className="btn primary" onClick={() => edit(null)}>+ إضافة</button></div>
        {people.length === 0 ? <p className="muted">لا يوجد أشخاص بعد.</p> : null}
        <ul className="list">
          {people.map((p) => {
            const rel = relationById(p.relation);
            const last = store.lastContacted[p.id];
            return (
              <li key={p.id}>
                <button type="button" className="list-item" onClick={() => edit(p)}>
                  <Initial text={p.name || rel.label} />
                  <span className="grow"><b>{p.name || rel.label}</b><small>{rel.label}{last ? ' · آخر رسالة ' + last : ''}</small></span>
                  <span className="muted" aria-hidden="true">تعديل</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <Occasions app={app} settings={settings} people={people} occasions={occasions} />
      <p className="meta center">الأسماء والأرقام محفوظة على هذا الجهاز فقط.</p>
    </>
  );
}
