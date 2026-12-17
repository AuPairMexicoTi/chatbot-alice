import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { aiConfig } from './ai.config';
import { appConfig } from './app.config';
import { crmConfig } from './crm.config';
import { conversationFlowConfig } from './conversation-flow.config';
import { businessHoursConfig } from './business-hours.config';
import { mediaConfig } from './media.config';
import { databaseConfig } from './database.config';
import { dataRetentionConfig } from './data-retention.config';
import { envValidationSchema } from './env.validation';
import { redisConfig } from './redis.config';
import { whatsappConfig } from './whatsapp.config';

const createEnvFilePaths = (nodeEnv: string): string[] => [
  `.env.${nodeEnv}.local`,
  `.env.${nodeEnv}`,
  '.env.local',
  '.env',
];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: createEnvFilePaths(process.env.NODE_ENV ?? 'development'),
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        whatsappConfig,
        aiConfig,
        crmConfig,
        conversationFlowConfig,
        mediaConfig,
        dataRetentionConfig,
        businessHoursConfig,
      ],
      validationSchema: envValidationSchema,
    }),
  ],
})
export class ConfigurationModule {}
