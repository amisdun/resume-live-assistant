// Offline end-to-end check (no API key, no network): fake model through the real WebSocket gateway.
// Usage: npm run build && npm run smoke
import 'reflect-metadata';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import WebSocket from 'ws';
import { AppModule } from '../dist/app.module.js';
import { KnowledgeService } from '../dist/knowledge/knowledge.service.js';

// Never touch the real store: point the knowledge file at a throwaway directory.
const tmp = await mkdtemp(join(tmpdir(), 'smoke-'));
process.env.KNOWLEDGE_FILE = join(tmp, 'knowledge.json');

const model = new FakeModel((call) =>
  call.lastUserMessage?.includes('weather') ? 'SKIP' : 'I built SendAfrika, a settlement network.',
);
const moduleRef = await overrideModels(Test.createTestingModule({ imports: [AppModule] }), {
  default: model,
}).compile();
const app = moduleRef.createNestApplication();
app.useWebSocketAdapter(new WsAdapter(app));
await app.listen(0, '127.0.0.1');
const port = app.getHttpServer().address().port;
await app.get(KnowledgeService).setResume('Godspower. Built SendAfrika.');

const ws = new WebSocket(`ws://localhost:${port}/ws`);
await new Promise((r) => ws.once('open', r));
const ask = (q) => new Promise((resolve) => {
  const events = [];
  ws.on('message', function h(raw) {
    const m = JSON.parse(raw);
    events.push(m);
    if (['done', 'skip', 'error'].includes(m.event)) { ws.off('message', h); resolve(events); }
  });
  ws.send(JSON.stringify({ event: 'question', data: { question: q } }));
});

const a = await ask('Tell me about a project you built?');
const b = await ask('Nice weather today, right?');
console.log('question ->', a.map((e) => e.event).join(','), '|', a.filter((e) => e.event === 'delta').map((e) => e.data.text).join(''));
console.log('small talk ->', b.map((e) => e.event).join(','));
const ok = a.at(-1).event === 'done' && b.at(-1).event === 'skip';
ws.close(); await app.close(); await rm(tmp, { recursive: true, force: true });
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exit(ok ? 0 : 1);
