import { useState } from 'react';
import { relationById } from '../lib/core.js';
import { copyText, shareText } from '../ui.jsx';

export default function Library({ app, people, store }) {
  const [view, setView] = useState('favorites');
  const nameOf = (id) => { const p = people.find((x) => x.id === id); return p ? (p.name || relationById(p.relation).label) : ''; };
  const copy = async (text) => app.notify((await copyText(text)) ? 'تم النسخ' : 'تعذّر النسخ.');
  const history = store.feedback.map((f, index) => ({ ...f, index })).reverse();

  return (
    <section className="pane-flat">
      <div className="seg" role="group" aria-label="عرض">
        <button type="button" className={view === 'favorites' ? 'on' : ''} aria-pressed={view === 'favorites'} onClick={() => setView('favorites')}>المفضلة ({store.favorites.length})</button>
        <button type="button" className={view === 'history' ? 'on' : ''} aria-pressed={view === 'history'} onClick={() => setView('history')}>السجل ({history.length})</button>
      </div>
      {view === 'favorites' ? (
        store.favorites.length === 0 ? <p className="muted">اضغط النجمة على أي اقتراح ليُحفظ هنا.</p> : (
          <ul className="list">
            {store.favorites.slice().reverse().map((text) => (
              <li key={text} className="sheet sheet-static">
                <p dir="auto" className="sheet-text">{text}</p>
                <div className="row">
                  <button type="button" className="btn primary grow" onClick={() => shareText(text)}>مشاركة</button>
                  <button type="button" className="btn" onClick={() => copy(text)}>نسخ</button>
                  <button type="button" className="btn" onClick={() => { app.db.toggleFavorite(text); app.refreshStore(); }}>إزالة</button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        history.length === 0 ? <p className="muted">الرسائل التي تشاركها أو تنسخها تظهر هنا.</p> : (
          <ul className="list">
            {history.map((f) => (
              <li key={f.index} className="sheet sheet-static">
                <small className="sheet-kind">{f.date}{nameOf(f.recipientId) ? ' · ' + nameOf(f.recipientId) : ''}{f.theme ? ' · ' + f.theme : ''}</small>
                <p dir="auto" className="sheet-text">{f.finalText}</p>
                <div className="row">
                  <button type="button" className="btn grow" onClick={() => copy(f.finalText)}>نسخ</button>
                  <button type="button" className="btn" onClick={() => { app.db.deleteHistory(f.index); app.refreshStore(); }}>حذف</button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
