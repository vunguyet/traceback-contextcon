// Context layer with two backends sharing one interface:
//  - LocalContext: in-memory, clearly labeled DEMO fallback (no account needed)
//  - MekoContext: real Meko Cloud MCP endpoint (https://mcp.mekodata.ai/mcp)
//    using JSON-RPC tools/call with Bearer API key. Requires MEKO_API_KEY
//    (mko_tkn_...) and MEKO_DATAPACK_ID from the Meko portal.
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os'; import { join } from 'node:path';

const tokenize = s => new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2));
export const estimateTokens = s => Math.ceil(String(s).length / 4);

export class LocalContext {
  constructor() { this.mode = 'local-demo'; this.memories = []; this.conversations = []; this.artifacts = []; this.knowledge = []; }
  async memoryAdd({ text, agentId, metadata = {} }) {
    const m = { id: randomUUID(), text, agentId, metadata, shared: false, at: new Date().toISOString() };
    this.memories.push(m); return m;
  }
  async memoryPromote(ids) { // private -> shared knowledge (mirrors memory_promote)
    let n = 0; for (const m of this.memories) if (ids.includes(m.id) && !m.shared) { m.shared = true; this.knowledge.push(m); n++; }
    return { promoted: n };
  }
  async contextSearch({ query, limit = 5 }) {
    const q = tokenize(query);
    const score = item => { const t = tokenize(item.text); let s = 0; for (const w of q) if (t.has(w)) s++; return s; };
    const rank = arr => arr.map(i => ({ ...i, score: score(i) })).filter(i => i.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
    return { memory: rank(this.memories.filter(m => !m.shared)), knowledge_base: rank(this.knowledge),
             conversation: rank(this.conversations.map(c => ({ id: c.id, text: c.turns.map(t => t.input + ' ' + t.output).join(' '), agentId: c.agentId }))),
             match_quality: 'local-keyword' };
  }
  async conversationCreate({ agentId, title }) { const c = { id: randomUUID(), agentId, title, turns: [] }; this.conversations.push(c); return c; }
  async conversationAdd({ conversationId, input, output, reasoning = '', plan = [] }) {
    const c = this.conversations.find(x => x.id === conversationId); if (!c) throw new Error('conversation not found');
    const turn = { id: randomUUID(), input, output, reasoning, plan, at: new Date().toISOString() }; c.turns.push(turn); return turn;
  }
  async artifactPut({ name, content, agentId }) { const a = { id: randomUUID(), name, content, agentId, version: this.artifacts.filter(x => x.name === name).length + 1 }; this.artifacts.push(a); return a; }
  async knowledgeUpload({ name, content }) { const k = { id: randomUUID(), text: content, agentId: 'knowledge:' + name, shared: true }; this.knowledge.push(k); return k; }
}

export class MekoContext {
  // Real Meko Cloud MCP. Two auth routes, same tool schemas (verified live
  // 2026-12-18 against mcp.mekodata.ai): direct Bearer key (judges/users with
  // their own MEKO_API_KEY), or helper bridge (MEKO_HELPER=path to a local
  // MCP client that injects credentials outside this repo).
  constructor({ apiKey, datapackId, url = 'https://mcp.mekodata.ai/mcp', fetchImpl = fetch, helper = null }) {
    if (!datapackId || (!apiKey && !helper)) throw new Error('MEKO_DATAPACK_ID and MEKO_API_KEY or MEKO_HELPER required');
    this.mode = 'meko-cloud'; this.apiKey = apiKey; this.datapackId = datapackId; this.url = url; this.fetch = fetchImpl; this.helper = helper; this.id = 0; this.conversationId = null;
  }
  async call(tool, args) {
    const full = { ...args, datapack_id: this.datapackId };
    if (this.helper) {
      const f = join(tmpdir(), `meko-args-${randomUUID()}.json`);
      await writeFile(f, JSON.stringify(full));
      try {
        const out = await new Promise((res, rej) => execFile('python3', [this.helper, 'call-tool', '--name', tool, '--arguments-file', f], { timeout: 60000 }, (e, so, se) => e ? rej(new Error(`Meko helper ${tool}: ${se || e.message}`)) : res(so)));
        const json = JSON.parse(out);
        if (json.isError) throw new Error(`Meko MCP ${tool} error`);
        const content = json.content?.find(c => c.type === 'text')?.text;
        try { return JSON.parse(content); } catch { return { text: content }; }
      } finally { await unlink(f).catch(() => {}); }
    }
    const res = await this.fetch(this.url, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream',
                 'Authorization': `Bearer ${this.apiKey}`, 'User-Agent': 'traceback-agents/1.0' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method: 'tools/call', params: { name: tool, arguments: full } }) });
    if (!res.ok) throw new Error(`Meko MCP ${tool} HTTP ${res.status}`);
    const text = await res.text();
    const line = text.split('\n').find(l => l.startsWith('data:'))?.slice(5) ?? text;
    const json = JSON.parse(line);
    if (json.error) throw new Error(`Meko MCP ${tool}: ${json.error.message}`);
    const content = json.result?.content?.find(c => c.type === 'text')?.text;
    try { return JSON.parse(content); } catch { return { text: content, raw: json.result }; }
  }
  async ensureConversation(agentId = 'traceback') {
    if (!this.conversationId) { const c = await this.call('conversation_create', { agent_id: agentId, title: 'TraceBack run' }); this.conversationId = c.id; }
    return this.conversationId;
  }
  async memoryAdd({ text, agentId, metadata }) { const cid = await this.ensureConversation(agentId);
    return this.call('memory_add', { text, agent_id: agentId, conversation_id: cid, metadata: metadata ? JSON.stringify(metadata) : undefined }); }
  async memoryPromote(ids, agentId) { const cid = await this.ensureConversation(agentId);
    return this.call('memory_promote', { memory_ids: ids, agent_id: agentId, conversation_id: cid }); }
  async contextSearch({ query, agentId, limit = 5 }) { const cid = await this.ensureConversation(agentId);
    const r = await this.call('context_search', { query, agent_id: agentId, limit, conversation_id: cid });
    const res = r.results || r; const norm = arr => (arr || []).map(h => ({ ...h, text: h.text || h.content || h.chunk || h.memory || JSON.stringify(h), agentId: h.agent_id || h.agentId }));
    return { knowledge_base: norm(res.knowledge_base), memory: norm(res.memory), conversation: res.conversation, token_savings: r.token_savings, match_quality: r.match_quality }; }
  async conversationCreate({ agentId, title }) { const c = await this.call('conversation_create', { agent_id: agentId, title, session_id: randomUUID() }); this.conversationId = c.id; return c; }
  conversationAdd({ conversationId, input, output, reasoning, plan, agentId }) {
    return this.call('conversation_add_message', { conversation_id: conversationId, input, output, reasoning, plan, agent_id: agentId }); }
  async artifactPut({ name, content, agentId }) { const cid = await this.ensureConversation(agentId);
    return this.call('artifact_put', { filename: name, content_base64: Buffer.from(content).toString('base64'), content_type: 'application/json', conversation_id: cid, agent_id: agentId }); }
  async knowledgeUpload({ name, content, agentId = 'traceback' }) { const cid = await this.ensureConversation(agentId);
    const buf = Buffer.from(content);
    return this.call('knowledgebase_upload_document', { filename: name, size: buf.length,
      content_hash: createHash('sha256').update(buf).digest('hex'), conversation_id: cid, agent_id: agentId,
      content_head_base64: buf.subarray(0, 3072).toString('base64') }); }
}

export function makeContext(env = process.env) {
  if ((env.MEKO_API_KEY || env.MEKO_HELPER) && env.MEKO_DATAPACK_ID)
    return new MekoContext({ apiKey: env.MEKO_API_KEY, helper: env.MEKO_HELPER, datapackId: env.MEKO_DATAPACK_ID, url: env.MEKO_MCP_URL || undefined });
  return new LocalContext();
}
