import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { ModelMessage } from 'ai';
import type { WebSocket } from 'ws';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { AssistantService } from './assistant.service.js';

interface Session {
  history: ModelMessage[];
  abort?: AbortController;
}

/**
 * Live channel. The browser sends  {"event":"question","data":{"question":"..."}}
 * and receives {"event":"start"|"delta"|"done"|"skip"|"error","data":{...}}.
 */
@WebSocketGateway({ path: '/ws' })
export class AssistantGateway implements OnGatewayDisconnect {
  private readonly logger = new Logger(AssistantGateway.name);
  private readonly sessions = new WeakMap<WebSocket, Session>();

  constructor(
    private readonly assistant: AssistantService,
    private readonly knowledge: KnowledgeService,
  ) {}

  handleDisconnect(client: WebSocket) {
    this.sessions.get(client)?.abort?.abort();
  }

  /** The UI cleared its answers: stop any answer in progress and forget the conversation. */
  @SubscribeMessage('reset')
  onReset(@ConnectedSocket() client: WebSocket) {
    const session = this.sessions.get(client);
    if (!session) return;
    session.abort?.abort();
    session.history = [];
  }

  @SubscribeMessage('question')
  async onQuestion(
    @MessageBody() body: { question?: string },
    @ConnectedSocket() client: WebSocket,
  ) {
    const question = body?.question?.trim();
    if (!question) return;
    if (!this.knowledge.hasResume()) {
      return this.send(client, 'error', { text: 'Load a resume first.' });
    }

    let session = this.sessions.get(client);
    if (!session) this.sessions.set(client, (session = { history: [] }));
    session.abort?.abort(); // a newer question supersedes an unfinished answer
    const abort = (session.abort = new AbortController());

    const stream = this.assistant.answer(question, session.history, abort.signal);
    stream.result.catch(() => undefined); // aborted/failed calls are handled below

    let buffer = '';
    let started = false;
    const t0 = performance.now();
    let firstVisibleMs = 0;
    try {
      for await (const chunk of stream.textStream) {
        buffer += chunk;
        if (!started) {
          if (buffer.length < 4) continue; // wait to see whether it is SKIP
          if (buffer.startsWith('SKIP')) continue; // drain; it is only a token or two
          started = true;
          firstVisibleMs = performance.now() - t0;
          this.send(client, 'start', { question });
          this.send(client, 'delta', { text: buffer });
        } else {
          this.send(client, 'delta', { text: chunk });
        }
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        this.logger.error(error);
        this.send(client, 'error', { text: 'The model call failed. Check the server log.' });
      }
      return;
    }
    // On abort the SDK ends textStream quietly instead of throwing. A superseded answer is
    // incomplete: it must not reach the history or send done/skip.
    if (abort.signal.aborted) return;

    if (!started && buffer && !buffer.startsWith('SKIP')) {
      this.send(client, 'start', { question });
      this.send(client, 'delta', { text: buffer });
      started = true;
    }
    if (!started) {
      this.logger.log(`skip after ${Math.round(performance.now() - t0)} ms`);
      return this.send(client, 'skip', {});
    }
    // Time people wait: until the first words show, and until the answer is complete.
    this.logger.log(
      `answer: first words ${Math.round(firstVisibleMs || performance.now() - t0)} ms, ` +
        `done ${Math.round(performance.now() - t0)} ms, ${buffer.length} chars`,
    );

    session.history.push(
      { role: 'user', content: question },
      { role: 'assistant', content: buffer },
    );
    if (session.history.length > 40) session.history.splice(0, session.history.length - 40);
    this.send(client, 'done', {});
  }

  private send(client: WebSocket, event: string, data: unknown) {
    if (client.readyState === 1) client.send(JSON.stringify({ event, data }));
  }
}
