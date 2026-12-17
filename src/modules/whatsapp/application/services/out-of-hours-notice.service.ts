import { Inject, Injectable } from '@nestjs/common';
import {
  businessHoursConfig,
  BusinessHoursConfig,
} from '../../../../config/business-hours.config';
import {
  FLOW_DEFINITION_REPOSITORY,
  FlowDefinitionRepository,
} from '@modules/conversation-flow/application/ports/flow-definition.repository';
import { OUT_OF_HOURS_NODE_ID } from '@modules/conversation-flow/domain/aupair-flow.definition';
import { isWithinBusinessHours } from '@modules/conversation-flow/domain/business-hours';

export interface OutOfHoursNotice {
  text: string;
  imageUrl?: string;
}

@Injectable()
export class OutOfHoursNoticeService {
  constructor(
    @Inject(businessHoursConfig.KEY)
    private readonly config: BusinessHoursConfig,
    @Inject(FLOW_DEFINITION_REPOSITORY)
    private readonly flowDefinitionRepository: FlowDefinitionRepository,
  ) {}

  // Devuelve el aviso a enviar, o null dentro del horario de atencion.
  async getNotice(now: Date = new Date()): Promise<OutOfHoursNotice | null> {
    if (isWithinBusinessHours(now, this.config)) return null;
    const { nodes } = await this.flowDefinitionRepository.getDefinition();
    const node = nodes[OUT_OF_HOURS_NODE_ID];
    return node ? { text: node.content, imageUrl: node.imageUrl } : null;
  }
}
