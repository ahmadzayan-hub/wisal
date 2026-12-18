// Hosted generation is opt-in. Two separate paths, never mixed and never an automatic fallback between them:
//   AI_ROUTER_ENABLED=true -> OpenAI and Claude draft, Gemini picks and edits (paid accounts).
//   otherwise              -> Groq, when GROQ_ENABLED=true.
const config = require('./config');
const policy = require('./groq-policy');
const router = require('./ai-router');
const env = process.env;
async function complete(messages, opts = {}) {
  const multi = env.AI_ROUTER_ENABLED === 'true';
  const source = multi ? router : policy;
  try {
    if (multi) {
      return await router.complete({ enabled: true, messages, signal: opts.signal,
        openai: { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL },
        anthropic: { apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL || 'claude-opus-5-5' },
        gemini: { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL } });
    }
    return await policy.complete({ enabled: env.GROQ_ENABLED === 'true',
      apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL || config.groqModel,
      messages, temperature: opts.temperature, signal: opts.signal });
  } catch (error) {
    const safe = new Error(source.publicMessage(error)); safe.code = error.code; throw safe;
  }
}
module.exports = { complete };
