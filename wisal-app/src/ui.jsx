import { cloneElement, useEffect, useId, useRef } from 'react';
import { waLink } from './lib/core.js';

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
