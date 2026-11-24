import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantGateway } from './assistant.gateway.js';
import { AssistantService } from './assistant.service.js';

@Module({
  imports: [KnowledgeModule],
  controllers: [AssistantController],
  providers: [AssistantService, AssistantGateway],
})
export class AssistantModule {}
