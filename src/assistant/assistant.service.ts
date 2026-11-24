import { Injectable } from '@nestjs/common';
import { AiService } from '@nestjs/ai';
import type { ModelMessage } from 'ai';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { buildSystemPrompt } from './prompts.js';

const HISTORY_TURNS = 8; // messages kept for follow-up questions

@Injectable()
export class AssistantService {
  constructor(
    private readonly ai: AiService,
    private readonly knowledge: KnowledgeService,
  ) {}

  /** Streams the answer (or the single word SKIP when the snippet is not a question). */
  answer(question: string, history: ModelMessage[] = [], abortSignal?: AbortSignal) {
    return this.ai.streamText({
      label: 'live-answer',
      instructions: buildSystemPrompt(this.knowledge.buildContext()),
      messages: [...history.slice(-HISTORY_TURNS), { role: 'user', content: question }],
      abortSignal,
    });
  }
}
