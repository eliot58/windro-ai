import { HttpService } from '@nestjs/axios';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import llmConfig from '../config/llm.config';
import { PRIMARY_MODEL_ATTEMPTS } from '../recognition/constants/recognition.constants';
import {
  COST_UNITS,
  IMAGE_TOKENS,
  OUTPUT_TOKENS,
  PRICES_TTL_MS,
  PromptKey,
} from './prompts.constants';
import { ModelPrice, PromptCost } from './prompts.types';

interface OpenRouterModel {
  id: string;
  pricing?: { prompt?: string; completion?: string };
}

@Injectable()
export class PromptPricingService {
  private readonly logger = new Logger(PromptPricingService.name);
  private prices?: { loadedAt: number; byModel: Map<string, ModelPrice> };

  constructor(
    private readonly http: HttpService,
    @Inject(llmConfig.KEY)
    private readonly config: ConfigType<typeof llmConfig>,
  ) {}

  async costs(): Promise<Partial<Record<PromptKey, PromptCost>>> {
    const prices = await this.load();
    if (!prices) return {};

    const build = (key: PromptKey, model: string): PromptCost | undefined => {
      const primary = prices.get(model);
      const fallback = prices.get(this.config.fallbackModel);
      if (!primary || !fallback) return undefined;
      return {
        model,
        fallbackModel: this.config.fallbackModel,
        unit: COST_UNITS[key],
        inputPrice: primary.input,
        outputPrice: primary.output,
        fallbackInputPrice: fallback.input,
        fallbackOutputPrice: fallback.output,
        extraTokens: IMAGE_TOKENS,
        outputTokens: OUTPUT_TOKENS[key],
        attempts: PRIMARY_MODEL_ATTEMPTS,
      };
    };
    return {
      photo: build('photo', this.config.photoModel),
      document: build('document', this.config.documentModel),
    };
  }

  private async load(): Promise<Map<string, ModelPrice> | undefined> {
    if (this.prices && Date.now() - this.prices.loadedAt < PRICES_TTL_MS) {
      return this.prices.byModel;
    }
    try {
      const { data } = await firstValueFrom(
        this.http.get<{ data: OpenRouterModel[] }>('/models'),
      );
      const byModel = new Map<string, ModelPrice>();
      for (const model of data.data) {
        const input = Number(model.pricing?.prompt);
        const output = Number(model.pricing?.completion);
        if (input >= 0 && output >= 0) byModel.set(model.id, { input, output });
      }
      this.prices = { loadedAt: Date.now(), byModel };
    } catch (error) {
      this.logger.warn(`Цены моделей не получены: ${String(error)}`);
    }
    return this.prices?.byModel;
  }
}
