// اختبارات نقية لمنطق الـ relay (بدون شبكة). شغّلها بـ: npm test
const assert = require('assert');
const { generateKeyPairSync, createSign } = require('crypto');
const { createInMemoryStore } = require('../lib/store');
const {
  registerDevice, submitEnvelope, listInbox, ackDelivery,
} = require('../lib/relay');

// ---- مساعدين يمثّلون عميل يوقّع بمفتاحه الخاص (زي DeviceIdentityCodec) ----
function makeIdentity() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { publicKeyB64, privateKey };
}
function sign(privateKey, data) {
  const signer = createSign('SHA256');
  signer.update(data);
  signer.end();
  return signer.sign(privateKey).toString('base64');
}

(async () => {
const NOW = 1_800_000_000;

// ---- تسجيل جهاز: نجاح، توقيع غلط، انتحال معرّف بمفتاح مختلف ----
{
  const store = createInMemoryStore();
  const alice = makeIdentity();
  const sig = sign(alice.privateKey, 'wisal-direct-register:devA');
  const r = await registerDevice(store, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: sig }, NOW);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(store.getDevice('devA').publicKeyB64, alice.publicKeyB64);

  // إعادة تسجيل بنفس المفتاح: مسموح (idempotent)
  const r2 = await registerDevice(store, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: sig }, NOW + 1);
  assert.strictEqual(r2.ok, true);

  // توقيع غلط: مرفوض
  const bob = makeIdentity();
  const badSig = sign(bob.privateKey, 'wisal-direct-register:devA');
  const r3 = await registerDevice(store, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: badSig }, NOW);
  assert.strictEqual(r3.ok, false);

  // انتحال: نفس المعرّف بمفتاح مختلف صحيح على نفسه — مرفوض
  const takeoverSig = sign(bob.privateKey, 'wisal-direct-register:devA');
  const r4 = await registerDevice(store, { deviceId: 'devA', publicKeyB64: bob.publicKeyB64, signatureB64: takeoverSig }, NOW);
  assert.strictEqual(r4.ok, false);
  assert.match(r4.reason, /different key/);
}

// ---- دورة كاملة: تسجيل → إيداع → صندوق وارد → تأكيد تسليم (بيمسح) ----
{
  const store = createInMemoryStore();
  const alice = makeIdentity();
  const bobId = 'devB';
  await registerDevice(store, {
    deviceId: 'devA', publicKeyB64: alice.publicKeyB64,
    signatureB64: sign(alice.privateKey, 'wisal-direct-register:devA'),
  }, NOW);
  const bob = makeIdentity();
  await registerDevice(store, {
    deviceId: bobId, publicKeyB64: bob.publicKeyB64,
    signatureB64: sign(bob.privateKey, `wisal-direct-register:${bobId}`),
  }, NOW);

  const ciphertextB64 = Buffer.from('opaque-bytes-not-plaintext').toString('base64');
  const expiresAt = NOW + 3600;
  const proof = `devA:${bobId}:${ciphertextB64}:${expiresAt}`;
  const submit = await submitEnvelope(
    store,
    { senderDeviceId: 'devA', recipientDeviceId: bobId, ciphertextB64, backend: 'VODOZEMAC', expiresAtEpochSec: expiresAt },
    sign(alice.privateKey, proof),
    NOW,
  );
  assert.strictEqual(submit.ok, true);
  assert.ok(submit.id);

  // Bob يسحب صندوقه — لازم يوقّع بنفسه، مش أليس
  const ts = NOW + 5;
  const fetchProof = `fetch:${bobId}:${ts}`;
  const inbox = await listInbox(store, { deviceId: bobId, timestamp: ts, signatureB64: sign(bob.privateKey, fetchProof) }, NOW + 5);
  assert.strictEqual(inbox.ok, true);
  assert.strictEqual(inbox.items.length, 1);
  assert.strictEqual(inbox.items[0].ciphertextB64, ciphertextB64);
  // صندوق وارد أليس فاضي — المغلف موجّه لبوب بس
  const aliceInboxProof = `fetch:devA:${ts}`;
  const aliceInbox = await listInbox(store, { deviceId: 'devA', timestamp: ts, signatureB64: sign(alice.privateKey, aliceInboxProof) }, NOW + 5);
  assert.strictEqual(aliceInbox.items.length, 0);

  // تأكيد تسليم ببوب — لازم يمسح المغلف نهائيًا
  const ackProof = `ack:${submit.id}`;
  const ack = await ackDelivery(store, { deviceId: bobId, envelopeId: submit.id, signatureB64: sign(bob.privateKey, ackProof) }, NOW + 10);
  assert.strictEqual(ack.ok, true);
  assert.strictEqual(store.getEnvelope(submit.id), null);

  // تأكيد تاني على نفس المغلف: مرفوض (مسحته خلاص)
  const ack2 = await ackDelivery(store, { deviceId: bobId, envelopeId: submit.id, signatureB64: sign(bob.privateKey, ackProof) }, NOW + 11);
  assert.strictEqual(ack2.ok, false);
}

// ---- حواف: انتهاء صلاحية، TTL طويل جدًا، توقيع fetch قديم، مغلف لشخص تاني ----
{
  const store = createInMemoryStore();
  const alice = makeIdentity();
  await registerDevice(store, {
    deviceId: 'devA', publicKeyB64: alice.publicKeyB64,
    signatureB64: sign(alice.privateKey, 'wisal-direct-register:devA'),
  }, NOW);
  const bob = makeIdentity();
  await registerDevice(store, {
    deviceId: 'devB', publicKeyB64: bob.publicKeyB64,
    signatureB64: sign(bob.privateKey, 'wisal-direct-register:devB'),
  }, NOW);

  const ct = Buffer.from('x').toString('base64');

  // مغلف بصلاحية في الماضي: مرفوض
  const expiredProof = `devA:devB:${ct}:${NOW - 1}`;
  const expired = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'VODOZEMAC', expiresAtEpochSec: NOW - 1 }, sign(alice.privateKey, expiredProof), NOW);
  assert.strictEqual(expired.ok, false);
  assert.strictEqual(expired.reason, 'already expired');

  // TTL أطول من المسموح: مرفوض
  const tooLongExp = NOW + 30 * 24 * 3600;
  const tooLongProof = `devA:devB:${ct}:${tooLongExp}`;
  const tooLong = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'VODOZEMAC', expiresAtEpochSec: tooLongExp }, sign(alice.privateKey, tooLongProof), NOW);
  assert.strictEqual(tooLong.ok, false);
  assert.strictEqual(tooLong.reason, 'ttl too long');

  // مُرسِل غير مسجّل: مرفوض
  const unregisteredProof = `devZ:devB:${ct}:${NOW + 100}`;
  const unregistered = await submitEnvelope(store, { senderDeviceId: 'devZ', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'VODOZEMAC', expiresAtEpochSec: NOW + 100 }, sign(alice.privateKey, unregisteredProof), NOW);
  assert.strictEqual(unregistered.ok, false);
  assert.strictEqual(unregistered.reason, 'sender not registered');

  // توقيع fetch قديم جدًا (خارج نافذة الانحراف الزمني): مرفوض
  const staleTs = NOW - 1000;
  const staleProof = `fetch:devB:${staleTs}`;
  const stale = await listInbox(store, { deviceId: 'devB', timestamp: staleTs, signatureB64: sign(bob.privateKey, staleProof) }, NOW);
  assert.strictEqual(stale.ok, false);
  assert.strictEqual(stale.reason, 'stale timestamp');

  // تأكيد تسليم مغلف لشخص تاني: مرفوض
  const proof = `devA:devB:${ct}:${NOW + 100}`;
  const submit = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'VODOZEMAC', expiresAtEpochSec: NOW + 100 }, sign(alice.privateKey, proof), NOW);
  const wrongAckProof = `ack:${submit.id}`;
  const wrongAck = await ackDelivery(store, { deviceId: 'devA', envelopeId: submit.id, signatureB64: sign(alice.privateKey, wrongAckProof) }, NOW);
  assert.strictEqual(wrongAck.ok, false);
  assert.strictEqual(wrongAck.reason, 'not your envelope');
}

// ---- الاكتساح: مغلف منتهي بيختفي من صندوق الوارد تلقائيًا ----
{
  const store = createInMemoryStore();
  const alice = makeIdentity();
  await registerDevice(store, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: sign(alice.privateKey, 'wisal-direct-register:devA') }, NOW);
  const bob = makeIdentity();
  await registerDevice(store, { deviceId: 'devB', publicKeyB64: bob.publicKeyB64, signatureB64: sign(bob.privateKey, 'wisal-direct-register:devB') }, NOW);

  const ct = Buffer.from('y').toString('base64');
  const shortExp = NOW + 50;
  const proof = `devA:devB:${ct}:${shortExp}`;
  const submit = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'VODOZEMAC', expiresAtEpochSec: shortExp }, sign(alice.privateKey, proof), NOW);
  assert.strictEqual(submit.ok, true);

  const laterTs = NOW + 200;
  const fetchProof = `fetch:devB:${laterTs}`;
  const inbox = await listInbox(store, { deviceId: 'devB', timestamp: laterTs, signatureB64: sign(bob.privateKey, fetchProof) }, laterTs);
  assert.strictEqual(inbox.ok, true);
  assert.strictEqual(inbox.items.length, 0); // اتكسح قبل ما يوصل
}

// ---- حدود الحجم والمعدّل والسقف لكل مستلم ----
{
  const { MAX_CIPHERTEXT_B64_LENGTH, MAX_PENDING_PER_RECIPIENT, MAX_ID_LENGTH } = require('../lib/relay');
  const { makeKeyedRateLimiter } = require('../lib/limiter');
  const store = createInMemoryStore();
  const alice = makeIdentity();
  const bob = makeIdentity();
  await registerDevice(store, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: sign(alice.privateKey, 'wisal-direct-register:devA') }, NOW);
  await registerDevice(store, { deviceId: 'devB', publicKeyB64: bob.publicKeyB64, signatureB64: sign(bob.privateKey, 'wisal-direct-register:devB') }, NOW);
  const exp = NOW + 3600;
  const send = (ct, options) => submitEnvelope(
    store,
    { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: ct, backend: 'SIGNAL', expiresAtEpochSec: exp },
    sign(alice.privateKey, `devA:devB:${ct}:${exp}`), NOW, options,
  );

  // مغلف أكبر من السقف: مرفوض قبل أي تخزين، حتى بتوقيع سليم
  const big = await send('A'.repeat(MAX_CIPHERTEXT_B64_LENGTH + 1));
  assert.deepStrictEqual(big, { ok: false, reason: 'ciphertext too large' });
  assert.strictEqual(store.countEnvelopesFor('devB'), 0);
  // عند السقف بالظبط: مقبول
  assert.strictEqual((await send('A'.repeat(MAX_CIPHERTEXT_B64_LENGTH))).ok, true);

  // أنواع/أطوال غير صالحة
  const longId = 'x'.repeat(MAX_ID_LENGTH + 1);
  const badReg = await registerDevice(store, { deviceId: longId, publicKeyB64: alice.publicKeyB64, signatureB64: sign(alice.privateKey, `wisal-direct-register:${longId}`) }, NOW);
  assert.deepStrictEqual(badReg, { ok: false, reason: 'invalid deviceId' });
  const badExp = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: 'QQ==', backend: 'SIGNAL', expiresAtEpochSec: '9999999999' }, 'sig', NOW);
  assert.deepStrictEqual(badExp, { ok: false, reason: 'invalid expiry' });

  // حد المعدّل لكل مُرسِل: بيتطبّق بعد التوقيع، وتوقيع غلط ما يستهلكش الحصة
  const allowSender = makeKeyedRateLimiter({ limit: 2, windowMs: 60000 });
  const forged = await submitEnvelope(store, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: 'QQ==', backend: 'SIGNAL', expiresAtEpochSec: exp }, sign(bob.privateKey, `devA:devB:QQ==:${exp}`), NOW, { allowSender });
  assert.deepStrictEqual(forged, { ok: false, reason: 'bad signature' });
  assert.strictEqual((await send('QQ==', { allowSender })).ok, true);
  assert.strictEqual((await send('QUI=', { allowSender })).ok, true);
  assert.deepStrictEqual(await send('QUJD', { allowSender }), { ok: false, reason: 'sender rate limit exceeded' });

  // المحدّد لكل مفتاح: مفاتيح مستقلة، ونافذة بتتجدّد، وعدد المفاتيح محدود
  const keyed = makeKeyedRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
  assert.strictEqual(keyed('a', 0), true);
  assert.strictEqual(keyed('a', 10), false);
  assert.strictEqual(keyed('b', 10), true);
  assert.strictEqual(keyed('a', 1100), true);
  assert.strictEqual(keyed('c', 1200), true); // بيطرد الأقدم (b)
  assert.strictEqual(keyed('b', 1210), true);

  // حد المعدّل لطلب المفاتيح: بعد التوقيع، وبيرفض قبل ما يستهلك أي مفتاح
  {
    const { claimPreKeyBundle, claimProof } = require('../lib/prekeys');
    const allowRequester = makeKeyedRateLimiter({ limit: 1, windowMs: 60000 });
    const claim = (who, ts) => claimPreKeyBundle(store, {
      requesterDeviceId: 'devA', targetDeviceId: 'devB', timestamp: ts,
      signatureB64: sign(who.privateKey, claimProof('devA', 'devB', ts)),
    }, NOW, { allowRequester });
    assert.strictEqual((await claim(bob, NOW)).reason, 'bad signature'); // ما يستهلكش الحصة
    assert.strictEqual((await claim(alice, NOW)).reason, 'no bundle published'); // عدّى المحدّد
    assert.strictEqual((await claim(alice, NOW)).reason, 'claim rate limit exceeded');
  }

  // سقف المعلّق لكل مستلم
  const full = createInMemoryStore();
  await registerDevice(full, { deviceId: 'devA', publicKeyB64: alice.publicKeyB64, signatureB64: sign(alice.privateKey, 'wisal-direct-register:devA') }, NOW);
  await registerDevice(full, { deviceId: 'devB', publicKeyB64: bob.publicKeyB64, signatureB64: sign(bob.privateKey, 'wisal-direct-register:devB') }, NOW);
  for (let i = 0; i < MAX_PENDING_PER_RECIPIENT; i++) {
    full.putEnvelope({ id: `seed${i}`, senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: 'QQ==', backend: 'SIGNAL', expiresAtEpochSec: exp, createdAtEpochSec: NOW });
  }
  const over = await submitEnvelope(full, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: 'QQ==', backend: 'SIGNAL', expiresAtEpochSec: exp }, sign(alice.privateKey, `devA:devB:QQ==:${exp}`), NOW);
  assert.deepStrictEqual(over, { ok: false, reason: 'recipient inbox full' });
  // المنتهية بتتكسح الأول، فالصندوق بيرجع يقبل بعد انتهاء القديم
  const later = exp + 10; const exp2 = later + 60;
  const afterSweep = await submitEnvelope(full, { senderDeviceId: 'devA', recipientDeviceId: 'devB', ciphertextB64: 'QQ==', backend: 'SIGNAL', expiresAtEpochSec: exp2 }, sign(alice.privateKey, `devA:devB:QQ==:${exp2}`), later);
  assert.strictEqual(afterSweep.ok, true);
}

console.log('relay.test.js: all assertions passed ✅');
})().catch((err) => { console.error(err); process.exit(1); });
