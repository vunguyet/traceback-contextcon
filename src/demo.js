import { makeContext } from './context.js';
import { TraceBack } from './agents.js';
const ctx = makeContext(); const app = new TraceBack(ctx);
console.log('mode:', ctx.mode);
for (const t of [
  { subject: 'Customer charged twice for order 8812', body: 'Duplicate charge $129, retry had no idempotency key', amountUsd: 129 },
  { subject: 'Another duplicate charge, order 9917', body: 'Charged twice again $210', amountUsd: 210 },
  { subject: 'Duplicate charge $4,900 enterprise', body: 'Double charge on annual plan', amountUsd: 4900 },
  { subject: 'Login loop after password reset', body: 'User cannot log in, loops to reset page', amountUsd: 0 },
]) { const r = await app.handleTicket(t);
  console.log(`\n${r.id} ${r.outcome.classification} -> ${r.outcome.action} reused=${r.outcome.reusedPriorFix} tokens saved ${r.tokens.savedPct}%`);
  console.log(app.explain(r.id).narrative); }
