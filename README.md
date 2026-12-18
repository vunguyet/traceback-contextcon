# TraceBack — why did the agent do that, in under 2 minutes?

ContextCon entry (Theme 07 Best Auditability, also demonstrating 02 Never Solve
It Twice and 08 Token Efficiency). Three agents — **Triage → Solver → Reviewer**
— share one Meko datapack. Every decision records the exact context slice it
used, the rule/policy behind it, and a reviewer verdict, stored back into Meko
as conversation + memory + versioned artifact.

## What it does
- Triage classifies a support ticket and runs `context_search` **before** solving.
- Solver reuses a prior verified fix from shared memory when one exists
  (private memory is promoted to shared knowledge via `memory_promote`),
  otherwise applies the runbook from the knowledge base, respecting the
  $500 auto-approve refund policy.
- Reviewer checks context-first, approval limits, and trace completeness.
- `GET /api/explain/:traceId` answers "why did the agent do that?" in one call.
- Token meter compares full-context stuffing vs the relevant slice per ticket.

## Run (demo mode, no account)
```bash
npm test && npm run demo && npm start   # http://localhost:3000
```
Demo mode uses a clearly labeled local in-memory context implementing the same
interface. It is **not** Meko and is only for offline judging/dev.

## Verified on real Meko Cloud (2026-12-18)
4-ticket demo against datapack `traceback-contextcon`: runbook refund, shared-memory reuse, $4,900 approval stop, 86–90% tokens saved vs stuffing. See docs/METRICS.md and docs/PRESENTATION.md.

## Run with real Meko Cloud
1. Sign up free (no credit card): https://cloud.mekodata.ai/signup
2. Create a datapack in the portal; copy its ID.
3. Settings → API Keys → Generate API key (`mko_tkn_...`, shown once).
4. ```bash
   MEKO_API_KEY=mko_tkn_... MEKO_DATAPACK_ID=<id> npm start
   ```
   The app then calls the real MCP endpoint `https://mcp.mekodata.ai/mcp`
   (`context_search`, `conversation_create/add_message`, `memory_add/promote`,
   `artifact_put`, `knowledgebase_upload_document`). Free tier lifetime quotas:
   1,000 conversation turns, 10,000 memory adds, 1,000 searches of each type —
   far above this demo's needs. Self-hosted open-source Meko also works via
   `MEKO_MCP_URL=http://127.0.0.1:7777/mcp`.

## Architecture
`src/context.js` two backends, one interface · `src/agents.js` deterministic
policy core + traces (LLM can layer on the same trace contract) ·
`src/server.js` zero-dependency HTTP API · `public/index.html` demo UI.

MIT. Synthetic data only.
