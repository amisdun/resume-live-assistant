import { anthropic } from '@ai-sdk/anthropic';
import { Logger, Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { AssistantModule } from './assistant/assistant.module.js';
import { KnowledgeModule } from './knowledge/knowledge.module.js';

const usageLog = new Logger('AiUsage');

@Module({
  imports: [
    AiModule.forRoot({
      isGlobal: true,
      models: {
        // Used for live answers. Override with ANTHROPIC_MODEL in .env
        default: anthropic(process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5'),
      },
      defaults: {
        timeout: '45s',
        retry: { attempts: 2 },
        maxOutputTokens: 700,
      },
      onUsage: ({ label, usage, durationMs }) => {
        usageLog.log(
          `${label ?? 'call'}: ${usage.inputTokens} in (${usage.cachedInputTokens} cached), ` +
            `${usage.outputTokens} out, ${durationMs} ms`,
        );
      },
    }),
    KnowledgeModule,
    AssistantModule,
  ],
})
export class AppModule {}
