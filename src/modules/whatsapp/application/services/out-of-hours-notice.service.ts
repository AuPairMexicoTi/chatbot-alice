import { Inject, Injectable } from '@nestjs/common';
import {
  businessHoursConfig,
  BusinessHoursConfig,
} from '../../../../config/business-hours.config';
import {
  defaultOutOfHoursMessage,
  isWithinBusinessHours,
} from '@modules/conversation-flow/domain/business-hours';

@Injectable()
export class OutOfHoursNoticeService {
  constructor(
    @Inject(businessHoursConfig.KEY)
    private readonly config: BusinessHoursConfig,
  ) {}

  // Devuelve el aviso a enviar, o null dentro del horario de atencion.
  getNotice(now: Date = new Date()): string | null {
    if (isWithinBusinessHours(now, this.config)) return null;
    return (
      this.config.outOfHoursMessage.trim() ||
      defaultOutOfHoursMessage(this.config)
    );
  }
}
