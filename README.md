# chatbot-alice

ALICE stands for `Artificial Labile Intelligence Cybernetic Existence`.

NestJS backend for an enterprise chatbot connected to the WhatsApp Business Cloud API, using hexagonal architecture, asynchronous queues, PostgreSQL, Prisma, and pluggable AI providers for local development and production.

## Current status

Initial functional foundation of the modular monolith. Local startup uses mock AI and WhatsApp providers by default.

## Requirements

- Node.js 22
- pnpm 11
- Docker

## Main commands

```bash
pnpm install
pnpm docker:up
pnpm prisma:generate
pnpm db:migrate --name initial_schema
pnpm start:dev
```

Full validation:

```bash
pnpm check
```

## Initial endpoints

- `http://localhost:3000/api/v1`
- `http://localhost:3000/docs`
- `http://localhost:3000/api/v1/health/live`
- `http://localhost:3000/api/v1/health/ready`
- `GET /api/v1/auto-replies`
- `POST /api/v1/auto-replies`
- `GET /api/v1/webhooks/whatsapp`
- `POST /api/v1/webhooks/whatsapp`

## Environment variables

Versioned files:

- `.env.example`
- `.env.test`
- `.env.production.example`

For local development, `.env` is provided with mock providers. No real OpenAI, Gemini, or Meta credentials are required to start the application.

AI provider selection:

- `AI_PROVIDER=mock|openai|gemini`
- `AI_MODEL=<provider-model-name>`
- `OPENAI_API_KEY` only when `AI_PROVIDER=openai`
- `GEMINI_API_KEY` only when `AI_PROVIDER=gemini`

CRM human handoff integration:

- `CRM_ALICE_INTEGRATION_SECRET` must match APM's integration secret.
- When the candidate requests an advisor (main menu option 5, or the `asesor`/`humano`/`ayuda` keywords from anywhere), ALICE calls `CRM_ALICE_HANDOFFS_URL` so APM finds the lead by phone (falling back to email) and creates an immediate WhatsApp follow-up in the assigned mailbox. ALICE asks no qualifying questions before this call — leads are expected to already exist in APM by the time they reach ALICE.
- APM is the source of truth for lead ownership. If a lead already has an advisor, ALICE keeps that assignment intact and shows the candidate that advisor's real contact — same as a brand-new assignment — instead of a mailbox/reassignment message. Only new or unassigned leads enter automatic distribution.
- Handoff replies always use the advisor actually assigned by the CRM; WhatsApp links are normalized for Mexico and known placeholder numbers are omitted. If that advisor is itself the Buzón de Leads mailbox account, ALICE just says a human will reach out, with no link.
- If APM cannot find the lead (the handoff request fails, e.g. a 422), ALICE restarts the flow to the main menu instead of leaving the candidate without a reply.

Guided Au Pair flow:

- The main menu offers four informational options (what an Au Pair does, requirements, application process, safety/trust) plus **Contactar a mi asesor**, which hands off immediately — no name/age/email/city/English-level questions.

WhatsApp images (optional legacy assets):

- `CHATBOT_PUBLIC_BASE_URL` must be the public HTTPS origin of this backend (for example, `https://alice.example.com`). Meta downloads images from `/api/v1/assets/<filename>`.
- The CRM welcome template may use `principal.jpeg`; the current guided flow defined in the approved script is text-only.
- Image files live in `public/images`. Meta must be able to reach the configured URL without authentication.
- If APM has not yet saved flow nodes, ALICE uses its built-in flow and its public image URLs as a safe fallback. Once a node is saved from APM, that node's text and image take precedence; a removed image stays removed.

Data retention (see [ADR 0005](docs/adr/0005-data-retention.md)):

- A daily BullMQ job at 3 a.m. Mexico City time deletes webhook events older than `RETENTION_WEBHOOK_DAYS` and conversations with no activity for `RETENTION_CONVERSATION_MONTHS`, including their messages. A contact is deleted with its last conversation. **Deletion cannot be undone.**
- `RETENTION_ENABLED=false` by default: nothing runs and any previous schedule is removed at startup.
- `RETENTION_DRY_RUN=true` by default: the job only logs what it would delete. Set it to `false` to purge, after taking a database backup.
- `RETENTION_BATCH_SIZE` sets the rows per transaction.
- Purging does not shrink the disk: PostgreSQL reuses the freed space. Reclaiming it requires `VACUUM FULL`, which locks the table.

CRM welcome templates:

- Set `WHATSAPP_WELCOME_TEMPLATE_NAME` to an approved Meta template name (for example, `bienvenida_registro`) and `WHATSAPP_WELCOME_TEMPLATE_LANGUAGE=es_MX`.
- Set `WHATSAPP_WELCOME_TEMPLATE_USES_NAME_PARAMETER=true` only when the Meta template contains `{{1}}` for the lead name. For the menu-first template without variables, set it to `false` so ALICE sends no body parameter to Meta.
- When those values are configured, `POST /api/v1/webhooks/crm/welcome-message` sends the approved template with `principal.jpeg` as its image header. The menu-first template can list options 1–5; the candidate's numeric reply enters the matching ALICE flow node without requiring a greeting.
- The `welcome_zapier_lead` auto-reply is provisioned by the database migration. It must remain active; its stored text is an administrative record, while WhatsApp sends the approved Meta template.
- The template must only be triggered for leads that explicitly accepted WhatsApp communications.

## Deterministic replies

Predetermined replies can be resolved before AI.

- Entries live in `alc_auto_replies`
- They can be edited with `pnpm db:studio`
- They can also be managed from Swagger with `GET /api/v1/auto-replies` and `POST /api/v1/auto-replies`
- Matching runs before `AiGateway`
- If an active rule matches, ALICE replies without consuming AI tokens

## Conversation restart

The guided Au Pair flow restarts from the main menu when a candidate sends a
new message after `CONVERSATION_INACTIVITY_TIMEOUT_MINUTES` of inactivity
(30 minutes by default), or after a flow has finished. Conversation history is
kept; only the active flow state is restarted.

## Business hours notice

Outside business hours (America/Mexico_City), ALICE sends one extra message
after its reply when the candidate writes for the first time, sees the welcome
menu, or asks for an advisor. The advisor handoff to the CRM is unchanged.

- `BUSINESS_HOURS_START` / `BUSINESS_HOURS_END` (`07:00` / `22:00`)
- `BUSINESS_HOURS_DAYS` (`1,2,3,4,5`, where 1 is Monday)
- `BUSINESS_HOURS_HOLIDAYS` (`MM-DD` every year or `YYYY-MM-DD` once; the
  default has Mexico's statutory holidays, so update the movable ones yearly)

The text (and optional image) is the `out-of-hours` flow node, edited from APM
under Alice messages > Conversation flow. It does not follow the hour variables,
so update it when you change them.

The CRM welcome sent as a Meta template cannot be edited, so the notice goes out
when the candidate replies.

## WhatsApp outbound messages

Outbound WhatsApp messages currently support:

- `TEXT`
- `IMAGE`

For `IMAGE` messages:

- `text` is used as the optional caption
- `metadata.imageUrl` is required
- The image URL must be publicly accessible by Meta

Example payload shape at the domain level:

```json
{
  "type": "IMAGE",
  "text": "Conoce nuestro brochure",
  "metadata": {
    "imageUrl": "https://example.com/brochure.jpg"
  }
}
```

## Architecture

- Modular monolith.
- Per-module layers: `domain`, `application`, `infrastructure`, `presentation`.
- The domain does not depend on NestJS, Prisma, Redis, BullMQ, or external SDKs.
- AI does not access the database directly.
- The webhook flow persists first and responds quickly; heavy work is sent to queues.

Summary flow:

```text
HTTP Webhook
  -> verification/signature
  -> event persistence
  -> inbound queue
  -> processing
  -> inbound message
  -> AI
  -> outbound message
  -> outbound queue
  -> WhatsApp
```

## Stack

- NestJS
- Strict TypeScript
- pnpm
- Prisma + PostgreSQL
- Redis + BullMQ
- OpenAI Responses API
- Swagger
- Pino
- Jest
- Docker

## Conventions

- Table prefix: `alc_`
- Single package manager: `pnpm`
- Do not use `npm` or `npx`
- Do not add secrets to the repository
- Commit convention:

```text
[TYPE] module - Short description

Reason:
Explain the reason.

Changes:
- Change one.
- Change two.
```

Suggested types: `INIT`, `ADD`, `UPDATE`, `FIX`, `REFACTOR`, `DOCS`, `TEST`, `CHORE`.

## Security

- Helmet
- Allowlist-based CORS
- Global rate limiting per real client IP (`APP_TRUST_PROXY`, default 1 hop in production behind Caddy)
- Secret redaction in logs
- Optional webhook HMAC signature
- Webhook idempotency
- Asynchronous processing

## Troubleshooting

- If `pnpm` blocks scripts, approve only the packages that are actually required.
- If Docker is not available, run at least `pnpm prisma:generate`.
- If Postgres or Redis are missing, `health/ready` will return an error.

## Production deployment

The GitHub Actions workflow `.github/workflows/deploy-vps.yml` runs `pnpm check`
on pushes to `main`. On the VPS, a systemd timer runs
`deploy/auto-deploy.sh` every minute. It fetches `origin/main` and rebuilds the
production Compose stack only when a new commit is available and the
`validate` GitHub Actions check has passed. This pull-based setup does not need
GitHub SSH secrets or inbound SSH access from GitHub.

Install `deploy/chatbot-alice-auto-deploy.service` and
`deploy/chatbot-alice-auto-deploy.timer` into `/etc/systemd/system`, then run
`systemctl daemon-reload && systemctl enable --now chatbot-alice-auto-deploy.timer`.
The existing VPS `.env`, server-specific `deploy/Caddyfile`, and named database
and Redis volumes must be kept in place.

## Additional documentation

- `docs/architecture.md`
- `docs/adr/`
- `AGENTS.md`
- `AGENT.md`
- `CLAUDE.md`
