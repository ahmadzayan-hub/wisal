// اختيار المسار: المتعدد لو مفعّل، وإلا Groq. لا تحويل تلقائي بين المسارين.
import * as groq from './groq.js';
// المسار المتعدد يُحمَّل عند الحاجة فقط: مكتبة Claude كبيرة ولا داعي لتنزيلها لمن لا يستخدمها.
export const loadRouter = () => import('./router.js');
import { buildSystem, buildUser, refineMessages, pickThemes, parseTwo, fallbackTwo, intentById, buildReplySystem, buildReplyUser, parseReply, fallbackReply } from './core.js';

// قياس الاستخدام: أرقام فقط (المزود، النموذج، عدد الرموز، الزمن). لا يُحفظ أي نص.
const USAGE_KEY = 'wisal.usage';
const USAGE_MAX = 500;
export function recordUsage(entry, deps = {}) {
  if (deps.recordUsage) return deps.recordUsage(entry);
  try {
    const store = globalThis.localStorage;
    if (!store) return;
    const list = JSON.parse(store.getItem(USAGE_KEY) || '[]');
    list.push(entry);
    store.setItem(USAGE_KEY, JSON.stringify(list.slice(-USAGE_MAX)));
  } catch (_) { /* القياس لا يعطّل الرد */ }
}
export function readUsage(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    return JSON.parse(store?.getItem(USAGE_KEY) || '[]');
  } catch (_) { return []; }
}
// ملخص محلي للقياس: أعداد فقط. يُستخدم في شاشة الإعدادات لمرحلة التجربة.
export function usageSummary(list) {
  const n = list.length;
  const sum = (k) => list.reduce((a, e) => a + (Number(e[k]) || 0), 0);
  return { calls: n, avgPromptTokens: n ? Math.round(sum('promptTokens') / n) : 0,
    avgCompletionTokens: n ? Math.round(sum('completionTokens') / n) : 0,
    avgMs: n ? Math.round(sum('ms') / n) : 0 };
}
export function clearUsage(storage) {
  try { (storage ?? globalThis.localStorage)?.removeItem(USAGE_KEY); } catch (_) { /* لا شيء */ }
}
export function hasProvider(s) {
  if (s.aiConsent !== true) return false;
  if (s.multiEnabled) return !!((s.openaiKey && s.openaiModel) || (s.anthropicKey && s.anthropicModel));
  return !!(s.groqEnabled && s.groqKey);
}
// لغة الرسائل تتبع لغة الواجهة. الافتراضي عربي.
export const langOf = (s) => (s && s.uiLanguage === 'en' ? 'en' : 'ar');
export function providerLabel(s, lang = langOf(s)) {
  if (s.multiEnabled) return lang === 'en' ? 'OpenAI and Claude, then Gemini' : 'OpenAI و Claude ثم Gemini';
  if (lang === 'en') return s.groqEnabled ? 'Groq' : 'Local templates';
  return s.groqEnabled ? 'Groq' : 'قوالب محلية';
}

// ميزانية واحدة لكل طلب: مهلة شاملة تُنهي الطلب إن تعطّل المزوّد، وتُلغى مع إلغاء المستخدم.
export const REQUEST_BUDGET_MS = 30000;
export function withBudget(signal, ms = REQUEST_BUDGET_MS) {
  const c = new AbortController();
  let fired = false;
  const timer = setTimeout(() => { fired = true; c.abort(); }, ms);
  const onAbort = () => c.abort();
  if (signal) { if (signal.aborted) c.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  return {
    signal: c.signal,
    timedOut: () => fired && !(signal && signal.aborted),
    done: () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', onAbort); },
  };
}

export async function complete(settings, messages, temperature, signal, deps = {}) {
  // البوابة الوحيدة لأي استدعاء شبكي: موافقة حالية ومفعّلة وقت الإرسال، وليس لقطة قديمة.
  if (settings.aiConsent !== true) {
    const e = new Error(langOf(settings) === 'en' ? 'Consent to send text is not enabled. Nothing was sent.' : 'لم تُفعَّل موافقة إرسال النص. لم يُرسل شيء.');
    e.code = 'consent';
    throw e;
  }
  const budget = withBudget(signal);
  signal = budget.signal;
  let source = groq;
  try {
    if (settings.multiEnabled) {
      const router = await loadRouter().catch(() => { const e = new Error('network'); e.code = 'network'; throw e; });
      source = router;
      return await router.complete({ enabled: true, messages, signal,
        openai: { apiKey: settings.openaiKey, model: settings.openaiModel },
        anthropic: { apiKey: settings.anthropicKey, model: settings.anthropicModel },
        gemini: { apiKey: settings.geminiKey, model: settings.geminiModel } }, deps);
    }
    const startedAt = Date.now();
    return await groq.complete({ enabled: settings.groqEnabled, apiKey: settings.groqKey, model: settings.model,
      messages, temperature, signal,
      onUsage: (u) => recordUsage({ provider: 'groq', ...u, ms: Date.now() - startedAt, at: new Date().toISOString().slice(0, 10) }, deps) },
      deps.fetchImpl);
  } catch (error) {
    const code = budget.timedOut() ? 'timeout' : error.code;
    const safe = new Error(source.publicMessage({ ...error, code }, langOf(settings)));
    safe.code = code;
    throw safe;
  } finally {
    budget.done();
  }
}

// يرجّع اقتراحين. عند الفشل يرجّع قوالب محلية مع سبب واضح، ولا يدّعي أنها من الذكاء الاصطناعي.
export async function generate({ settings, recipient, examples, weights, intentId, slot, context, signal }, deps = {}) {
  const intent = intentById(intentId);
  const themes = intent ? [intent.label, intent.label] : pickThemes(weights, deps.random);
  let ctx = context || '';
  if (slot === 'morning') ctx = ('لمسة صباحية (صباح الخير). ' + ctx).trim();
  else if (slot === 'evening') ctx = ('لمسة مسائية (تصبح على خير). ' + ctx).trim();
  if (!hasProvider(settings)) {
    return { items: fallbackTwo(recipient, intent, settings, deps.random), offline: true,
      note: langOf(settings) === 'en' ? 'No AI provider is enabled yet. These are ready-made local templates. Edit them before sending.' : 'لم يُفعَّل مزوّد ذكاء اصطناعي بعد. هذه قوالب محلية جاهزة، عدّلها قبل الإرسال.' };
  }
  try {
    const raw = await complete(settings, [
      { role: 'system', content: buildSystem(settings, recipient, intent) },
      { role: 'user', content: buildUser(settings, examples, recipient, themes, intent, ctx) },
    ], 0.8, signal, deps);
    return { items: parseTwo(raw, themes), offline: false, note: null };
  } catch (e) {
    if (e.code === 'cancelled') throw e;
    return { items: fallbackTwo(recipient, intent, settings, deps.random), offline: true,
      note: langOf(settings) === 'en' ? e.message + ' These are local templates, not AI output. Review them before sending.' : e.message + ' هذه قوالب محلية وليست نتيجة ذكاء اصطناعي. راجعها قبل الإرسال.' };
  }
}

// رد على رسالة وصلت: تحليل ثم ردّان. بدون مزوّد أو عند الفشل: تحليل مبدئي بكلمات مفتاحية وقوالب محلية.
export async function reply({ settings, recipient, examples, incoming, context, signal }, deps = {}) {
  const local = (note) => {
    const f = fallbackReply(incoming, settings, deps.random);
    const en = langOf(settings) === 'en';
    return { analysis: en ? 'Preliminary keyword analysis: it looks like ' + f.kind.label + '.' : 'تحليل مبدئي بالكلمات المفتاحية: يبدو أنها ' + f.kind.label + '.', items: f.items, offline: true, note };
  };
  if (!hasProvider(settings)) return local(langOf(settings) === 'en' ? 'These are general ready-made replies. Turn on AI so it understands the message and replies accurately.' : 'هذه ردود جاهزة عامة. فعّل الذكاء الاصطناعي ليفهم الرسالة ويرد عليها بدقة.');
  try {
    const raw = await complete(settings, [
      { role: 'system', content: buildReplySystem(settings, recipient) },
      { role: 'user', content: buildReplyUser(settings, examples, recipient, incoming, context) },
    ], 0.7, signal, deps);
    const out = parseReply(raw);
    return { ...out, offline: false, note: null };
  } catch (e) {
    if (e.code === 'cancelled') throw e;
    return local(e.message + (langOf(settings) === 'en' ? ' These are general ready-made replies, not AI output.' : ' هذه ردود جاهزة عامة وليست نتيجة ذكاء اصطناعي.'));
  }
}

export async function refine({ settings, recipient, text, styleId, signal }, deps = {}) {
  const out = await complete(settings, refineMessages(text, styleId, recipient), 0.7, signal, deps);
  return String(out).trim().replace(/^["«]|["»]$/g, '').trim();
}

// اختبار المفتاح بطلب قصير جداً. يرجّع نصاً عند النجاح، ويرمي خطأ برسالة واضحة عند الفشل.
export async function testProvider(settings, signal, deps = {}) {
  return complete(settings, [
    { role: 'system', content: 'رد بكلمة واحدة فقط.' },
    { role: 'user', content: 'اكتب كلمة: تمام' },
  ], 0, signal, deps);
}
