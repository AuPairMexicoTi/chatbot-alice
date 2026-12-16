import Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  APP_NAME: Joi.string().required(),
  APP_DISPLAY_NAME: Joi.string().required(),
  APP_PORT: Joi.number().port().required(),
  APP_PREFIX: Joi.string().required(),
  APP_CORS_ORIGINS: Joi.string().allow('').required(),
  CHATBOT_PUBLIC_BASE_URL: Joi.string().uri().allow('').default(''),
  APP_BODY_LIMIT: Joi.string().required(),
  LOG_LEVEL: Joi.string()
    .valid('silent', 'fatal', 'error', 'warn', 'info', 'debug', 'trace')
    .required(),
  SWAGGER_ENABLED: Joi.boolean().required(),
  POSTGRES_HOST: Joi.string().allow('').optional(),
  POSTGRES_PORT: Joi.number().port().optional(),
  POSTGRES_USER: Joi.string().allow('').optional(),
  POSTGRES_PASSWORD: Joi.string().allow('').optional(),
  POSTGRES_DB: Joi.string().allow('').optional(),
  DATABASE_URL: Joi.string().required(),
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().port().required(),
  REDIS_PASSWORD: Joi.string().allow('').required(),
  REDIS_DB: Joi.number().min(0).required(),
  BULLMQ_PREFIX: Joi.string().required(),
  WHATSAPP_INBOUND_QUEUE: Joi.string().required(),
  WHATSAPP_OUTBOUND_QUEUE: Joi.string().required(),
  QUEUE_ATTEMPTS: Joi.number().min(1).required(),
  QUEUE_BACKOFF_MS: Joi.number().min(0).required(),
  CONVERSATION_INACTIVITY_TIMEOUT_MINUTES: Joi.number()
    .integer()
    .min(1)
    .required(),
  WHATSAPP_PROVIDER: Joi.string().valid('mock', 'meta').required(),
  WHATSAPP_GRAPH_API_BASE_URL: Joi.string().uri().required(),
  WHATSAPP_GRAPH_API_VERSION: Joi.when('WHATSAPP_PROVIDER', {
    is: 'meta',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  WHATSAPP_PHONE_NUMBER_ID: Joi.when('WHATSAPP_PROVIDER', {
    is: 'meta',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  WHATSAPP_BUSINESS_ACCOUNT_ID: Joi.string().allow('').required(),
  WHATSAPP_ACCESS_TOKEN: Joi.when('WHATSAPP_PROVIDER', {
    is: 'meta',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  WHATSAPP_VERIFY_TOKEN: Joi.string().required(),
  WHATSAPP_APP_SECRET: Joi.when('WHATSAPP_VALIDATE_SIGNATURE', {
    is: true,
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  WHATSAPP_VALIDATE_SIGNATURE: Joi.boolean().required(),
  WHATSAPP_WELCOME_TEMPLATE_NAME: Joi.string().allow('').default(''),
  WHATSAPP_WELCOME_TEMPLATE_LANGUAGE: Joi.string().allow('').default('es_MX'),
  WHATSAPP_WELCOME_TEMPLATE_USES_NAME_PARAMETER: Joi.boolean().default(true),
  AI_PROVIDER: Joi.string().valid('mock', 'openai', 'gemini').required(),
  AI_MODEL: Joi.when('AI_PROVIDER', {
    is: 'mock',
    then: Joi.string().default('mock-alice'),
    otherwise: Joi.string().required(),
  }),
  OPENAI_API_KEY: Joi.when('AI_PROVIDER', {
    is: 'openai',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  GEMINI_API_KEY: Joi.when('AI_PROVIDER', {
    is: 'gemini',
    then: Joi.string().required(),
    otherwise: Joi.string().allow('').required(),
  }),
  AI_TIMEOUT_MS: Joi.number().min(1000).required(),
  AI_MAX_OUTPUT_TOKENS: Joi.number().min(1).required(),
  AI_STORE: Joi.boolean().required(),
  CRM_WEBHOOK_SECRET: Joi.string().allow('').required(),
  CRM_ALICE_HANDOFFS_URL: Joi.string().uri().allow('').required(),
  CRM_ALICE_INTEGRATION_SECRET: Joi.string().allow('').required(),
  BUSINESS_HOURS_START: Joi.string()
    .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
    .allow('')
    .default('07:00'),
  BUSINESS_HOURS_END: Joi.string()
    .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
    .allow('')
    .default('22:00'),
  BUSINESS_HOURS_DAYS: Joi.string()
    .pattern(/^[1-7](\s*,\s*[1-7])*$/)
    .allow('')
    .default('1,2,3,4,5'),
  BUSINESS_HOURS_HOLIDAYS: Joi.string()
    .pattern(/^(\d{4}-)?\d{2}-\d{2}(\s*,\s*(\d{4}-)?\d{2}-\d{2})*$/)
    .allow('')
    .default('01-01,05-01,09-16,12-25,2027-02-01,2027-03-15,2027-11-15'),
  OUT_OF_HOURS_MESSAGE: Joi.string().allow('').default(''),
  RETENTION_ENABLED: Joi.boolean().default(false),
  RETENTION_DRY_RUN: Joi.boolean().default(true),
  RETENTION_CONVERSATION_MONTHS: Joi.number().integer().min(1).default(6),
  RETENTION_WEBHOOK_DAYS: Joi.number().integer().min(1).default(30),
  RETENTION_BATCH_SIZE: Joi.number().integer().min(1).default(200),
}).unknown(true);
