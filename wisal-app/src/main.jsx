import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource/noto-naskh-arabic/arabic-400.css';
import './styles.css';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

// التثبيت والعمل بدون اتصال. يُسجَّل في نسخة الإنتاج فقط حتى لا يخزّن ملفات التطوير.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/app/sw.js', { scope: '/app' }).catch(() => {});
  });
}
