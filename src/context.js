// Context layer with two backends sharing one interface:
//  - LocalContext: in-memory, clearly labeled DEMO fallback (no account needed)
//  - MekoContext: real Meko Cloud MCP endpoint (https://mcp.mekodata.ai/mcp)
//    using JSON-RPC tools/call with Bearer API key. Requires MEKO_API_KEY
//    (mko_tkn_...) and MEKO_DATAPACK_ID from the Meko portal.
import { randomUUID } from 'node:crypto';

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
  constructor({ apiKey, datapackId, url = 'https://mcp.mekodata.ai/mcp', fetchImpl = fetch }) {
    if (!apiKey || !datapackId) throw new Error('MEKO_API_KEY and MEKO_DATAPACK_ID required');
    this.mode = 'meko-cloud'; this.apiKey = apiKey; this.datapackId = datapackId; this.url = url; this.fetch = fetchImpl; this.id = 0;
  }
  async call(tool, args) {
    const res = await this.fetch(this.url, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream',
                 'Authorization': `Bearer ${this.apiKey}`, 'User-Agent': 'traceback-agents/1.0' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method: 'tools/call',
        params: { name: tool, arguments: { ...args, datapack_id: this.datapackId } } }) });
    if (!res.ok) throw new Error(`Meko MCP ${tool} HTTP ${res.status}`);
    const text = await res.text();
    const line = text.split('\n').find(l => l.startsWith('data:'))?.slice(5) ?? text;
    const json = JSON.parse(line);
    if (json.error) throw new Error(`Meko MCP ${tool}: ${json.error.message}`);
    const content = json.result?.content?.find(c => c.type === 'text')?.text;
    try { return JSON.parse(content); } catch { return { text: content, raw: json.result }; }
  }
  memoryAdd({ text, agentId, metadata }) { return this.call('memory_add', { text, agent_id: agentId, metadata }); }
  memoryPromote(ids, agentId) { return this.call('memory_promote', { memory_ids: ids, agent_id: agentId }); }
  contextSearch({ query, agentId, limit = 5 }) { return this.call('context_search', { query, agent_id: agentId, limit }); }
  conversationCreate({ agentId, title }) { return this.call('conversation_create', { agent_id: agentId, title, session_id: randomUUID() }); }
  conversationAdd({ conversationId, input, output, reasoning, plan, agentId }) {
    return this.call('conversation_add_message', { conversation_id: conversationId, input, output, reasoning, plan, agent_id: agentId }); }
  artifactPut({ name, content, agentId }) { return this.call('artifact_put', { name, content, agent_id: agentId }); }
  knowledgeUpload({ name, content, agentId }) { return this.call('knowledgebase_upload_document', { filename: name, agent_id: agentId,
    content_head_base64: Buffer.from(content.slice(0, 3072)).toString('base64') }); }
}

export function makeContext(env = process.env) {
  if (env.MEKO_API_KEY && env.MEKO_DATAPACK_ID)
    return new MekoContext({ apiKey: env.MEKO_API_KEY, datapackId: env.MEKO_DATAPACK_ID, url: env.MEKO_MCP_URL || undefined });
  return new LocalContext();
}
