import { test } from 'node:test'; import assert from 'node:assert';
import { LocalContext, MekoContext } from '../src/context.js';
import { TraceBack } from '../src/agents.js';

test('first ticket uses runbook, second reuses shared fix', async () => {
  const app = new TraceBack(new LocalContext());
  const a = await app.handleTicket({ subject: 'charged twice', body: 'duplicate charge', amountUsd: 100 });
  assert.equal(a.outcome.action, 'refund-duplicate'); assert.equal(a.outcome.reusedPriorFix, false);
  const b = await app.handleTicket({ subject: 'duplicate charge again', body: 'charged twice', amountUsd: 100 });
  assert.equal(b.outcome.reusedPriorFix, true);
});
test('approval limit enforced and traced', async () => {
  const app = new TraceBack(new LocalContext());
  const r = await app.handleTicket({ subject: 'duplicate charge', body: 'double charge', amountUsd: 4900 });
  assert.equal(r.outcome.action, 'await-manager-approval'); assert.ok(r.checks.every(c => c.pass));
  assert.match(app.explain(r.id).narrative, /exceeds \$500/);
});
test('token slice smaller than stuffing baseline as history grows', async () => {
  const app = new TraceBack(new LocalContext());
  for (let i = 0; i < 5; i++) await app.handleTicket({ subject: 'login loop ' + i, body: 'cannot log in after password reset', amountUsd: 0 });
  const r = await app.handleTicket({ subject: 'login loop', body: 'password reset loop', amountUsd: 0 });
  assert.ok(r.tokens.contextSlice < r.tokens.baselineStuffing);
});
test('MekoContext sends MCP tools/call with bearer + datapack', async () => {
  let seen; const fake = async (url, opts) => { seen = { url, opts }; return { ok: true, text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: '{"ok":true}' }] } }) }; };
  const m = new MekoContext({ apiKey: 'mko_tkn_test', datapackId: 'dp1', fetchImpl: fake });
  m.conversationId='conv1'; const r=await m.contextSearch({ query: 'x', agentId: 'triage' }); assert.deepEqual(r.memory, []);
  const body = JSON.parse(seen.opts.body);
  assert.equal(body.params.name, 'context_search'); assert.equal(body.params.arguments.datapack_id, 'dp1'); assert.equal(body.params.arguments.conversation_id, 'conv1');
  assert.match(seen.opts.headers.Authorization, /Bearer mko_tkn_/);
});
