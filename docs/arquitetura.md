# Arquitetura e regras de camada

```
api/src/
  main.ts            ponto de montagem: repositories -> services -> createApp(services)
  jobs/triage-worker.ts  entrada do worker: ticketRepository + TriageService + ai-client
  config/            ÚNICO lugar que lê process.env (G5); endereços padrão ficam aqui (G11)
  domain/            tipos, AppError (status + código da API) e funções puras
  http/              Express: app, rotas, middlewares, erros. Só conhece services (G4)
  services/          regras de negócio. Sem express/multer/http (G6). Recebem repositories por injeção
  repositories/      Prisma. Interfaces + implementação
  integrations/      cliente de IA (fake e OpenAI). Único lugar com `openai` (G7)
web/src/
  config/            ÚNICO lugar que lê import.meta.env (G5)
  api/               chamadas HTTP e tipos do contrato (o front não importa api/, G8)
  pages/, components/, utils/
```

## Como as violações antigas foram corrigidas

| Antes | Agora |
|---|---|
| Rotas criavam services com repositories e consultavam o Prisma (stats, health, `/me`, sugestão) | Rotas são fábricas (`ticketRoutes(services)`) e `main.ts` monta tudo; `StatsService`, `HealthService`, `SuggestionService` e `AuthService.profile` com repositories próprios |
| Services lançavam `HttpError` de `http/` e o upload recebia `Request` do Express | `AppError` em `domain/errors.ts`; upload recebe `UploadedFile` do domínio |
| `process.env` em rotas, middleware, worker, ai-client e serviço de anexos | `config/http.ts`, `config/ai.ts`, `config/uploads.ts`, `config/worker.ts` |
| Rota de sugestão chamava a OpenAI direto | usa `suggestReply` de `integrations/ai-client.ts` (mesmo texto no modo fake) |
| Front importava tipos de `api/src/domain` | tipos do contrato em `web/src/api/tickets.ts` |
| Ciclo `ticket-service` ↔ `notification-service` | `formatTicketRef` em `domain/ticket.ts` |
| Worker com `PrismaClient` próprio | `TriageService` + `ticketRepository` |
| `any` em handlers, erros e repositories | tipos do domínio, `Prisma.TicketWhereInput`, `currentUser(req)` via `WeakMap` no middleware |
| Código morto: `utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency`, `lodash`, `axios`, exports | removido |

A API respondeu igual antes e depois: a suíte `blackbox/` (51 testes) passa contra cada cópia.
