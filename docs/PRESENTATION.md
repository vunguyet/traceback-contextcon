# TraceBack — why did the agent do that, in under 2 minutes?
ContextCon Theme 07 Best Auditability (also 02 Never Solve It Twice, 08 Token Efficiency)

## Problem
Multi-agent systems act, but nobody can answer "why?" fast. Logs show what
happened, not which context slice, policy, or prior fix drove the decision.

## Solution
Three agents — Triage → Solver → Reviewer — share one Meko datapack.
- Triage runs `context_search` before solving.
- Solver reuses a prior verified fix from shared memory (`memory_add` +
  `memory_promote` private→shared), else applies the knowledge-base runbook,
  respecting the $500 auto-approve refund policy retrieved from context.
- Reviewer checks context-first, approval limits, trace completeness.
- Every decision is written back to Meko: conversation turn with reasoning +
  plan, memory, and a versioned decision-trace artifact (`artifact_put`).
- `GET /api/explain/:traceId` answers "why" in one call with the exact
  context slice each agent used.

## Verified on real Meko Cloud (2026-12-18)
Datapack `traceback-contextcon`, MCP endpoint mcp.mekodata.ai, 4-ticket demo:
1. Duplicate charge $129 → refund-duplicate (runbook), 86% tokens saved
2. Duplicate charge $210 → reuse-prior-fix from shared memory, 90% saved
3. Duplicate charge $4,900 → await-manager-approval ($500 policy), 90% saved
4. Login loop → reuse-prior-fix, 90% saved
Token meter compares full-context stuffing vs the relevant slice actually
sent. Tests 4/4. Zero-dependency Node, deterministic policy core (an LLM can
layer on the same trace contract).

## Run
Demo mode (labeled local fallback): `npm test && npm run demo && npm start`
Real Meko: set MEKO_API_KEY + MEKO_DATAPACK_ID, then `npm run demo`.
