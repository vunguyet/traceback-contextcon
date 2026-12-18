# HackerEarth submission fields — TraceBack (DRAFT, not submitted)
Deadline 2027-01-17 23:59 PT. Theme: 07 Best Auditability (Show Your Work).

- Title: TraceBack — why did the agent do that, in under 2 minutes?
- Video URL (<5 min): PENDING YouTube upload of demo/traceback-demo.mp4 (2:05, narrated)
- Presentation: docs/PRESENTATION.md in repo
- Demo link: https://vunguyet.github.io/traceback-contextcon/
- Repository URL: https://github.com/vunguyet/traceback-contextcon
- Documentation: README + docs/METRICS.md + docs/PRESENTATION.md

## Description
Support agents that never solve it twice — and can prove why. Three agents
(Triage → Solver → Reviewer) share one Meko datapack. Triage runs
context_search before solving; Solver reuses a prior verified fix from shared
memory (memory_add + memory_promote private→shared) or applies the runbook
from the knowledge base, respecting the $500 auto-approve refund policy
retrieved from context; Reviewer checks context-first, approval limits and
trace completeness. Every decision is written back into Meko as a conversation
turn with reasoning + plan, memory, and a versioned decision-trace artifact
(artifact_put). GET /api/explain/:traceId answers "why did the agent do that?"
in one call with the exact context slice each agent used.

Verified on real Meko Cloud (2026-12-18, datapack traceback-contextcon,
mcp.mekodata.ai): duplicate charge $129 → refund-duplicate, 86% tokens saved
vs stuffing; $210 → reuse-prior-fix from shared memory, 90% saved; $4,900 →
await-manager-approval under the $500 policy, 90% saved; login loop →
reuse-prior-fix, 90% saved. Reviewer approved all 4 traces; context_search
returned token_savings and match_quality from Meko itself. Tests 4/4,
zero-dependency Node, deterministic policy core (an LLM can layer on the same
trace contract). Demo mode is a clearly labeled local fallback, not Meko.

Also demonstrates Theme 02 (Never Solve It Twice) and Theme 08 (Token
Efficiency).
