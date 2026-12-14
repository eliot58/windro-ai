import { PromptKey } from './prompts.constants';

export interface PromptView {
  key: PromptKey;
  title: string;
  text: string;
  isDefault: boolean;
  updatedAt?: string;
}

export interface ModelPrice {
  input: number;
  output: number;
}

export interface PromptCost {
  model: string;
  fallbackModel: string;
  unit: string;
  inputPrice: number;
  outputPrice: number;
  fallbackInputPrice: number;
  fallbackOutputPrice: number;
  extraTokens: number;
  outputTokens: number;
  attempts: number;
}
