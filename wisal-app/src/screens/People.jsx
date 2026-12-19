import { useState } from 'react';
import { RELATIONS, DIALECTS, relationById, waNumber, daysUntilOccasion, occasionWhen, localISO } from '../lib/core.js';
import { Field } from '../ui.jsx';

const BLANK = { id: '', name: '', relation: 'partner_wife', dialect: 'egyptian', language: '', number: '', notes: '', tone: '' };
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const BLANK_OCC = { title: '', month: '1', day: '1', personId: '' };

function Occasions({ app, people, occasions }) {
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
      <p className="meta">التنبيه يظهر عند فتح التطبيق فقط. لا يوجد إشعار في الخلفية.</p>
    </section>
  );
}

export default function People({ app, settings, people, store, occasions }) {
  const [draft, setDraft] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const edit = (p) => { setDraft(p ? { ...BLANK, ...p } : { ...BLANK }); setConfirmDelete(false); };

  function save(e) {
    e.preventDefault();
    const clean = { ...draft, name: draft.name.trim(), number: draft.number.trim(), notes: draft.notes.trim(), tone: draft.tone.trim() };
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
            {RELATIONS.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.label}</option>)}
          </select>
        </Field>
        <Field label="رقم واتساب (اختياري)" hint={numberBad ? 'اكتب الرقم بالصيغة الدولية، مثل 9715XXXXXXXX+' : 'بالصيغة الدولية ليفتح المحادثة مباشرة.'}>
          <input type="tel" inputMode="tel" dir="ltr" value={draft.number} onChange={(e) => set({ number: e.target.value })} maxLength={20} aria-invalid={numberBad} autoComplete="off" />
        </Field>
        <Field label="ملاحظات عنه (اختياري)" hint="اهتمامات أو تفاصيل تجعل الرسالة شخصية.">
          <textarea rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={400} dir="auto" />
        </Field>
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
                  <span className="avatar" aria-hidden="true">{rel.emoji}</span>
                  <span className="grow"><b>{p.name || rel.label}</b><small>{rel.label}{last ? ' · آخر رسالة ' + last : ''}</small></span>
                  <span className="muted" aria-hidden="true">تعديل</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <Occasions app={app} people={people} occasions={occasions} />
      <p className="meta center">الأسماء والأرقام محفوظة على هذا الجهاز فقط.</p>
    </>
  );
}
