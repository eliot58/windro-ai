import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';

import { proxyOptions } from '../common/http.utils';
import llmConfig from '../config/llm.config';
import {
  LLM_BASE_URL,
  LLM_TIMEOUT_MS,
} from '../recognition/constants/llm.constants';
import { AdminPromptsController } from './admin-prompts.controller';
import { PromptPricingService } from './prompt-pricing.service';
import { PromptsService } from './prompts.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [llmConfig.KEY],
      useFactory: ({ apiKey, proxyUrl }: ConfigType<typeof llmConfig>) => ({
        baseURL: LLM_BASE_URL,
        timeout: LLM_TIMEOUT_MS,
        headers: { Authorization: `Bearer ${apiKey}` },
        ...proxyOptions(proxyUrl),
      }),
    }),
  ],
  controllers: [AdminPromptsController],
  providers: [PromptsService, PromptPricingService],
  exports: [PromptsService],
})
export class PromptsModule {}
