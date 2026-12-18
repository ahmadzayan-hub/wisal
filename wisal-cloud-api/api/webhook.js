// Webhook واتساب:
//  - GET: تحقّق الاشتراك (Meta بتبعت hub.challenge أول مرة).
//  - POST: استقبال الرسائل الواردة + حالات التسليم — مع تحقق توقيع Meta
//    (X-Hub-Signature-256) على الـ raw body لو APP_SECRET متظبّط.
//
// ملاحظة أمان: لو APP_SECRET موجود، أي POST بتوقيع غلط بيترفض 401 — محدش يقدر
// يحقن أحداث مزيفة. لو مش متظبّط: في الإنتاج بنرفض 503 (fail closed)، وفي
// التطوير/المعاينة بس بنقبل مع تحذير في اللوج.
//
// بنعطّل الـ body parser عشان الـ HMAC لازم يتحسب على البايتات الخام بالظبط.

const { verifySignature, webhookSignaturePolicy, timingSafeEqualStr } = require('../lib/wa');

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token && process.env.VERIFY_TOKEN && timingSafeEqualStr(token, process.env.VERIFY_TOKEN)) {
      res.status(200).send(challenge);
    } else {
      res.status(403).send('forbidden');
    }
    return;
  }

  if (req.method === 'POST') {
    // نقرأ البايتات الخام (الـ parser متعطّل) — مطلوبة لتحقق التوقيع.
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);

    const secret = process.env.APP_SECRET;
    const policy = webhookSignaturePolicy(process.env);
    if (policy === 'refuse') {
      // إنتاج من غير APP_SECRET: نرفض بدل ما نقبل أحداث غير موقّعة.
      console.error('webhook: APP_SECRET not set in production — inbound events refused');
      res.status(503).json({ error: 'webhook signature verification not configured' });
      return;
    }
    if (policy === 'verify') {
      if (!verifySignature(raw, req.headers['x-hub-signature-256'], secret)) {
        res.status(401).json({ error: 'invalid signature' });
        return;
      }
    } else {
      console.warn('webhook: APP_SECRET not set — signature NOT verified (set it before relying on inbound events)');
    }

    try {
      const body = JSON.parse(raw.toString('utf8') || '{}');
      const entry = body && body.entry ? body.entry : [];
      for (const e of entry) {
        for (const ch of e.changes || []) {
          const v = ch.value || {};
          for (const m of v.messages || []) {
            // رسالة واردة من عميل — هنا تقدر تفتح نافذة الرد 24 ساعة / تخطر الفريق.
            console.log('inbound', m.from, m.type, m.id);
          }
          for (const s of v.statuses || []) {
            console.log('status', s.recipient_id, s.status, s.id);
          }
        }
      }
    } catch (e) {
      console.error('webhook parse error', e && e.message);
    }
    // نرجّع 200 دايمًا بسرعة عشان Meta ما تعيدش الإرسال.
    res.status(200).json({ received: true });
    return;
  }

  res.status(405).send('method not allowed');
};

// تعطيل الـ body parser: التوقيع بيتحسب على البايتات الخام.
module.exports.config = { api: { bodyParser: false } };
