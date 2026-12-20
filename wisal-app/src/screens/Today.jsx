import { todayItems, localISO, relationById } from '../lib/core.js';
import { Initial } from '../ui.jsx';

// شاشة «اليوم»: من يستحق رسالة اليوم ولماذا. كل شيء يُحسب على الجهاز عند فتح التطبيق.
export default function Today({ app, settings, people, store, occasions, t = (ar) => ar }) {
  const KIND_LABEL = { occasion: t('مناسبة', 'Occasion'), memo: t('متابعة', 'Follow-up'), due: t('حان وقت التواصل', 'Time to reach out') };
  const today = localISO();
  const items = todayItems({ people, occasions, settings, lastContacted: store.lastContacted, todayISO: today, lang: settings.uiLanguage === 'en' ? 'en' : 'ar' });
  const personOf = (id) => people.find((p) => p.id === id) || null;

  function write(item) { app.compose({ personId: item.personId, context: item.context }); }
  function contacted(item) {
    app.db.markContacted(item.personId, today); app.refreshStore();
    app.notify(t('تم التسجيل', 'Saved'));
  }
  function memoDone(item) {
    app.setPeople(people.map((p) => (p.id === item.personId ? { ...p, memos: (p.memos || []).filter((m) => m.id !== item.memoId) } : p)));
    app.notify(t('تمت المتابعة', 'Follow-up done'));
  }

  if (people.length === 0 && items.length === 0) {
    return (
      <section className="today-empty">
        <h2>{t('من تحب أن تبقى على تواصل معه؟', 'Who would you like to stay in touch with?')}</h2>
        <p className="muted">{t('أضف شخصاً واحداً، وستذكّرك هذه الشاشة به كل أسبوع وبمناسباته، وتكتب لك الرسالة.', 'Add one person. This screen will remind you of them each week and of their occasions, and help you write the message.')}</p>
        <div className="row">
          <button type="button" className="btn primary grow" onClick={() => app.go('people')}>{t('إضافة شخص', 'Add a person')}</button>
          <button type="button" className="btn" onClick={() => app.go('compose')}>{t('اكتب رسالة الآن', 'Write a message now')}</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <h2 className="today-title">{items.length ? t('اليوم', 'Today') : t('لا شيء ينتظرك اليوم', 'Nothing needs you today')}</h2>
      {items.length === 0 ? <p className="muted">{t('كل من تتابعهم راسلتهم في موعدهم. يمكنك كتابة رسالة في أي وقت.', 'You have reached everyone on time. You can write a message any time.')}</p> : null}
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
                  <button type="button" className="btn primary" onClick={() => write(item)}>{t('اكتب رسالة', 'Write a message')}</button>
                  {item.kind === 'due' ? <button type="button" className="btn" onClick={() => contacted(item)}>{t('تواصلنا', 'Reached out')}</button> : null}
                  {item.kind === 'memo' ? <button type="button" className="btn" onClick={() => memoDone(item)}>{t('تمت', 'Done')}</button> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="meta center">{t('هذه القائمة تظهر عند فتح التطبيق فقط. لا يوجد إشعار في الخلفية.', 'This list appears when you open the app. There are no background notifications.')}</p>
    </>
  );
}
