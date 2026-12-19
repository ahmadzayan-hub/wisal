import { cloneElement, useEffect, useId, useRef } from 'react';
import { waLink } from './lib/core.js';

const ICONS = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2c2.6.3 5 2.3 5 5.8" /></>,
  star: <polygon points="12 3.5 14.7 9 20.6 9.8 16.3 14 17.4 20 12 17.1 6.6 20 7.7 14 3.4 9.8 9.3 9" />,
  starFull: <polygon points="12 3.5 14.7 9 20.6 9.8 16.3 14 17.4 20 12 17.1 6.6 20 7.7 14 3.4 9.8 9.3 9" fill="currentColor" />,
  sliders: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
};
export function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}

// دائرة بأول حرف من الاسم، بدل الإيموجي الذي يختلف شكله من هاتف لآخر.
export function Initial({ text }) {
  const ch = Array.from(String(text || '').replace(/^ال/, '').trim())[0] || '؟';
  return <span className="ini" aria-hidden="true">{ch}</span>;
}

export function Chip({ active, onClick, children, disabled }) {
  return (
    <button type="button" className={'chip' + (active ? ' on' : '')} aria-pressed={!!active} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

// التلميح خارج الـ label ومربوط بـ aria-describedby حتى يبقى اسم الحقل قصيراً لقارئ الشاشة.
export function Field({ label, hint, children }) {
  const hintId = useId();
  return (
    <div className="field">
      <label>
        <span className="field-label">{label}</span>
        {hint ? cloneElement(children, { 'aria-describedby': hintId }) : children}
      </label>
      {hint ? <span id={hintId} className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span><b>{label}</b>{hint ? <small>{hint}</small> : null}</span>
    </label>
  );
}

// مربع نص يكبر مع المحتوى حتى تُقرأ الرسالة كاملة على الموبايل.
export function AutoTextarea({ value, onChange, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px';
  }, [value]);
  return <textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} rows={2} dir="auto" {...rest} />;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* المتصفح رفض أو غير مدعوم */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
}

// المشاركة بيد المستخدم: قائمة مشاركة النظام إن وُجدت، وإلا فتح واتساب بالنص جاهزاً.
// ترجع 'shared' أو 'opened' أو 'cancelled'.
export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  openWhatsApp(text, '');
  return 'opened';
}
export function openWhatsApp(text, number) {
  window.open(waLink(text, number), '_blank', 'noopener,noreferrer');
}
