import { InMemoryFlowDefinitionRepository } from '@modules/conversation-flow/infrastructure/repositories/in-memory-flow-definition.repository';
import { InMemoryAutoReplyRepository } from '@modules/auto-replies/infrastructure/repositories/in-memory-auto-reply.repository';
import { ResolveAutoReplyUseCase } from '@modules/auto-replies/application/use-cases/resolve-auto-reply.use-case';
import { RequestHumanHandoffTool } from '@modules/handoff/infrastructure/tools/request-human-handoff.tool';
import { InMemoryAiRunRepository } from '@modules/persistence/infrastructure/repositories/in-memory-ai-run.repository';
import { InMemoryContactRepository } from '@modules/persistence/infrastructure/repositories/in-memory-contact.repository';
import { InMemoryConversationRepository } from '@modules/persistence/infrastructure/repositories/in-memory-conversation.repository';
import { InMemoryHandoffRepository } from '@modules/persistence/infrastructure/repositories/in-memory-handoff.repository';
import { InMemoryMessageRepository } from '@modules/persistence/infrastructure/repositories/in-memory-message.repository';
import { InMemoryStore } from '@modules/persistence/infrastructure/repositories/in-memory.store';
import { MockAiGateway } from '@modules/ai/infrastructure/adapters/mock-ai.gateway';
import { InMemoryQueueAdapter } from '../../infrastructure/adapters/in-memory-queue.adapter';
import { GenerateConversationReplyUseCase } from './generate-conversation-reply.use-case';
import { ProcessInboundWhatsAppMessageUseCase } from './process-inbound-whatsapp-message.use-case';
import { QueueOutboundMessageUseCase } from './queue-outbound-message.use-case';
import { RequestHumanHandoffUseCase } from './request-human-handoff.use-case';
import { ConversationFlowStateService } from '@modules/conversation-flow/application/conversation-flow-state.service';
import { ParsedWhatsAppWebhook } from '../../infrastructure/parsers/whatsapp-webhook.parser';
import { OutOfHoursNoticeService } from '../services/out-of-hours-notice.service';

describe('ProcessInboundWhatsAppMessageUseCase', () => {
  const incomingMessage = (
    externalId: string,
    text: string,
  ): ParsedWhatsAppWebhook => ({
    externalId,
    eventType: 'text',
    contactExternalId: '5215550000001',
    contactName: 'Cliente Demo',
    from: '5215550000001',
    messageId: externalId,
    messageType: 'TEXT',
    text,
    locale: 'es-MX',
    payload: {},
    statusUpdate: null,
  });

  it('starts the Au Pair flow before invoking the AI fallback', async () => {
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const generateConversationReplyUseCase =
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      );
    const resolveAutoReplyUseCase = new ResolveAutoReplyUseCase(
      new InMemoryAutoReplyRepository(),
    );
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      resolveAutoReplyUseCase,
      generateConversationReplyUseCase,
      new QueueOutboundMessageUseCase(queue),
    );

    await useCase.execute({
      externalId: 'wamid.1',
      eventType: 'text',
      contactExternalId: '5215550000001',
      contactName: 'Cliente Demo',
      from: '5215550000001',
      messageId: 'wamid.1',
      messageType: 'TEXT',
      text: 'Hola ALICE',
      locale: 'es-MX',
      payload: {},
      statusUpdate: null,
    });

    expect(store.messages.size).toBe(2);
    expect(queue.outboundJobs).toHaveLength(1);
    const outbound = [...store.messages.values()].find(
      (message) => message.direction === 'OUTBOUND',
    );
    expect(outbound?.text).toContain('Requisitos para ser Au Pair');
    expect(store.aiRuns.size).toBe(0);
  });

  it('asks for text again when the candidate sends an image', async () => {
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      new ResolveAutoReplyUseCase(new InMemoryAutoReplyRepository()),
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      ),
      new QueueOutboundMessageUseCase(queue),
    );

    await useCase.execute({
      ...incomingMessage('wamid.image.1', ''),
      eventType: 'image',
      messageType: 'IMAGE',
      text: null,
    });

    const messages = [...store.messages.values()];
    const inbound = messages.find((message) => message.direction === 'INBOUND');
    const outbound = messages.find(
      (message) => message.direction === 'OUTBOUND',
    );
    expect(inbound?.type).toBe('UNKNOWN');
    expect(inbound?.metadata.whatsAppMessageType).toBe('IMAGE');
    expect(outbound?.text).toContain('solo puedo leer mensajes de texto');
    expect(queue.outboundJobs).toHaveLength(1);
  });

  it('gives the flow precedence over auto replies on a new conversation', async () => {
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const generateConversationReplyUseCase =
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      );
    const resolveAutoReplyUseCase = new ResolveAutoReplyUseCase(
      new InMemoryAutoReplyRepository([
        {
          id: 'reply-1',
          key: 'business_hours',
          title: 'Business hours',
          matchType: 'CONTAINS',
          patterns: ['horario'],
          responseText:
            'Nuestro horario es de lunes a viernes de 9:00 a 18:00.',
          responseImageUrl: null,
          priority: 10,
          isActive: true,
          locale: 'es-MX',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    );
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      resolveAutoReplyUseCase,
      generateConversationReplyUseCase,
      new QueueOutboundMessageUseCase(queue),
    );

    await useCase.execute({
      externalId: 'wamid.2',
      eventType: 'text',
      contactExternalId: '5215550000001',
      contactName: 'Cliente Demo',
      from: '5215550000001',
      messageId: 'wamid.2',
      messageType: 'TEXT',
      text: 'Quiero saber su horario',
      locale: 'es-MX',
      payload: {},
      statusUpdate: null,
    });

    expect(store.aiRuns.size).toBe(0);
    const outbound = [...store.messages.values()].find(
      (message) => message.direction === 'OUTBOUND',
    );
    expect(outbound?.text).toContain('No entendí');
    expect(outbound?.text).not.toContain('Te damos la bienvenida');
    expect(outbound?.metadata.responseSource).toBe('CONVERSATION_FLOW');
  });

  it('starts the flow even when an auto reply has media', async () => {
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const generateConversationReplyUseCase =
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      );
    const resolveAutoReplyUseCase = new ResolveAutoReplyUseCase(
      new InMemoryAutoReplyRepository([
        {
          id: 'reply-2',
          key: 'welcome',
          title: 'Welcome',
          matchType: 'CONTAINS',
          patterns: ['hola'],
          responseText: 'Bienvenida a Au Pair Mexico',
          responseImageUrl:
            'https://aupairmexico.com/wp-content/uploads/2025/04/23-2.png',
          priority: 20,
          isActive: true,
          locale: 'es-MX',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    );
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      resolveAutoReplyUseCase,
      generateConversationReplyUseCase,
      new QueueOutboundMessageUseCase(queue),
    );

    await useCase.execute({
      externalId: 'wamid.3',
      eventType: 'text',
      contactExternalId: '5215550000001',
      contactName: 'Cliente Demo',
      from: '5215550000001',
      messageId: 'wamid.3',
      messageType: 'TEXT',
      text: 'Hola',
      locale: 'es-MX',
      payload: {},
      statusUpdate: null,
    });

    const outbound = [...store.messages.values()].find(
      (message) => message.direction === 'OUTBOUND',
    );

    expect(outbound?.type).toBe('TEXT');
    expect(outbound?.text).toContain('Requisitos para ser Au Pair');
    expect(outbound?.metadata.responseSource).toBe('CONVERSATION_FLOW');
  });

  it.each([
    [
      'ALREADY_ASSIGNED',
      'https://wa.me/5215550000000',
      'https://wa.me/525550000000',
    ],
    [
      'NEW_ASSIGNMENT',
      'https://wa.me/5550000000',
      'https://wa.me/525550000000',
    ],
    ['ALREADY_ASSIGNED', 'https://wa.me/521234567890', null],
    ['ALREADY_ASSIGNED', null, null],
  ] as const)(
    'uses the assigned advisor contact for %s with phone %s',
    async (routing, whatsappLink, expectedLink) => {
      const store = new InMemoryStore();
      const contactRepository = new InMemoryContactRepository(store);
      const conversationRepository = new InMemoryConversationRepository(store);
      const messageRepository = new InMemoryMessageRepository(store);
      const aiRunRepository = new InMemoryAiRunRepository(store);
      const handoffRepository = new InMemoryHandoffRepository(store);
      const queue = new InMemoryQueueAdapter();
      const handoffUseCase = new RequestHumanHandoffUseCase(
        handoffRepository,
        conversationRepository,
      );
      const apmHandoffPort = {
        request: jest.fn().mockResolvedValue({
          routing,
          advisor: {
            name: 'Asesor existente',
            whatsappLink,
            imageUrl: 'https://crm.example/advisor.jpg',
            isMailbox: false,
          },
          mailboxWhatsAppLink: 'https://wa.me/1234567890',
        }),
      };
      const useCase = new ProcessInboundWhatsAppMessageUseCase(
        contactRepository,
        conversationRepository,
        messageRepository,
        new ResolveAutoReplyUseCase(new InMemoryAutoReplyRepository()),
        new GenerateConversationReplyUseCase(
          new MockAiGateway(),
          aiRunRepository,
          messageRepository,
          [new RequestHumanHandoffTool(handoffUseCase)],
        ),
        new QueueOutboundMessageUseCase(queue),
        new ConversationFlowStateService(),
        handoffUseCase,
        apmHandoffPort,
      );

      for (const [externalId, text] of [
        ['wamid.flow.1', 'Hola'],
        ['wamid.flow.2', '5'],
      ]) {
        await useCase.execute(incomingMessage(externalId, text));
      }

      const handoffMessage = [...store.messages.values()].find(
        (message) =>
          message.direction === 'OUTBOUND' &&
          message.text?.includes('Tu asesor asignado es'),
      );
      expect(handoffMessage).toBeDefined();
      expect(handoffMessage?.text).toContain('Asesor existente');
      expect(handoffMessage?.text).not.toContain('1234567890');
      expect(handoffMessage?.text).not.toContain('reasignación');
      if (expectedLink) expect(handoffMessage?.text).toContain(expectedLink);
      else expect(handoffMessage?.text).not.toContain('https://wa.me/');
      expect(handoffMessage?.type).toBe(
        routing === 'NEW_ASSIGNMENT' ? 'IMAGE' : 'TEXT',
      );
      expect(apmHandoffPort.request).toHaveBeenCalledTimes(1);
    },
  );

  it('responde con el menú (en vez de quedarse sin contestar) cuando el handoff a APM falla', async () => {
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const apmHandoffPort = {
      // Asi falla hoy en producción: el lead escribe "asesor" antes de que
      // exista su registro en APM (recién se crea al llegar al link de
      // perfilación), y APM responde 422 "No se encontró el lead".
      request: jest
        .fn()
        .mockRejectedValue(
          new Error('APM handoff request failed with 422: lead not found'),
        ),
    };
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      new ResolveAutoReplyUseCase(new InMemoryAutoReplyRepository()),
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      ),
      new QueueOutboundMessageUseCase(queue),
      new ConversationFlowStateService(),
      handoffUseCase,
      apmHandoffPort,
    );

    await useCase.execute(incomingMessage('wamid.handoff-fail.1', 'asesor'));

    const outboundMessages = [...store.messages.values()].filter(
      (message) => message.direction === 'OUTBOUND',
    );
    expect(outboundMessages).toHaveLength(1);
    expect(outboundMessages[0].text).toContain('bienvenida');
    expect(outboundMessages[0].text).not.toContain('Tu asesor asignado');

    const [conversation] = [...store.conversations.values()];
    expect(conversation.status).toBe('OPEN');
    const openHandoff = await handoffRepository.findOpenByConversationId(
      conversation.id,
    );
    expect(openHandoff).toBeNull();
  });

  it('notifica al asesor aunque falle el guardado de su contacto (recordAdvisorContact)', async () => {
    // Antes, recordAdvisorContact estaba dentro del mismo try/catch que el
    // handoff a APM: si fallaba (ej. caida momentanea de la BD) DESPUES de
    // que APM ya habia asignado un asesor, el catch reiniciaba el flujo al
    // menu principal -- pero handoffSucceeded ya habia quedado en true, asi
    // que el asesor SI era notificado mas abajo. El candidato terminaba
    // viendo la bienvenida otra vez mientras un asesor ya lo esperaba.
    const store = new InMemoryStore();
    const contactRepository = new InMemoryContactRepository(store);
    const conversationRepository = new InMemoryConversationRepository(store);
    const messageRepository = new InMemoryMessageRepository(store);
    const aiRunRepository = new InMemoryAiRunRepository(store);
    const handoffRepository = new InMemoryHandoffRepository(store);
    const queue = new InMemoryQueueAdapter();
    const handoffUseCase = new RequestHumanHandoffUseCase(
      handoffRepository,
      conversationRepository,
    );
    const apmHandoffPort = {
      request: jest.fn().mockResolvedValue({
        routing: 'NEW_ASSIGNMENT',
        advisor: {
          name: 'Asesor existente',
          whatsappLink: 'https://wa.me/5215550000000',
          imageUrl: 'https://crm.example/advisor.jpg',
          isMailbox: false,
        },
        mailboxWhatsAppLink: 'https://wa.me/1234567890',
      }),
    };
    const conversationFlowStateService = new ConversationFlowStateService();
    jest
      .spyOn(conversationFlowStateService, 'recordAdvisorContact')
      .mockRejectedValue(new Error('DB temporalmente no disponible'));
    const useCase = new ProcessInboundWhatsAppMessageUseCase(
      contactRepository,
      conversationRepository,
      messageRepository,
      new ResolveAutoReplyUseCase(new InMemoryAutoReplyRepository()),
      new GenerateConversationReplyUseCase(
        new MockAiGateway(),
        aiRunRepository,
        messageRepository,
        [new RequestHumanHandoffTool(handoffUseCase)],
      ),
      new QueueOutboundMessageUseCase(queue),
      conversationFlowStateService,
      handoffUseCase,
      apmHandoffPort,
    );

    for (const [externalId, text] of [
      ['wamid.record-fail.1', 'Hola'],
      ['wamid.record-fail.2', '5'],
    ]) {
      await useCase.execute(incomingMessage(externalId, text));
    }

    const handoffMessage = [...store.messages.values()].find(
      (message) =>
        message.direction === 'OUTBOUND' &&
        message.text?.includes('Tu asesor asignado es'),
    );
    expect(handoffMessage).toBeDefined();
    expect(handoffMessage?.text).not.toContain('bienvenida');

    const [conversation] = [...store.conversations.values()];
    const openHandoff = await handoffRepository.findOpenByConversationId(
      conversation.id,
    );
    expect(openHandoff).not.toBeNull();
  });
  describe('out of hours notice', () => {
    const buildUseCase = () => {
      const flowDefinitionRepository = new InMemoryFlowDefinitionRepository();
      const store = new InMemoryStore();
      const conversationRepository = new InMemoryConversationRepository(store);
      const messageRepository = new InMemoryMessageRepository(store);
      const useCase = new ProcessInboundWhatsAppMessageUseCase(
        new InMemoryContactRepository(store),
        conversationRepository,
        messageRepository,
        new ResolveAutoReplyUseCase(new InMemoryAutoReplyRepository()),
        new GenerateConversationReplyUseCase(
          new MockAiGateway(),
          new InMemoryAiRunRepository(store),
          messageRepository,
          [],
        ),
        new QueueOutboundMessageUseCase(new InMemoryQueueAdapter()),
        new ConversationFlowStateService(),
        new RequestHumanHandoffUseCase(
          new InMemoryHandoffRepository(store),
          conversationRepository,
        ),
        undefined,
        undefined,
        new OutOfHoursNoticeService(
          {
            start: '07:00',
            end: '22:00',
            days: [1, 2, 3, 4, 5, 6, 7],
            holidays: [],
          },
          flowDefinitionRepository,
        ),
      );
      const notices = () =>
        [...store.messages.values()].filter(
          (message) =>
            message.metadata.responseSource === 'OUT_OF_HOURS_NOTICE',
        );
      return { useCase, notices, flowDefinitionRepository };
    };

    afterEach(() => jest.useRealTimers());

    const setMexicoTime = (time: string) =>
      jest.useFakeTimers().setSystemTime(new Date(`2026-12-16T${time}-06:00`));

    it('warns at night on the first message and when asking for an advisor', async () => {
      setMexicoTime('23:30:00');
      const { useCase, notices } = buildUseCase();

      await useCase.execute(incomingMessage('wamid.night.1', 'Hola'));
      expect(notices()).toHaveLength(1);
      expect(notices()[0].text).toContain('7:00 a. m. a 10:00 p. m.');

      await useCase.execute(incomingMessage('wamid.night.2', '2'));
      expect(notices()).toHaveLength(1);

      await useCase.execute(incomingMessage('wamid.night.3', 'asesor'));
      expect(notices()).toHaveLength(2);
    });

    it('sends the text edited from APM', async () => {
      setMexicoTime('23:30:00');
      const { useCase, notices, flowDefinitionRepository } = buildUseCase();
      await flowDefinitionRepository.updateNode('out-of-hours', {
        content: 'Texto nuevo de marketing',
      });

      await useCase.execute(incomingMessage('wamid.edit.1', 'Hola'));

      expect(notices()[0].text).toBe('Texto nuevo de marketing');
    });

    it('changes nothing during business hours', async () => {
      setMexicoTime('12:00:00');
      const { useCase, notices } = buildUseCase();

      await useCase.execute(incomingMessage('wamid.day.1', 'Hola'));
      await useCase.execute(incomingMessage('wamid.day.2', 'asesor'));

      expect(notices()).toHaveLength(0);
    });
  });
});
