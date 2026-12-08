# Ambiente: uma cópia, várias cópias

## O que o `npm run up` faz

1. Confere Node.js 22+, Docker e `docker compose`.
2. Instala o hook do Git: `git config core.hooksPath .githooks` (vale para o clone e as worktrees dele).
3. Roda `npm ci` na raiz, em `api/` e em `web/`, só quando `package.json`/`package-lock.json` mudaram
   desde a última instalação. `npm ci` respeita o lockfile como está; `npm install` reescreveria metadados dele.
4. Encerra API, worker e front da subida anterior **desta** cópia, se houver (por isso pode rodar de novo
   sem derrubar antes).
5. Escolhe as portas: reaproveita as da última subida desta cópia se estiverem livres; senão, a primeira
   livre a partir de 4000 (API), 5173 (front) e 5432 (Postgres), pulando a 3000.
6. Grava `api/.env` e `web/.env.local` desta cópia (mantém `AI_MODE`, `OPENAI_API_KEY`, `JWT_SECRET` e
   `TRIAGE_INTERVAL_MS` que já estiverem lá; a IA fica `fake` por padrão).
7. Sobe o Postgres da cópia (`docker compose -p balcao-<id> up -d --wait`), roda `prisma generate`,
   `prisma migrate deploy` e a seed idempotente.
8. Sobe API (`tsx watch`), worker (`tsx watch`) e front (Vite), cada um num grupo de processos próprio,
   espera o `/api/health`, o front e o worker responderem e imprime o resumo.

## Isolamento entre cópias

| Recurso | Como cada cópia tem o seu |
|---|---|
| Identidade | `<nome-da-pasta>_<hash do caminho>`, ex.: `copia_a_65cda4` (`scripts/copia.mjs`) |
| Postgres | um container por cópia: projeto compose `balcao-<id>`, volume próprio, porta livre em `127.0.0.1` |
| Banco | `balcao_<id>` (e `balcao_<id>_test` para os testes de integração) |
| Portas | API, front e banco escolhidas livres e guardadas em `.balcao/estado.json` |
| Anexos | `<raiz da cópia>/.balcao/uploads` (`UPLOAD_DIR`) |
| CORS | `WEB_ORIGIN` = front da própria cópia |
| Front → API | `VITE_API_URL` = API da própria cópia |
| Worker | processo da cópia, lendo só o banco dela |
| Processos | PIDs em `.balcao/processos.json`; logs em `.balcao/logs/` |

## O que o `npm run down` faz

Encerra os grupos de processo registrados em `.balcao/processos.json`, depois de conferir que cada PID
ainda é desta cópia (o comando dele cita a raiz da cópia), e roda `docker compose -p balcao-<id> down`.
Os dados do banco ficam no volume para a próxima subida. `npm run down -- --apagar-dados` apaga também o
volume e a pasta de anexos.

Nunca use `pkill -f`, `killall` ou `kill -9` por porta/padrão: o padrão casa com processos de outras
cópias (e com o próprio shell que roda o comando). Ver `docs/incidentes.md`.

## Problemas comuns

- **`npm run up` falhou no meio:** leia a mensagem e o log citado (`.balcao/logs/*.log`), corrija e rode
  `npm run up` de novo; ele retoma de onde precisar.
- **Docker parado:** `docker version` precisa responder.
- **Testes de integração:** `npm run up` já grava a `DATABASE_URL_TEST` em `api/.env`. Pegue no resumo do
  `npm run up` o projeto (linha `Banco:`, ex.: `balcao-copia-a-65cda4`) e o banco (ex.: `balcao_copia_a_65cda4`),
  crie o banco de teste uma vez e rode os testes (comandos testados):

  ```bash
  docker compose -p <projeto> exec -T db psql -U balcao -d <banco> -c "CREATE DATABASE <banco>_test"
  cd api && DATABASE_URL=$(grep DATABASE_URL_TEST .env | cut -d= -f2-) npx prisma migrate deploy && npm run test:integration
  ```

  O `-d <banco>` é obrigatório: o container da cópia não tem um banco chamado `balcao`.
