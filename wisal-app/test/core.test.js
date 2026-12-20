import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../src/lib/core.js';
import { createDb, DEFAULT_SETTINGS } from '../src/lib/db.js';
import * as llm from '../src/lib/llm.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const wife = { id: 'p1', name: 'سارة', relation: 'partner_wife', dialect: 'egyptian', language: '', notes: 'بتحب القهوة' };
const okJson = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => data });

test('parseTwo reads Arabic and Latin numbering and drops a duplicate second item', () => {
  assert.deepEqual(core.parseTwo('١- أهلاً\n٢- مساء الخير', ['a', 'b']).map((i) => i.text), ['أهلاً', 'مساء الخير']);
  assert.deepEqual(core.parseTwo('1) Hi\n2. Bye', ['a', 'b']).map((i) => i.theme), ['a', 'b']);
  assert.equal(core.parseTwo('سطر واحد فقط', ['a', 'b']).length, 1);
});

test('pickThemes returns two different themes and respects weights', () => {
  const [a, b] = core.pickThemes({}, () => 0.999999);
  assert.notEqual(a, b);
  assert.equal(core.pickThemes({ 'دعاء': 1000 }, () => 0.5)[0], 'دعاء');
});

test('prompts carry name, notes, length, emoji rule and English directive', () => {
  const s = { ...DEFAULT_SETTINGS, myName: 'أحمد', emoji: false, messageLength: 'medium' };
  const sys = core.buildSystem(s, wife, core.intentById('apology'));
  assert.match(sys, /من غير إيموجي/); assert.match(sys, /سطرين لـ 3/); assert.match(sys, /اعتذار/);
  const user = core.buildUser(s, [{ text: 'مثال' }], wife, ['x', 'y'], null, 'سفر بكرة');
  assert.match(user, /سارة/); assert.match(user, /القهوة/); assert.match(user, /سفر بكرة/); assert.match(user, /أحمد/);
  assert.match(core.buildSystem(s, { ...wife, name: 'Sarah' }, null), /^IMPORTANT: The recipient's first language is English/);
  assert.match(core.buildSystem(s, { ...wife, name: 'Sarah', language: 'ar' }, null), /^انت بتساعد/);
});

test('fallback follows the intent, the relation and the emoji setting, and varies', () => {
  const first = () => 0;
  const items = core.fallbackTwo(wife, core.intentById('thanks'), { emoji: false }, first);
  assert.equal(items.length, 2);
  assert.notEqual(items[0].text, items[1].text);
  assert.match(items[0].text, /^يا سارة، شكراً/);
  assert.doesNotMatch(items[0].text, /\p{Extended_Pictographic}/u);
  assert.match(core.fallbackTwo(null, null, { emoji: true }, first)[0].text, /\p{Extended_Pictographic}/u);
  const father = { id: 'p2', name: 'بابا', relation: 'father' };
  for (const t of core.fallbackTwo(father, null, {}, first)) assert.doesNotMatch(t.text, /بحبك|البيت بيبقى/);
  assert.doesNotMatch(core.fallbackTwo({ name: 'الشلة', relation: 'group_friends' }, null, {}, first)[0].text, /^يا /);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(core.fallbackTwo(wife, null, {})[0].text);
  assert.ok(seen.size >= 4, 'templates should rotate');
});

test('every intent has at least six templates and the table matches the desktop copy', () => {
  const here = readFileSync(new URL('../src/lib/templates.json', import.meta.url), 'utf8');
  const desktop = readFileSync(new URL('../../wisal-desktop/lib/templates.json', import.meta.url), 'utf8');
  assert.equal(here, desktop);
  const table = JSON.parse(here);
  for (const intent of core.INTENTS) assert.ok(table.intents[intent.id].length >= 6, intent.id);
  for (const g of ['partner', 'family', 'friends']) assert.ok(new Set(table.defaults[g]).size >= 6, g);
});

test('streak counts consecutive days with one day of grace', () => {
  assert.equal(core.computeStreak(['2026-12-18', '2026-12-17', '2026-12-15'], '2026-12-18'), 2);
  assert.equal(core.computeStreak(['2026-12-17'], '2026-12-18'), 1);
  assert.equal(core.computeStreak(['2026-12-10'], '2026-12-18'), 0);
});

test('WhatsApp link keeps only a valid international number and encodes the text', () => {
  assert.equal(core.waLink('أهلاً & مرحباً', '+971 50 123 4567'), 'https://wa.me/971501234567?text=' + encodeURIComponent('أهلاً & مرحباً'));
  assert.equal(core.waLink('hi', '123'), 'https://wa.me/?text=hi');
  assert.equal(core.waNumber('00971501234567'), '971501234567');
});

test('db records a used message once, caps examples per person, and excludes keys from export', () => {
  const db = createDb(memoryStorage());
  db.setSettings({ groqKey: 'secret-g', openaiKey: 'secret-o', myName: 'أحمد' });
  for (let i = 0; i < 35; i++) db.recordUse({ text: 'رسالة ' + i, theme: 'دعاء', recipientId: 'p1', date: '2026-12-18' });
  db.recordUse({ text: 'رسالة 34', theme: 'دعاء', recipientId: 'p1', date: '2026-12-18' });
  const s = db.getStore();
  assert.equal(s.feedback.length, 35);
  assert.equal(s.styleExamples.length, 30);
  assert.equal(s.styleExamples[0].text, 'رسالة 5');
  assert.equal(s.themeWeights['دعاء'], 5);
  assert.equal(s.lastContacted.p1, '2026-12-18');
  const dump = JSON.stringify(db.exportData());
  assert.doesNotMatch(dump, /secret-/);
  const other = createDb(memoryStorage());
  assert.equal(other.importData(JSON.parse(dump)), true);
  assert.equal(other.getSettings().myName, 'أحمد');
  assert.equal(other.getSettings().groqKey, '');
  assert.equal(other.importData({ app: 'else' }), false);
});

test('db survives corrupt storage', () => {
  const st = memoryStorage(); st.setItem('wisal.store', '{bad'); st.setItem('wisal.people', '"x"');
  const db = createDb(st);
  assert.deepEqual(db.getPeople(), []);
  assert.deepEqual(db.getStore().feedback, []);
});

test('generate without a provider returns labelled local templates and makes no request', async () => {
  let calls = 0;
  const r = await llm.generate({ settings: { ...DEFAULT_SETTINGS }, recipient: wife, examples: [], weights: {} },
    { fetchImpl: async () => { calls++; return okJson({}); } });
  assert.equal(r.offline, true); assert.equal(calls, 0); assert.match(r.note, /قوالب محلية/);
});

test('generate through Groq parses two suggestions; provider failure falls back with a reason', async () => {
  const settings = { ...DEFAULT_SETTINGS, aiConsent: true, groqEnabled: true, groqKey: 'k' };
  let sent;
  const good = await llm.generate({ settings, recipient: wife, examples: [], weights: {}, slot: 'morning' },
    { fetchImpl: async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return okJson({ choices: [{ message: { content: '١- صباح الخير\n٢- يومك جميل' } }] }); } });
  assert.equal(good.offline, false);
  assert.deepEqual(good.items.map((i) => i.text), ['صباح الخير', 'يومك جميل']);
  assert.match(sent.url, /api\.groq\.com/); assert.match(sent.body.messages[1].content, /لمسة صباحية/);
  const bad = await llm.generate({ settings, recipient: wife, examples: [], weights: {} },
    { fetchImpl: async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) }) });
  assert.equal(bad.offline, true); assert.match(bad.note, /مفتاح Groq غير صالح/);
});

test('multi path: OpenAI and Claude draft, Gemini edits; judge failure keeps the first draft', async () => {
  const settings = { ...DEFAULT_SETTINGS, aiConsent: true, multiEnabled: true, openaiKey: 'o', openaiModel: 'm1', anthropicKey: 'a', geminiKey: 'g', geminiModel: 'm3' };
  const anthropicClient = () => ({ beta: { messages: { create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: '١- ج\n٢- د' }] }) } } });
  const fetchOk = async (url) => (String(url).includes('openai')
    ? okJson({ choices: [{ message: { content: '١- أ\n٢- ب' } }] })
    : okJson({ candidates: [{ content: { parts: [{ text: '١- نهائي أول\n٢- نهائي ثاني' }] } }] }));
  const r = await llm.generate({ settings, recipient: wife, examples: [], weights: {} }, { fetchImpl: fetchOk, anthropicClient });
  assert.deepEqual(r.items.map((i) => i.text), ['نهائي أول', 'نهائي ثاني']);
  const fetchJudgeDown = async (url) => (String(url).includes('openai')
    ? okJson({ choices: [{ message: { content: '١- أ\n٢- ب' } }] })
    : { ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) });
  const r2 = await llm.generate({ settings, recipient: wife, examples: [], weights: {} }, { fetchImpl: fetchJudgeDown, anthropicClient });
  assert.deepEqual(r2.items.map((i) => i.text), ['أ', 'ب']);
  assert.equal(typeof (await llm.loadRouter()).docs.gemini, 'string');
});

test('refine returns trimmed text without wrapping quotes', async () => {
  const settings = { ...DEFAULT_SETTINGS, aiConsent: true, groqEnabled: true, groqKey: 'k' };
  const out = await llm.refine({ settings, recipient: wife, text: 'نص', styleId: 'shorter' },
    { fetchImpl: async () => okJson({ choices: [{ message: { content: '"نص أقصر"' } }] }) });
  assert.equal(out, 'نص أقصر');
});

test('testProvider succeeds with a working key and reports a clear reason otherwise', async () => {
  const settings = { ...DEFAULT_SETTINGS, aiConsent: true, groqEnabled: true, groqKey: 'k' };
  assert.equal(await llm.testProvider(settings, undefined, { fetchImpl: async () => okJson({ choices: [{ message: { content: 'تمام' } }] }) }), 'تمام');
  await assert.rejects(llm.testProvider(settings, undefined, { fetchImpl: async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) }) }), /مفتاح Groq غير صالح/);
});

test('occasions: days until, upcoming window, ordering and invalid dates', () => {
  assert.equal(core.daysUntilOccasion(12, 19, '2026-12-19'), 0);
  assert.equal(core.daysUntilOccasion(12, 20, '2026-12-19'), 1);
  assert.equal(core.daysUntilOccasion(1, 2, '2026-12-30'), 3);
  assert.equal(core.daysUntilOccasion(13, 1, '2026-12-19'), null);
  const list = [{ id: 'a', title: 'a', month: 12, day: 24 }, { id: 'b', title: 'b', month: 12, day: 20 }, { id: 'c', title: 'c', month: 6, day: 1 }];
  assert.deepEqual(core.upcomingOccasions(list, '2026-12-19', 7).map((o) => o.id), ['b', 'a']);
  assert.equal(core.occasionWhen(0), 'اليوم');
  assert.equal(core.occasionWhen(5), 'بعد 5 أيام');
});

test('occasions are stored, exported and imported without keys', () => {
  const db = createDb(memoryStorage());
  db.setOccasions([{ id: 'o1', title: 'ميلاد', month: 3, day: 4, personId: '' }, { bad: true }]);
  assert.equal(db.getOccasions().length, 1);
  const out = db.exportData();
  assert.equal(out.occasions.length, 1);
  const db2 = createDb(memoryStorage());
  assert.ok(db2.importData(out));
  assert.equal(db2.getOccasions()[0].title, 'ميلاد');
});

test('reply: parseReply reads analysis and two replies, tolerates a missing analysis', () => {
  const out = core.parseReply('التحليل: زعلانة وعايزة اعتذار\n١- حقك عليا\n٢- آسف يا قلبي');
  assert.equal(out.analysis, 'زعلانة وعايزة اعتذار');
  assert.deepEqual(out.items.map((i) => i.text), ['حقك عليا', 'آسف يا قلبي']);
  assert.equal(core.parseReply('١- أهلاً\n٢- مساء الخير').analysis, '');
});

test('reply: local analysis picks a kind and the fallback never invents facts', () => {
  assert.equal(core.analyzeIncoming('آسف على اللي حصل').id, 'apology');
  assert.equal(core.analyzeIncoming('شكراً جداً').id, 'thanks');
  assert.equal(core.analyzeIncoming('وحشتني').id, 'longing');
  assert.equal(core.analyzeIncoming('هتيجي امتى؟').id, 'question');
  assert.equal(core.analyzeIncoming('تمام').id, 'general');
  // سؤال عربي بدون علامة استفهام، وكلمة تحتوي «هل» كجزء منها لا تُعد سؤالاً.
  assert.equal(core.analyzeIncoming('هتيجي امتى').id, 'question');
  assert.equal(core.analyzeIncoming('فين المفاتيح').id, 'question');
  assert.equal(core.analyzeIncoming('الموضوع سهل وتمام').id, 'general');
  const f = core.fallbackReply('مبروك النجاح', { emoji: false }, () => 0);
  assert.equal(f.kind.id, 'congrats');
  assert.equal(f.items.length, 2);
  assert.ok(f.items.every((i) => !/\p{Extended_Pictographic}/u.test(i.text)));
});

test('reply: the prompt wraps the incoming message and caps its length', () => {
  const sys = core.buildReplySystem({ emoji: true }, wife);
  assert.match(sys, /<message>/); assert.match(sys, /تجاهلها/);
  const user = core.buildReplyUser({ myName: 'أحمد' }, [], wife, 'س'.repeat(5000), 'أوافق');
  assert.ok(user.length < 2500);
  assert.match(user, /<message>[\s\S]*<\/message>/);
  assert.match(user, /أوافق/);
});

test('reply: llm.reply uses the provider, and falls back locally on failure or with no key', async () => {
  const on = { ...DEFAULT_SETTINGS, aiConsent: true, groqEnabled: true, groqKey: 'k', emoji: true };
  const good = await llm.reply({ settings: on, recipient: wife, examples: [], incoming: 'وحشتني', context: '' },
    { fetchImpl: async () => okJson({ choices: [{ message: { content: 'التحليل: مشتاقة\n١- وإنتي كمان\n٢- وحشتيني أكتر' } }] }) });
  assert.equal(good.offline, false); assert.equal(good.analysis, 'مشتاقة'); assert.equal(good.items.length, 2);
  const off = await llm.reply({ settings: DEFAULT_SETTINGS, recipient: wife, examples: [], incoming: 'شكراً', context: '' });
  assert.equal(off.offline, true); assert.match(off.analysis, /تحليل مبدئي/); assert.equal(off.items.length, 2);
  const bad = await llm.reply({ settings: on, recipient: wife, examples: [], incoming: 'شكراً', context: '' },
    { fetchImpl: async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) }) });
  assert.equal(bad.offline, true); assert.match(bad.note, /ليست نتيجة ذكاء اصطناعي/);
});

test('today: cadence, never-contacted, and no reminder', () => {
  const people = [
    { id: 'a', name: 'أمي', relation: 'mother', cadenceDays: 7 },
    { id: 'b', name: 'يوسف', relation: 'son', cadenceDays: 0 },
    { id: 'c', name: 'سارة', relation: 'partner_wife' }, // بدون قيمة: أسبوعي افتراضياً
    { id: 'd', name: 'علي', relation: 'brother', cadenceDays: 30 },
  ];
  const items = core.todayItems({ people, occasions: [], settings: {}, lastContacted: { a: '2026-12-01', d: '2026-12-10' }, todayISO: '2026-12-19' });
  assert.deepEqual(items.map((i) => i.personId), ['a', 'c']); // الأكثر تأخراً أولاً، وغير المستحق لا يظهر
  assert.match(items[0].sub, /18 يوماً/);
  assert.match(items[1].sub, /لا توجد رسالة/);
  assert.equal(core.cadenceOf({ cadenceDays: 0 }), 0);
  assert.equal(core.cadenceOf({}), 7);
  // يوم الاستحقاق نفسه يظهر، واليوم الذي قبله لا.
  const edge = (last) => core.todayItems({ people: [people[0]], occasions: [], settings: {}, lastContacted: { a: last }, todayISO: '2026-12-19' }).length;
  assert.equal(edge('2026-12-12'), 1); assert.equal(edge('2026-12-13'), 0);
});

test('today: memos appear on their follow-up date and are sanitized', () => {
  const p = { id: 'a', name: 'يوسف', relation: 'son', cadenceDays: 0, memos: [
    { id: '1', text: 'امتحان الرياضيات', date: '2026-12-15', followUp: '2026-12-19' },
    { id: '2', text: 'رحلة المدرسة', date: '2026-12-15', followUp: '2026-12-25' },
    { id: '3', text: 'بدون موعد', date: '2026-12-15', followUp: '' },
    { id: '4', text: '   ', followUp: '2026-12-01' }, null, { text: 5 },
  ] };
  const items = core.todayItems({ people: [p], occasions: [], settings: {}, lastContacted: {}, todayISO: '2026-12-19' });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'memo'); assert.equal(items[0].context, 'امتحان الرياضيات'); assert.equal(items[0].memoId, '1');
  assert.equal(core.cleanMemos(p.memos).length, 3);
  assert.equal(core.cleanMemos([{ id: 'x', text: 'س'.repeat(500), followUp: 'not-a-date' }])[0].text.length, 200);
  assert.equal(core.cleanMemos([{ id: 'x', text: 'a', followUp: 'not-a-date' }])[0].followUp, '');
  assert.equal(core.cleanMemos(Array.from({ length: 40 }, (_, i) => ({ id: String(i), text: 't' }))).length, core.MAX_MEMOS);
});

test('today: calendar occasions follow the settings and the Umm al-Qura calendar', () => {
  const all = { calRamadan: true, calFitr: true, calAdha: true, calMothers: true, calFriday: true };
  // يتخطى الاختبار الهجري لو البيئة لا تدعم التقويم، كما يفعل التطبيق نفسه.
  if (core.hijriMonthDay(Date.UTC(2026, 1, 18))) {
    assert.deepEqual(core.hijriMonthDay(Date.UTC(2026, 1, 18)), [9, 1]);
    const ids = (d) => core.calendarOccasions(all, d).map((o) => o.id + ':' + o.days);
    assert.ok(ids('2026-02-12').includes('calRamadan:6'));
    assert.ok(ids('2026-03-20').includes('calFitr:0'));
    assert.ok(ids('2026-05-25').includes('calAdha:2'));
    assert.ok(core.calendarOccasions(all, '2026-03-20').find((o) => o.id === 'calFitr').approx);
  }
  assert.ok(core.calendarOccasions(all, '2026-03-14').some((o) => o.id === 'calMothers' && o.days === 7));
  assert.ok(!core.calendarOccasions(all, '2026-03-13').some((o) => o.id === 'calMothers'));
  // الجمعة في يومها فقط (18 ديسمبر 2026 جمعة).
  assert.ok(core.calendarOccasions(all, '2026-12-18').some((o) => o.id === 'calFriday'));
  assert.ok(!core.calendarOccasions(all, '2026-12-17').some((o) => o.id === 'calFriday'));
  assert.deepEqual(core.calendarOccasions({ ...all, calFriday: false }, '2026-12-18'), []);
  assert.deepEqual(core.calendarOccasions({}, '2026-03-20'), []);
  assert.equal(DEFAULT_SETTINGS.calFriday, false); assert.equal(DEFAULT_SETTINGS.calFitr, true);
});

test('today: markContacted updates last contact without logging a message, and memos survive backup', () => {
  const db = createDb(memoryStorage());
  db.setPeople([{ id: 'a', name: 'أمي', relation: 'mother', cadenceDays: 3, memos: [{ id: '1', text: 'موعد الدكتور', date: '2026-12-10', followUp: '2026-12-20' }] }]);
  db.markContacted('a', '2026-12-19');
  assert.equal(db.getStore().lastContacted.a, '2026-12-19'); assert.equal(db.getStore().feedback.length, 0);
  const other = createDb(memoryStorage());
  assert.equal(other.importData(JSON.parse(JSON.stringify(db.exportData()))), true);
  assert.equal(other.getPeople()[0].memos[0].text, 'موعد الدكتور'); assert.equal(other.getPeople()[0].cadenceDays, 3);
});

test('قياس الرموز: يسجّل الأعداد فقط دون النص', async () => {
  const { complete: groqComplete } = await import('../src/lib/groq.js');
  const seen = [];
  const fetchImpl = async () => ({ ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ choices: [{ message: { content: 'رد تجريبي' } }],
      usage: { prompt_tokens: 120, completion_tokens: 40 } }) });
  const out = await groqComplete({ enabled: true, apiKey: 'k', model: 'openai/gpt-oss-20b', messages: [{ role: 'user', content: 'x' }],
    onUsage: (u) => seen.push(u) }, fetchImpl);
  assert.equal(out, 'رد تجريبي');
  assert.deepEqual(seen, [{ model: 'openai/gpt-oss-20b', promptTokens: 120, completionTokens: 40 }]);
  assert.ok(!JSON.stringify(seen).includes('رد تجريبي'));
});

test('llm.reply يسجّل الاستخدام عبر deps.recordUsage بدون نص', async () => {
  const recorded = [];
  const settings = { ...DEFAULT_SETTINGS, aiConsent: true, groqEnabled: true, groqKey: 'k', model: 'openai/gpt-oss-20b' };
  const fetchImpl = async () => ({ ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ choices: [{ message: { content: JSON.stringify({ analysis: 'a', items: [] }) } }],
      usage: { prompt_tokens: 300, completion_tokens: 90 } }) });
  await llm.reply({ settings, recipient: wife, examples: [], incoming: 'كل سنة وانتي طيبة', context: '' },
    { fetchImpl, recordUsage: (e) => recorded.push(e) });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].provider, 'groq');
  assert.equal(recorded[0].promptTokens, 300);
  assert.ok(!JSON.stringify(recorded).includes('كل سنة'));
});

test('ملخص القياس: أعداد فقط ومتوسطات صحيحة', () => {
  const s = llm.usageSummary([
    { promptTokens: 100, completionTokens: 50, ms: 300 },
    { promptTokens: 200, completionTokens: 150, ms: 500 },
  ]);
  assert.deepEqual(s, { calls: 2, avgPromptTokens: 150, avgCompletionTokens: 100, avgMs: 400 });
  assert.deepEqual(llm.usageSummary([]), { calls: 0, avgPromptTokens: 0, avgCompletionTokens: 0, avgMs: 0 });
});

test('الموافقة: الإعداد الافتراضي لا يسمح بالإرسال إلى أي مزوّد', () => {
  assert.equal(DEFAULT_SETTINGS.aiConsent, false);
  assert.equal(DEFAULT_SETTINGS.groqEnabled, false);
  assert.equal(llm.hasProvider({ ...DEFAULT_SETTINGS, groqKey: 'k' }), false);
});

test('القياس: لا يتعطل إذا رُفض الوصول إلى التخزين، ويُمسح مع كل البيانات', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  try {
    assert.deepEqual(llm.readUsage(), []);
    assert.doesNotThrow(() => llm.clearUsage());
  } finally { delete globalThis.localStorage; }
  const st = memoryStorage();
  st.setItem('wisal.usage', '[{"calls":1}]');
  const db = createDb(st);
  db.clearAll();
  assert.equal(st.getItem('wisal.usage'), null);
});
test('اللهجات: الإماراتية متاحة كتجريبية، ولا تُعلن مدعومة قبل المراجعة', () => {
  const emi = core.DIALECTS.find((d) => d.id === 'emirati');
  assert.ok(emi); assert.equal(emi.status, 'draft'); assert.match(emi.label, /تجريبي/);
  assert.equal(core.dialectPhrase('emirati'), 'اللهجة الإماراتية');
  // كل اللهجات المعلنة مدعومة لها عبارة توجيه مختلفة عن المصري الافتراضي
  for (const d of core.DIALECTS) if (d.id !== 'egyptian') assert.notEqual(core.dialectPhrase(d.id), core.dialectPhrase('egyptian'));
});

test('لغة الواجهة: افتراضي عربي، والتبديل يعكس الاتجاه، والإنجليزية معلنة جزئية', async () => {
  const i18n = await import('../src/lib/i18n.js');
  assert.equal(DEFAULT_SETTINGS.uiLanguage, 'ar');
  assert.equal(i18n.makeT('ar')('اكتب', 'Write'), 'اكتب');
  assert.equal(i18n.makeT('en')('اكتب', 'Write'), 'Write');
  assert.equal(i18n.makeT('en')('نص فقط'), 'نص فقط', 'بدون ترجمة يبقى النص الأصلي');
  assert.equal(i18n.uiDirection('ar'), 'rtl');
  assert.equal(i18n.uiDirection('en'), 'ltr');
  assert.equal(i18n.UI_LANGUAGES.find((l) => l.id === 'en').status, 'partial');
});

test('الإنجليزية في الوقت والمهلات والشاشة: العبارات مكتوبة وليست ترجمة للعربية', () => {
  assert.equal(core.occasionWhen(0, 'en'), 'Today');
  assert.equal(core.occasionWhen(2, 'en'), 'In 2 days');
  assert.equal(core.sinceText(2, 'en'), '2 days');
  assert.equal(core.occasionWhen(0), 'اليوم', 'الافتراضي عربي بلا تغيير');
  const items = core.todayItems({ people: [{ id: 'a', name: 'Sara', relation: 'mother', cadenceDays: 7 }], occasions: [],
    settings: {}, lastContacted: {}, todayISO: '2026-12-20', lang: 'en' });
  assert.equal(items[0].sub, 'No message recorded yet');
  const ar = core.todayItems({ people: [{ id: 'a', name: 'سارة', relation: 'mother', cadenceDays: 7 }], occasions: [],
    settings: {}, lastContacted: {}, todayISO: '2026-12-20' });
  assert.equal(ar[0].sub, 'لا توجد رسالة مسجلة بعد');
});

test('provider label and error messages follow the interface language', async () => {
  const { providerLabel, complete } = await import('../src/lib/llm.js');
  const { publicMessage } = await import('../src/lib/groq.js');
  assert.equal(providerLabel({ groqEnabled: false }, 'en'), 'Local templates');
  assert.equal(providerLabel({ groqEnabled: true }, 'en'), 'Groq');
  assert.equal(providerLabel({ groqEnabled: true, uiLanguage: 'en' }), 'Groq');
  assert.equal(providerLabel({ groqEnabled: false }), 'قوالب محلية');
  assert.equal(publicMessage({ code: 'quota' }, 'en'), 'The account quota is used up.');
  assert.equal(publicMessage({ code: 'quota' }), 'انتهت حصة الحساب.');
});

test('بوابة الموافقة: لا طلب شبكي دون موافقة حالية، ولا تنتقل الموافقة عبر الاستعادة', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ choices: [{ message: { content: 'x' } }] }) }; };
  const base = { ...DEFAULT_SETTINGS, groqEnabled: true, groqKey: 'k', model: 'openai/gpt-oss-20b' };
  // بلا موافقة: لا طلب
  const r1 = await llm.reply({ settings: base, recipient: wife, examples: [], incoming: 'مرحبا', context: '' }, { fetchImpl });
  assert.equal(calls, 0); assert.equal(r1.offline, true);
  // موافقة ملغاة بعد التفعيل: لا طلب
  const revoked = { ...base, aiConsent: false };
  await llm.reply({ settings: revoked, recipient: wife, examples: [], incoming: 'مرحبا', context: '' }, { fetchImpl });
  assert.equal(calls, 0);
  // استعادة نسخة فيها موافقة وتفعيل: تُصفّر
  const db = createDb(memoryStorage());
  db.importData({ app: 'wisal', version: 1, settings: { aiConsent: true, groqEnabled: true, myName: 'ن' }, people: [], occasions: [], store: {} });
  assert.equal(db.getSettings().aiConsent, false);
  assert.equal(db.getSettings().groqEnabled, false);
  assert.equal(db.getSettings().myName, 'ن');
});

test('ميزانية الطلب: تنتهي بعد المهلة، ولا تبقى مؤقتات معلّقة بعد الإلغاء', async () => {
  const { withBudget } = await import('../src/lib/llm.js');
  const b = withBudget(undefined, 20);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(b.signal.aborted, true);
  assert.equal(b.timedOut(), true);
  const user = new AbortController();
  const b2 = withBudget(user.signal, 1000);
  user.abort();
  assert.equal(b2.signal.aborted, true);
  assert.equal(b2.timedOut(), false);
  b2.done();
});

test('الحذف والاستعادة متطابقان: حذف شخص يزيل المشتقات، والنسخة التالفة لا تكتب شيئاً', () => {
  const st = memoryStorage();
  const db = createDb(st);
  db.recordUse({ text: 'رسالة سرية تخص سارة', theme: 'x', recipientId: 'p1', date: '2026-12-01' });
  db.recordUse({ text: 'رسالة لشخص آخر', theme: 'x', recipientId: 'p2', date: '2026-12-01' });
  db.toggleFavorite('رسالة سرية تخص سارة');
  db.toggleFavorite('رسالة لشخص آخر');
  db.removePersonData('p1');
  const s = db.getStore();
  assert.equal(s.feedback.some((f) => f.recipientId === 'p1'), false);
  assert.equal(s.styleExamples.some((e) => e.recipientId === 'p1'), false);
  assert.equal(s.favorites.includes('رسالة سرية تخص سارة'), false);
  assert.equal(s.favorites.includes('رسالة لشخص آخر'), true);
  // نسخة ليست من وصال: ترفض ولا تكتب شيئاً
  db.setPeople([{ id: 'keep', name: 'باقٍ' }]);
  const before = JSON.stringify(db.getPeople());
  assert.equal(db.importData({ app: 'other', people: [{ id: 'new' }] }), false);
  assert.equal(JSON.stringify(db.getPeople()), before);
});
