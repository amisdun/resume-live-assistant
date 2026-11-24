import { Injectable } from '@nestjs/common';
import { AiService } from '@nestjs/ai';
import type { ModelMessage, SystemModelMessage } from 'ai';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { buildSystemPrompt } from './prompts.js';

const HISTORY_TURNS = 8; // messages kept for follow-up questions
const CACHE = { anthropic: { cacheControl: { type: 'ephemeral' } } };

@Injectable()
export class AssistantService {
  constructor(
    private readonly ai: AiService,
    private readonly knowledge: KnowledgeService,
  ) {}

  /** Streams the answer (or the single word SKIP when the snippet is not a question). */
  answer(question: string, history: ModelMessage[] = [], abortSignal?: AbortSignal) {
    // Prompt caching, two breakpoints:
    // 1. after the system prompt (rules + resume + documents): identical for every question until
    //    the documents change, so even a session's first question reuses it.
    // 2. automatic (call-level): caches the growing conversation, for follow-ups.
    const system: SystemModelMessage = {
      role: 'system',
      content: buildSystemPrompt(this.knowledge.buildContext()),
      providerOptions: CACHE,
    };
    return this.ai.streamText({
      label: 'live-answer',
      // @nestjs/ai 0.0.2 types `instructions` as string but hands it to the AI SDK unchanged,
      // which accepts a SystemModelMessage (needed to attach cache control).
      instructions: system as unknown as string,
      messages: [...history.slice(-HISTORY_TURNS), { role: 'user', content: question }],
      providerOptions: CACHE,
      abortSignal,
    });
  }
}
