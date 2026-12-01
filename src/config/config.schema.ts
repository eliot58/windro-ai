import * as Joi from 'joi';

export const configSchema = Joi.object({
  NODE_ENV: Joi.string().valid('production', 'development', 'test'),
  PORT: Joi.number().port().optional(),
  PUBLIC_URL: Joi.string().uri().required(),

  API_KEY: Joi.string().hex().length(64).required(),

  ADMIN_PASSWORD: Joi.string().min(12).optional(),

  DATABASE_URL: Joi.string()
    .uri({ scheme: [/postgresql/] })
    .required(),

  TELEGRAM_BOT_TOKEN: Joi.string().required(),
  TELEGRAM_WEBHOOK_SECRET: Joi.string().required(),
  TELEGRAM_WEBHOOK_URL: Joi.string().uri().optional(),
  TELEGRAM_PROXY_URL: Joi.string().uri().optional(),

  LLM_API_KEY: Joi.string().required(),
  LLM_PROXY_URL: Joi.string().uri().optional(),
  LLM_DOCUMENT_MODEL: Joi.string().optional(),
  LLM_PHOTO_MODEL: Joi.string().optional(),
  LLM_FALLBACK_MODEL: Joi.string().optional(),

  PROPOSAL_SERVER_URL: Joi.string().uri().optional(),
  PROPOSAL_WEBHOOK_URL: Joi.string().uri().optional(),
});
