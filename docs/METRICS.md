# Real-Meko run metrics — 2026-12-18
Mode: meko-cloud (mcp.mekodata.ai), datapack traceback-contextcon.
Seeded 4 runbook/policy docs via knowledgebase_upload_document.
| Ticket | Outcome | Reused prior fix | Tokens saved vs stuffing |
|---|---|---|---|
| Duplicate charge $129 | refund-duplicate | no | 86% |
| Duplicate charge $210 | reuse-prior-fix | yes | 90% |
| Duplicate charge $4,900 | await-manager-approval | yes (blocked by $500 policy) | 90% |
| Login loop | reuse-prior-fix | yes | 90% |
Reviewer approved all 4 traces. context_search returned token_savings and
match_quality from Meko itself. Full console output captured in run log.
