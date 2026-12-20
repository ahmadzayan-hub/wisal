import { useState } from 'react';
import { RELATIONS, DIALECTS, CADENCES, CALENDAR_EVENTS, MAX_MEMOS, cadenceOf, cleanMemos, relationById, waNumber, daysUntilOccasion, occasionWhen, localISO } from '../lib/core.js';
import { Field, Toggle, Initial } from '../ui.jsx';
import { RELATION_EN, DIALECT_EN, MONTHS_EN, labelIn } from '../lib/i18n.js';

const BLANK = { id: '', name: '', relation: 'partner_wife', dialect: 'egyptian', language: '', number: '', notes: '', tone: '', cadenceDays: 7, memos: [] };
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
// الأسماء العربية للشهور تبقى في الوضع العربي، والإنجليزية في الإنجليزي.
const monthName = (en, i) => (en ? MONTHS_EN[i] : MONTHS[i]);
const BLANK_OCC = { title: '', month: '1', day: '1', personId: '' };

function Occasions({ app, settings, people, occasions, t = (ar) => ar }) {
  const en = settings.uiLanguage === 'en';
  const [form, setForm] = useState(null);
  const bad = form && (daysUntilOccasion(form.month, form.day, localISO()) === null || form.title.trim() === '');
  function add(e) {
    e.preventDefault();
    if (bad) return;
    const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    app.setOccasions([...occasions, { id, title: form.title.trim(), month: Number(form.month), day: Number(form.day), personId: form.personId }]);
    setForm(null); app.notify(t('تمت إضافة المناسبة', 'Occasion added'));
  }
  const today = localISO();
  const sorted = occasions.map((o) => ({ ...o, days: daysUntilOccasion(o.month, o.day, today) })).sort((a, b) => a.days - b.days);
  return (
    <section className="card">
      <div className="head-row"><h2>{t('المناسبات', 'Occasions')}</h2>{form ? null : <button type="button" className="btn" onClick={() => setForm({ ...BLANK_OCC })}>{t('+ مناسبة', '+ Occasion')}</button>}</div>
      {form ? (
        <form onSubmit={add} className="sub">
          <Field label={t('اسم المناسبة', 'Occasion name')} hint={t('مثل: عيد ميلاد سارة، أو ذكرى زواجنا.', 'For example: Sara’s birthday, or our anniversary.')}>
            <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={60} dir="auto" autoComplete="off" />
          </Field>
          <div className="date-row">
            <Field label={t('الشهر', 'Month')}>
              <select value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{monthName(en, i)}</option>)}
              </select>
            </Field>
            <Field label={t('اليوم', 'Day')}>
              <input type="number" inputMode="numeric" min="1" max="31" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
            </Field>
          </div>
          {people.length ? (
            <Field label={t('لمن؟ (اختياري)', 'For whom? (optional)')}>
              <select value={form.personId} onChange={(e) => setForm({ ...form, personId: e.target.value })}>
                <option value="">{t('بدون', 'None')}</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name || relationById(p.relation).label}</option>)}
              </select>
            </Field>
          ) : null}
          <div className="row">
            <button type="submit" className="btn primary grow" disabled={!!bad}>{t('حفظ', 'Save')}</button>
            <button type="button" className="btn" onClick={() => setForm(null)}>{t('إلغاء', 'Cancel')}</button>
          </div>
        </form>
      ) : null}
      {sorted.length === 0 && !form ? <p className="muted">{t('أضف مناسبة سنوية وسيظهر لك تنبيه في شاشة الكتابة قبلها بأسبوع.', 'Add a yearly occasion and you will see a reminder in the Write screen a week before it.')}</p> : null}
      <ul className="list">
        {sorted.map((o) => (
          <li key={o.id} className="list-item">
            <span className="grow"><b>{o.title}</b><small>{o.day} {monthName(en, o.month - 1)} · {occasionWhen(o.days, en ? 'en' : 'ar')}</small></span>
            <button type="button" className="link danger" onClick={() => app.setOccasions(occasions.filter((x) => x.id !== o.id))}>{t('حذف', 'Delete')}</button>
          </li>
        ))}
      </ul>
      <details className="adv">
        <summary>{t('مناسبات عامة تظهر في «اليوم»', 'Public occasions shown in Today')}</summary>
        {CALENDAR_EVENTS.map((ev) => (
          <Toggle key={ev.id} label={en ? ev.en : ev.title} checked={settings[ev.id] === true} onChange={(v) => app.setSettings({ [ev.id]: v })}
            hint={ev.approx ? t('حسب تقويم أم القرى، وقد يختلف يوماً عن الرؤية في بلدك.', 'Based on the Umm al-Qura calendar. It may differ by a day from local sighting.') : ev.weekday !== undefined ? t('تظهر كل يوم جمعة.', 'Shown every Friday.') : t('21 مارس.', '21 March.')} />
        ))}
      </details>
      <p className="meta">{t('التنبيه يظهر عند فتح التطبيق فقط. لا يوجد إشعار في الخلفية.', 'Reminders appear only when you open the app. There are no background notifications.')}</p>
    </section>
  );
}

export default function People({ app, settings, people, store, occasions, t = (ar) => ar }) {
  const en = settings.uiLanguage === 'en';
  const relLabel = (r) => labelIn(en ? 'en' : 'ar', RELATION_EN, r.id, r.label);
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
    setDraft(null); app.notify(t('تم الحفظ', 'Saved'));
  }
  function remove() {
    app.setPeople(people.filter((p) => p.id !== draft.id));
    app.db.removePersonData(draft.id); app.refreshStore();
    if (settings.selectedRecipientId === draft.id) app.setSettings({ selectedRecipientId: '' });
    setDraft(null); app.notify(t('تم الحذف', 'Deleted'));
  }

  if (draft) {
    const numberBad = draft.number.trim() !== '' && !waNumber(draft.number);
    const dialectLabel = (d) => labelIn(en ? 'en' : 'ar', DIALECT_EN, d.id, d.label);
    return (
      <form className="card" onSubmit={save}>
        <h2>{draft.id ? t('تعديل شخص', 'Edit person') : t('شخص جديد', 'New person')}</h2>
        <Field label={t('الاسم', 'Name')} hint={t('كما تناديه. يُستخدم داخل الرسالة.', 'As you call them. It is used in the message.')}>
          <input type="text" value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} dir="auto" autoComplete="off" />
        </Field>
        <Field label={t('العلاقة', 'Relationship')}>
          <select value={draft.relation} onChange={(e) => set({ relation: e.target.value })}>
            {RELATIONS.map((r) => <option key={r.id} value={r.id}>{relLabel(r)}</option>)}
          </select>
        </Field>
        <Field label={t('ذكّرني بالتواصل', 'Remind me to reach out')} hint={t('يظهر في شاشة «اليوم» عندما يمر هذا الوقت بدون رسالة.', 'Shows in Today when this much time passes without a message.')}>
          <select value={String(draft.cadenceDays)} onChange={(e) => set({ cadenceDays: Number(e.target.value) })}>
            {CADENCES.map((c) => <option key={c.days} value={c.days}>{en ? c.en : c.label}</option>)}
          </select>
        </Field>
        <Field label={t('رقم واتساب (اختياري)', 'WhatsApp number (optional)')} hint={numberBad ? t('اكتب الرقم بالصيغة الدولية، مثل 9715XXXXXXXX+', 'Use the international format, for example 9715XXXXXXXX+') : t('بالصيغة الدولية ليفتح المحادثة مباشرة.', 'In international format so the chat opens directly.')}>
          <input type="tel" inputMode="tel" dir="ltr" value={draft.number} onChange={(e) => set({ number: e.target.value })} maxLength={20} aria-invalid={numberBad} autoComplete="off" />
        </Field>
        <Field label={t('ملاحظات عنه (اختياري)', 'Notes about them (optional)')} hint={t('اهتمامات أو تفاصيل تجعل الرسالة شخصية.', 'Interests or details that make the message personal.')}>
          <textarea rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={400} dir="auto" />
        </Field>
        <fieldset className="memos">
          <legend className="field-label">{t('آخر أخباره', 'Latest news about them')}</legend>
          <p className="field-hint">{t('شيء تريد أن تتذكره وتسأل عنه، مثل: امتحانه الخميس. يبقى على جهازك، ويدخل في الرسالة فقط إذا اخترت الكتابة عنه.', 'Something you want to remember and ask about, for example: their exam on Thursday. It stays on your device and goes into a message only if you choose to write about it.')}</p>
          {(draft.memos || []).length ? (
            <ul className="list">
              {draft.memos.map((m) => (
                <li key={m.id} className="memo-row">
                  <span className="grow"><span dir="auto">{m.text}</span><small>{m.followUp ? (en ? 'Follow up on ' + monthName(true, Number(m.followUp.slice(5, 7)) - 1) + ' ' + Number(m.followUp.slice(8)) : 'متابعة يوم ' + Number(m.followUp.slice(8)) + ' ' + MONTHS[Number(m.followUp.slice(5, 7)) - 1]) : t('بدون موعد متابعة', 'No follow-up date')}</small></span>
                  <button type="button" className="link danger" onClick={() => set({ memos: draft.memos.filter((x) => x.id !== m.id) })}>{t('حذف', 'Delete')}</button>
                </li>
              ))}
            </ul>
          ) : null}
          {(draft.memos || []).length < MAX_MEMOS ? (
            <>
              <input type="text" aria-label={t('خبر جديد', 'New update')} placeholder={t('مثال: عنده مقابلة عمل', 'Example: has a job interview')} value={memo.text} onChange={(e) => setMemo({ ...memo, text: e.target.value })} maxLength={200} dir="auto" autoComplete="off" />
              <div className="memo-add">
                <label className="grow"><span className="field-hint">{t('ذكّرني أسأل يوم (اختياري)', 'Remind me to ask on (optional)')}</span>
                  <input type="date" value={memo.followUp} min={localISO()} onChange={(e) => setMemo({ ...memo, followUp: e.target.value })} />
                </label>
                <button type="button" className="btn" onClick={addMemo} disabled={!memo.text.trim()}>{t('إضافة', 'Add')}</button>
              </div>
            </>
          ) : <p className="field-hint">{t('وصلت للحد الأقصى', 'You have reached the limit')} ({MAX_MEMOS}). {t('احذف خبراً قديماً لتضيف جديداً.', 'Delete an old update to add a new one.')}</p>}
        </fieldset>
        <details className="adv">
          <summary>{t('خيارات متقدمة (اللهجة واللغة والنبرة)', 'Advanced options (dialect, language, tone)')}</summary>
        <div className="grid2">
          <Field label={t('اللهجة', 'Dialect')}>
            <select value={draft.dialect} onChange={(e) => set({ dialect: e.target.value })}>
              {DIALECTS.map((d) => <option key={d.id} value={d.id}>{dialectLabel(d)}</option>)}
            </select>
          </Field>
          <Field label={t('لغة الرسالة', 'Message language')}>
            <select value={draft.language} onChange={(e) => set({ language: e.target.value })}>
              <option value="">{t('تلقائي من الاسم', 'Automatic from name')}</option><option value="ar">{t('عربي', 'Arabic')}</option><option value="en">English</option>
            </select>
          </Field>
        </div>
        <Field label={t('نبرة خاصة (اختياري)', 'Custom tone (optional)')} hint={t('الافتراضي: ', 'Default: ') + relationById(draft.relation).tone}>
          <input type="text" value={draft.tone} onChange={(e) => set({ tone: e.target.value })} maxLength={160} dir="auto" />
        </Field>
        </details>
        <div className="row">
          <button type="submit" className="btn primary grow" disabled={numberBad}>{t('حفظ', 'Save')}</button>
          <button type="button" className="btn" onClick={() => setDraft(null)}>{t('إلغاء', 'Cancel')}</button>
        </div>
        {draft.id ? (
          confirmDelete
            ? <div className="row"><button type="button" className="btn danger grow" onClick={remove}>{t('تأكيد الحذف', 'Confirm delete')}</button><button type="button" className="btn" onClick={() => setConfirmDelete(false)}>{t('تراجع', 'Undo')}</button></div>
            : <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>{t('حذف هذا الشخص وأمثلة أسلوبه', 'Delete this person and their style examples')}</button>
        ) : null}
      </form>
    );
  }

  return (
    <>
      <section className="card">
        <div className="head-row"><h2>{t('الأشخاص', 'People')}</h2><button type="button" className="btn primary" onClick={() => edit(null)}>{t('+ إضافة', '+ Add')}</button></div>
        {people.length === 0 ? <p className="muted">{t('لا يوجد أشخاص بعد.', 'No people yet.')}</p> : null}
        <ul className="list">
          {people.map((p) => {
            const rel = relationById(p.relation);
            const last = store.lastContacted[p.id];
            return (
              <li key={p.id}>
                <button type="button" className="list-item" onClick={() => edit(p)}>
                  <Initial text={p.name || relLabel(rel)} />
                  <span className="grow"><b>{p.name || relLabel(rel)}</b><small>{relLabel(rel)}{last ? (en ? ' · last message ' + last : ' · آخر رسالة ' + last) : ''}</small></span>
                  <span className="muted" aria-hidden="true">{t('تعديل', 'Edit')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <Occasions app={app} settings={settings} people={people} occasions={occasions} t={t} />
      <p className="meta center">{t('الأسماء والأرقام محفوظة على هذا الجهاز فقط.', 'Names and numbers are stored on this device only.')}</p>
    </>
  );
}
