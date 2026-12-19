import { todayItems, localISO, relationById } from '../lib/core.js';
import { Initial } from '../ui.jsx';

const KIND_LABEL = { occasion: 'مناسبة', memo: 'متابعة', due: 'حان وقت التواصل' };

// شاشة «اليوم»: من يستحق رسالة اليوم ولماذا. كل شيء يُحسب على الجهاز عند فتح التطبيق.
export default function Today({ app, settings, people, store, occasions }) {
  const today = localISO();
  const items = todayItems({ people, occasions, settings, lastContacted: store.lastContacted, todayISO: today });
  const personOf = (id) => people.find((p) => p.id === id) || null;

  function write(item) { app.compose({ personId: item.personId, context: item.context }); }
  function contacted(item) {
    app.db.markContacted(item.personId, today); app.refreshStore();
    app.notify('تم التسجيل');
  }
  function memoDone(item) {
    app.setPeople(people.map((p) => (p.id === item.personId ? { ...p, memos: (p.memos || []).filter((m) => m.id !== item.memoId) } : p)));
    app.notify('تمت المتابعة');
  }

  if (people.length === 0 && items.length === 0) {
    return (
      <section className="today-empty">
        <h2>من تحب أن تبقى على تواصل معه؟</h2>
        <p className="muted">أضف شخصاً واحداً، وستذكّرك هذه الشاشة به كل أسبوع وبمناسباته، وتكتب لك الرسالة.</p>
        <div className="row">
          <button type="button" className="btn primary grow" onClick={() => app.go('people')}>إضافة شخص</button>
          <button type="button" className="btn" onClick={() => app.go('compose')}>اكتب رسالة الآن</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <h2 className="today-title">{items.length ? 'اليوم' : 'لا شيء ينتظرك اليوم'}</h2>
      {items.length === 0 ? <p className="muted">كل من تتابعهم راسلتهم في موعدهم. يمكنك كتابة رسالة في أي وقت.</p> : null}
      <ul className="today">
        {items.map((item) => {
          const person = personOf(item.personId);
          return (
            <li key={item.key} className={'today-item ' + item.kind}>
              <Initial text={person ? (person.name || relationById(person.relation).label) : item.title} />
              <div className="today-body">
                <small>{KIND_LABEL[item.kind]}</small>
                <b>{item.title}</b>
                <span className="muted">{item.sub}</span>
                <div className="today-actions">
                  <button type="button" className="btn primary" onClick={() => write(item)}>اكتب رسالة</button>
                  {item.kind === 'due' ? <button type="button" className="btn" onClick={() => contacted(item)}>تواصلنا</button> : null}
                  {item.kind === 'memo' ? <button type="button" className="btn" onClick={() => memoDone(item)}>تمت</button> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="meta center">هذه القائمة تظهر عند فتح التطبيق فقط. لا يوجد إشعار في الخلفية.</p>
    </>
  );
}
