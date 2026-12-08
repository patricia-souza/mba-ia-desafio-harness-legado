# AGENTS.md: Balcão

Central de chamados: API Express + Prisma (`api/`), worker de triagem (`api/src/jobs/`), front React + Vite (`web/`).
Responda em português. Este arquivo é um índice: o detalhe está nos links.

## Ambiente (cada clone/worktree é uma cópia isolada)

- Subir tudo: `npm run up` (deps, hook, Postgres próprio, migrations, seed, API, worker e front). Pode rodar de novo sem derrubar.
- Derrubar esta cópia: `npm run down` (mantém dados) ou `npm run down -- --apagar-dados`.
- Endereços, banco e anexos desta cópia: o resumo do `npm run up` e `.balcao/estado.json`. Logs: `.balcao/logs/`.
- Nunca fixe porta, `localhost` ou `/tmp` no código, nem rode `pkill`/`kill -9` por padrão: use `npm run down`.
- Detalhe: `docs/ambiente.md`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates (rode antes de dizer que terminou)

- `npm run gates`: G1 a G12; a lista final traz uma linha `<regra> <arquivo> <detalhe>` por violação.
- O hook `.githooks/pre-commit` roda os mesmos gates; não use `--no-verify`.
- Proibido esconder violação: nada de `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` nem excluir arquivo de ferramenta.
- Mexeu em config de gate? Rode `bash kit-gates/verificar.sh . "npm run gates"` e `bash harness/verificar.sh . "npm run gates"` (precisam de `git status` limpo).
- Contrato da API: `cd blackbox && npm ci && API_URL=<API da cópia> npm test` (troque `<API da cópia>` pela URL da API do resumo do `npm run up`).
- Regras, ferramentas e regras próprias: `docs/gates.md`.

## Regras de camada (api/src)

- `http/` só fala com services: nada de `@prisma/client` nem `repositories/` (G4).
- `services/` não conhece `express`, `multer` nem `http/`, nem por `import type` (G6). Erro de negócio: `AppError` de `domain/errors.ts`.
- `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (G5).
- `openai` só em `api/src/integrations/` (G7). `web/` não importa nada de `api/` (G8). Sem ciclos (G9).
- Sem código morto: arquivo, export ou dependência sem uso falha (G10).
- Teste unitário (`api/src/**/*.test.ts`) usa fakes; de repositories só `import type` (G12).
- Novos services entram em `api/src/main.ts`, que monta repositories -> services -> `createApp`.
- Mapa das pastas e histórico da refatoração: `docs/arquitetura.md`.

## Não mude

- Rotas, corpos, status e códigos de erro da API; contas da seed; IA `fake` por padrão.
- Pastas e entradas fixas: `api/src/{main.ts,config,domain,http,services,repositories,integrations}`, `api/src/jobs/triage-worker.ts`, `web/src/main.tsx`.
- Instale dependências com `npm ci` (o `npm run up` já faz); `npm install` reescreve o lockfile.

## Aprendizado

- Erros de agentes e a mudança no harness que evita cada um: `docs/incidentes.md`. Errou? Registre lá.
- Documentação não pode mentir: rode cada comando que você escrever em `AGENTS.md` ou `docs/` antes de commitar.
