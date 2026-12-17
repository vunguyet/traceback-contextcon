import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeContext } from './context.js';
import { TraceBack } from './agents.js';

const ctx = makeContext(); const app = new TraceBack(ctx);
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

createServer(async (req, res) => {
  try {
    if (req.url === '/' ) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(await readFile(new URL('../public/index.html', import.meta.url))); }
    if (req.url === '/api/status') return json(res, 200, { mode: ctx.mode, traces: app.traces.length,
      note: ctx.mode === 'local-demo' ? 'DEMO fallback: set MEKO_API_KEY + MEKO_DATAPACK_ID for real Meko Cloud' : 'Connected to Meko Cloud MCP' });
    if (req.url === '/api/ticket' && req.method === 'POST') {
      let b = ''; for await (const c of req) b += c;
      return json(res, 200, await app.handleTicket(JSON.parse(b || '{}')));
    }
    const m = req.url.match(/^\/api\/explain\/(.+)$/);
    if (m) { const e = app.explain(m[1]); return e ? json(res, 200, e) : json(res, 404, { error: 'trace not found' }); }
    json(res, 404, { error: 'not found' });
  } catch (e) { json(res, 500, { error: String(e.message || e) }); }
}).listen(process.env.PORT || 3000, () => console.log(`TraceBack on :${process.env.PORT || 3000} mode=${ctx.mode}`));
