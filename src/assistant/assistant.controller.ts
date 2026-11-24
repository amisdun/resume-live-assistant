import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { AssistantService } from './assistant.service.js';

/** Plain HTTP version, handy for testing without a microphone. */
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly knowledge: KnowledgeService,
  ) {}

  @Post('ask')
  async ask(@Body('question') question?: string) {
    if (!question?.trim()) throw new BadRequestException('`question` is required');
    if (!this.knowledge.hasResume()) throw new BadRequestException('Load a resume first');
    const text = (await this.assistant.answer(question).text).trim();
    return { question, answer: text.startsWith('SKIP') ? null : text };
  }
}
