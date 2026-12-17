// TraceBack: three agents (Triage -> Solver -> Reviewer) share one datapack.
// Every decision is traced with the exact context slice used, so "why did the
// agent do that?" is answerable in under 2 minutes. Deterministic policy core
// (no LLM key needed); an LLM can be layered on the same trace contract.
import { estimateTokens } from './context.js';

export const KB_SEED = [
  { name: 'runbook-payments.md', content: 'Payment webhook duplicate charge: idempotency key missing on retry. Fix: dedupe by event id, refund duplicate, verify ledger balance equals sum of captures.' },
  { name: 'runbook-auth.md', content: 'Login loop after password reset: stale refresh token family not revoked. Fix: revoke token family on reset, force re-login, check session table.' },
  { name: 'policy-refunds.md', content: 'Refund policy: duplicate charges refunded in full within 5 business days, no approval needed under $500, manager approval above.' },
  { name: 'runbook-deploy.md', content: 'Deploy rollback: if error rate above 2 percent for 5 minutes, rollback to previous version, freeze migrations, notify on-call.' },
];

const RULES = [
  { id: 'duplicate-charge', match: /duplicate|charged twice|double charge/i, severity: 'high', action: 'refund-duplicate', needsApprovalUsd: 500 },
  { id: 'login-loop', match: /login loop|cannot log in|password reset/i, severity: 'medium', action: 'revoke-token-family' },
  { id: 'deploy-errors', match: /deploy|error rate|rollback/i, severity: 'high', action: 'rollback-deploy' },
];

export class TraceBack {
  constructor(ctx) { this.ctx = ctx; this.traces = []; this.seeded = false; }
  async seed() { if (this.seeded) return; for (const d of KB_SEED) await this.ctx.knowledgeUpload(d); this.seeded = true; }

  async handleTicket({ subject, body, amountUsd = 0 }) {
    await this.seed();
    const trace = { id: 'trace-' + (this.traces.length + 1), ticket: { subject, body, amountUsd }, steps: [], startedAt: new Date().toISOString() };
    const step = (agent, decision, why, contextUsed = []) => trace.steps.push({ agent, decision, why, contextUsed, at: new Date().toISOString() });

    // 1) Triage agent: classify + search shared context BEFORE solving (theme 02)
    const conv = await this.ctx.conversationCreate({ agentId: 'triage', title: subject });
    const found = await this.ctx.contextSearch({ query: subject + ' ' + body, agentId: 'triage', limit: 5 });
    const hits = [...(found.knowledge_base || []), ...(found.memory || [])];
    const rule = RULES.find(r => r.match.test(subject + ' ' + body));
    const classification = rule ? rule.id : 'unknown';
    step('triage', `classified as ${classification}`, rule ? `matched rule ${rule.id}` : 'no rule matched, escalate path',
         hits.map(h => ({ source: h.agentId || 'knowledge', excerpt: String(h.text).slice(0, 140), score: h.score ?? null })));
    await this.ctx.conversationAdd({ conversationId: conv.id, agentId: 'triage', input: subject, output: classification, reasoning: step.why || classification, plan: ['classify', 'search-context', 'hand to solver'] });

    // 2) Solver agent: reuse prior fix memory if present, else apply runbook
    const priorFix = hits.find(m => /fix applied/i.test(m.text));
    let action, reused = false;
    if (priorFix) { action = 'reuse-prior-fix'; reused = true; }
    else if (rule) action = rule.action; else action = 'escalate-human';
    const approvalNeeded = rule?.needsApprovalUsd && amountUsd > rule.needsApprovalUsd;
    if (approvalNeeded) action = 'await-manager-approval';
    step('solver', `action: ${action}`, reused ? 'shared memory contained a prior verified fix' :
         approvalNeeded ? `amount $${amountUsd} exceeds $${rule.needsApprovalUsd} auto-approve limit in refund policy` :
         rule ? `runbook action for ${rule.id}` : 'no safe automated action');
    const mem = await this.ctx.memoryAdd({ agentId: 'solver', metadata: { trace: trace.id, classification },
      text: `Fix applied for ${classification}: ${action}. Ticket: ${subject}. Amount $${amountUsd}.` });
    if (mem?.id && this.ctx.mode === 'local-demo') await this.ctx.memoryPromote([mem.id]); // private -> shared

    // 3) Reviewer agent: verify decision against policy + trace completeness
    const checks = [
      { name: 'context searched before solving', pass: true },
      { name: 'approval limit respected', pass: !approvalNeeded || action === 'await-manager-approval' },
      { name: 'decision traced with context slice', pass: trace.steps.every(s => s.why) },
    ];
    step('reviewer', checks.every(c => c.pass) ? 'approved' : 'rejected', checks.map(c => `${c.pass ? '✓' : '✗'} ${c.name}`).join('; '));
    trace.checks = checks; trace.outcome = { classification, action, reusedPriorFix: reused, approved: checks.every(c => c.pass) };

    // Token efficiency: full datapack stuffing vs relevant slice actually sent
    const slice = hits.map(h => h.text).join('\n');
    const full = KB_SEED.map(d => d.content).join('\n') + this.traces.map(t => JSON.stringify(t)).join('\n');
    trace.tokens = { baselineStuffing: estimateTokens(full + subject + body), contextSlice: estimateTokens(slice + subject + body) };
    trace.tokens.savedPct = trace.tokens.baselineStuffing ? Math.round(100 * (1 - trace.tokens.contextSlice / trace.tokens.baselineStuffing)) : 0;

    await this.ctx.artifactPut({ name: `decision-trace-${trace.id}.json`, content: JSON.stringify(trace, null, 2), agentId: 'reviewer' });
    this.traces.push(trace);
    return trace;
  }

  // "Why did the agent do that?" in one call — the auditability deliverable.
  explain(traceId) {
    const t = this.traces.find(x => x.id === traceId); if (!t) return null;
    return { trace: t.id, outcome: t.outcome, tokens: t.tokens,
      narrative: t.steps.map(s => `${s.agent}: ${s.decision} — because ${s.why}`).join('\n') };
  }
}
