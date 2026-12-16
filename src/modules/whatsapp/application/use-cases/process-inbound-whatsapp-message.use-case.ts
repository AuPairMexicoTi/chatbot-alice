import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  CONTACT_REPOSITORY,
  ContactRepository,
} from '@modules/contacts/application/ports/contact.repository';
import {
  CONVERSATION_REPOSITORY,
  ConversationRepository,
} from '@modules/conversations/application/ports/conversation.repository';
import {
  MESSAGE_REPOSITORY,
  MessageRepository,
} from '@modules/messaging/application/ports/message.repository';
import { ResolveAutoReplyUseCase } from '@modules/auto-replies/application/use-cases/resolve-auto-reply.use-case';
import { QueueOutboundMessageUseCase } from './queue-outbound-message.use-case';
import { GenerateConversationReplyUseCase } from './generate-conversation-reply.use-case';
import { ParsedWhatsAppWebhook } from '../../infrastructure/parsers/whatsapp-webhook.parser';
import { ConversationFlowStateService } from '@modules/conversation-flow/application/conversation-flow-state.service';
import {
  APM_HANDOFF_PORT,
  ApmHandoffResult,
  ApmHandoffPort,
} from '@modules/conversation-flow/application/ports/apm-handoff.port';
import { RequestHumanHandoffUseCase } from './request-human-handoff.use-case';
import { ConversationInactivityService } from '../services/conversation-inactivity.service';
import { OutOfHoursNoticeService } from '../services/out-of-hours-notice.service';
import { normalizeWhatsAppContactId } from '../../domain/whatsapp-phone';

@Injectable()
export class ProcessInboundWhatsAppMessageUseCase {
  private readonly logger = new Logger(
    ProcessInboundWhatsAppMessageUseCase.name,
  );

  constructor(
    @Inject(CONTACT_REPOSITORY)
    private readonly contactRepository: ContactRepository,
    @Inject(CONVERSATION_REPOSITORY)
    private readonly conversationRepository: ConversationRepository,
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: MessageRepository,
    private readonly resolveAutoReplyUseCase: ResolveAutoReplyUseCase,
    private readonly generateConversationReplyUseCase: GenerateConversationReplyUseCase,
    private readonly queueOutboundMessageUseCase: QueueOutboundMessageUseCase,
    @Inject(ConversationFlowStateService)
    private readonly conversationFlowStateService = new ConversationFlowStateService(),
    private readonly requestHumanHandoffUseCase?: RequestHumanHandoffUseCase,
    @Inject(APM_HANDOFF_PORT) private readonly apmHandoffPort?: ApmHandoffPort,
    @Optional()
    private readonly conversationInactivityService?: ConversationInactivityService,
    @Optional()
    private readonly outOfHoursNoticeService?: OutOfHoursNoticeService,
  ) {}

  async execute(payload: ParsedWhatsAppWebhook): Promise<void> {
    if (!payload.contactExternalId || !payload.from) {
      return;
    }

    // El wa_id que manda Meta ya suele venir en el formato canonico, pero se
    // normaliza igual para que ambos caminos (este y SendWelcomeMessageUseCase)
    // garanticen el mismo externalId sin depender de que Meta nunca cambie
    // su formato -- ver whatsapp-phone.ts.
    const contact = await this.contactRepository.upsert({
      externalId: normalizeWhatsAppContactId(payload.contactExternalId),
      name: payload.contactName,
      phoneNumber: payload.from,
    });

    const conversation =
      await this.conversationRepository.getOrCreateByContactId(
        contact.id,
        payload.locale,
      );

    const outOfHoursNotice =
      (await this.outOfHoursNoticeService?.getNotice()) ?? null;
    // Se consulta antes de guardar el mensaje entrante. La bienvenida del CRM
    // es saliente, asi que la primera respuesta del lead sigue contando.
    const isFirstInbound =
      outOfHoursNotice !== null &&
      !(
        await this.messageRepository.listRecentByConversationId(
          conversation.id,
          20,
        )
      ).some((message) => message.direction === 'INBOUND');

    await this.messageRepository.create({
      conversationId: conversation.id,
      direction: 'INBOUND',
      type: payload.messageType === 'TEXT' ? 'TEXT' : 'UNKNOWN',
      providerMessageId: payload.messageId,
      text: payload.text,
      status: 'RECEIVED',
      metadata: { whatsAppMessageType: payload.messageType },
    });

    let flowResult = await this.conversationFlowStateService.advance(
      conversation.id,
      {
        text: payload.text,
        messageType: payload.messageType,
      },
    );
    let handoffResult: ApmHandoffResult | undefined;
    const askedForAdvisor = flowResult.requestHandoff;
    if (flowResult.requestHandoff) {
      const values = flowResult.state.variables;
      let handoffSucceeded = !this.apmHandoffPort;
      if (this.apmHandoffPort) {
        try {
          handoffResult = await this.apmHandoffPort.request({
            phone: contact.phoneNumber,
            email: values.email,
            reason:
              'La candidata solicitó hablar con un asesor desde WhatsApp.',
          });
          flowResult.messages = [this.advisorMessage(handoffResult)];
          handoffSucceeded = true;
        } catch (error) {
          // El handoff a APM falla, por ejemplo, cuando el lead escribe
          // "asesor" antes de que exista su registro en APM (eso recien se
          // crea al llegar al link de perfilacion) -- sin esta red de
          // seguridad, la candidata se queda sin ninguna respuesta. Se
          // reinicia el flujo en vez de marcar la conversacion como
          // "esperando asesor": ningun humano fue notificado en realidad.
          // nestjs-pino espera el mensaje DENTRO del objeto (msg) cuando el
          // primer argumento ya es un objeto -- si se manda como segundo
          // argumento, Logger.call() lo interpreta como "context", no como
          // mensaje (ver nestjs-pino/Logger.js).
          this.logger.error({
            err: error,
            conversationId: conversation.id,
            msg: 'Fallo el handoff a APM',
          });
          flowResult = await this.conversationFlowStateService.restart(
            conversation.id,
          );
        }

        // Try/catch separado del anterior a proposito: aqui el handoff a
        // APM ya tuvo exito y el asesor ya fue asignado, asi que un fallo
        // al guardar su liga de WhatsApp (ej. caida momentanea de la BD) no
        // debe reiniciar el flujo al menu -- eso dejaria a la conversacion
        // en ACTIVE con el asesor ya notificado mas abajo (handoffSucceeded),
        // una contradiccion peor que simplemente no tener el link a mano en
        // el primer fallback (ver ConversationFlowEngine.waitingForAdvisorMessage).
        if (handoffSucceeded && handoffResult) {
          try {
            flowResult.state =
              await this.conversationFlowStateService.recordAdvisorContact(
                conversation.id,
                flowResult.state,
                handoffResult.advisor,
              );
          } catch (error) {
            this.logger.error({
              err: error,
              conversationId: conversation.id,
              msg: 'No se pudo guardar el contacto del asesor',
            });
          }
        }
      }
      if (handoffSucceeded) {
        await this.requestHumanHandoffUseCase?.execute(
          conversation.id,
          'La candidata solicitó hablar con un asesor desde WhatsApp.',
        );
      }
    }
    if (flowResult.state.status === 'ACTIVE')
      await this.conversationInactivityService?.schedule(conversation.id);
    else await this.conversationInactivityService?.cancel(conversation.id);
    for (const text of flowResult.messages) {
      const imageUrl =
        handoffResult?.routing === 'NEW_ASSIGNMENT'
          ? (handoffResult.advisor.imageUrl ?? flowResult.imageUrl ?? null)
          : (flowResult.imageUrl ?? null);
      const hasImage = Boolean(imageUrl);
      const outboundMessage = await this.messageRepository.create({
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        type: hasImage ? 'IMAGE' : 'TEXT',
        providerMessageId: null,
        text,
        status: 'QUEUED',
        metadata: {
          responseSource: 'CONVERSATION_FLOW',
          ...(hasImage ? { imageUrl } : {}),
        },
      });
      await this.queueOutboundMessageUseCase.execute(outboundMessage.id);
    }
    // Va en un mensaje aparte: la bienvenida y el asesor llevan imagen, y el
    // texto agregado podria pasar el limite de caracteres del pie de foto.
    if (
      outOfHoursNotice &&
      flowResult.messages.length > 0 &&
      (isFirstInbound || askedForAdvisor || flowResult.showsWelcome)
    ) {
      const noticeMessage = await this.messageRepository.create({
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        type: outOfHoursNotice.imageUrl ? 'IMAGE' : 'TEXT',
        providerMessageId: null,
        text: outOfHoursNotice.text,
        status: 'QUEUED',
        metadata: {
          responseSource: 'OUT_OF_HOURS_NOTICE',
          ...(outOfHoursNotice.imageUrl
            ? { imageUrl: outOfHoursNotice.imageUrl }
            : {}),
        },
      });
      await this.queueOutboundMessageUseCase.execute(noticeMessage.id);
    }
    if (flowResult.messages.length > 0) return;

    const autoReply = await this.resolveAutoReplyUseCase.execute(
      payload.text,
      conversation.locale,
    );

    if (autoReply) {
      const hasImage = Boolean(autoReply.imageUrl);
      const outboundMessage = await this.messageRepository.create({
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        type: hasImage ? 'IMAGE' : 'TEXT',
        providerMessageId: null,
        text: autoReply.text,
        status: 'QUEUED',
        metadata: {
          responseSource: 'AUTO_REPLY',
          autoReplyId: autoReply.id,
          autoReplyKey: autoReply.key,
          ...(hasImage ? { imageUrl: autoReply.imageUrl } : {}),
        },
      });

      await this.queueOutboundMessageUseCase.execute(outboundMessage.id);
      return;
    }

    const aiResult = await this.generateConversationReplyUseCase.execute(
      conversation.id,
    );

    const outboundMessage = await this.messageRepository.create({
      conversationId: conversation.id,
      direction: 'OUTBOUND',
      type: 'TEXT',
      providerMessageId: null,
      text: aiResult.text,
      status: 'QUEUED',
      metadata: {},
    });

    await this.queueOutboundMessageUseCase.execute(outboundMessage.id);
  }

  private advisorMessage(handoff: ApmHandoffResult): string {
    const advisor = handoff.advisor;
    if (advisor.isMailbox)
      return '¡Excelente! 🙌✨ Un asesor se pondrá en contacto contigo por este medio o por llamada telefónica. 📞\n\n¡Activa tus notificaciones! 🔔💖';
    const whatsappLink = this.advisorWhatsAppLink(advisor.whatsappLink);
    const link = whatsappLink
      ? `\n\n📲 Contáctalo aquí, por favor:\n👉 ${whatsappLink}`
      : '';
    return `¡Excelente! 🙌✨ Tu asesor asignado es *${advisor.name ?? 'tu asesor'}*.\n\nSe pondrá en contacto contigo por este medio o por llamada telefónica. 📞${link}\n\n¡Activa tus notificaciones! 🔔💖`;
  }

  private advisorWhatsAppLink(value: string | null): string | null {
    if (!value) return null;
    const match = /^https:\/\/wa\.me\/(\d{10,15})\/?$/u.exec(value.trim());
    if (!match) return null;
    let digits = match[1];
    const national = digits.slice(-10);
    if (
      ['1234567890', '0123456789', '9876543210', '0987654321'].includes(
        national,
      ) ||
      /^(\d)\1{9}$/u.test(national)
    )
      return null;
    if (/^\d{10}$/u.test(digits)) digits = `52${digits}`;
    else if (/^521\d{10}$/u.test(digits)) digits = `52${digits.slice(3)}`;
    return `https://wa.me/${digits}`;
  }
}
