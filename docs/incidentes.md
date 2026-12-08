# Registro de incidentes

Erros reais dos agentes que trabalharam neste harness (Claude Code) e a mudança no harness que impede
a repetição. Cada entrada cita o commit da mudança: `git show --stat <hash>`.

Formato: o que aconteceu → por que importa → mudança no harness → commit.

## 1. O agente matou o próprio shell com `pkill -f`

**O que aconteceu.** Para derrubar a API e o worker que tinha subido seguindo o README antigo, o agente
rodou `pkill -f "src/main.ts"`. O padrão casou também com a linha de comando do próprio shell que
executava o `pkill` (ela continha o texto `src/main.ts`), e o comando morreu com código 144 antes de
encerrar o worker, que ficou rodando. O `CLAUDE.md` antigo ainda mandava "`kill -9` no processo que está
na porta".

**Por que importa.** Com várias worktrees, matar por padrão ou por porta derruba a API, o worker ou o
front de outra cópia, de outro agente, sem nenhum aviso.

**Mudança no harness.** `npm run down` (`scripts/down.mjs` + `scripts/copia.mjs`): a subida registra o
PID de cada processo em `.balcao/processos.json` e cria cada um num grupo próprio; a derrubada encerra só
esses grupos, e só depois de conferir que o comando do PID ainda cita a raiz desta cópia. O `AGENTS.md`
proíbe `pkill`/`kill -9` por padrão e manda usar `npm run down`.

**Commit:** `e24222c`

## 2. Dependency-cruiser cego para pacotes npm (G6 e G7 sem efeito)

**O que aconteceu.** Na primeira configuração do `.dependency-cruiser.cjs`, o agente colocou
`node_modules` em `options.exclude` (junto com `doNotFollow`). O cruiser então removeu da saída todo
módulo de `node_modules`, e com ele as arestas para `express`, `multer` e `openai`. As regras G6 (service
importando `express`) e G7 (rota importando `openai`) passaram a não acusar nada: o
`import type { Request } from 'express'` em `attachment-service.ts` e o `import OpenAI from 'openai'` em
`routes/tickets.ts` sumiram da lista, sem erro nem aviso. Foi percebido ao comparar a saída com as
violações conhecidas do código.

**Por que importa.** Gate que fica verde por configuração errada é pior que gate nenhum: o próximo agente
confia nele.

**Mudança no harness.** `exclude` passou a cobrir só `dist/` (com comentário explicando por que
`node_modules` não pode ser excluído) e foi criado o kit extra `harness/` (`harness/verificar.sh` +
`harness/violacoes/`) com variações que o `kit-gates/` não cobre, entre elas `G06-c-tipo-express-inline`
e `G07-b-tipo-do-openai-no-repositorio`, que falham se essa cegueira voltar. `docs/gates.md` e o
`AGENTS.md` mandam rodar os dois kits a cada mudança em config de gate.

**Commit:** `9ae8a96`

## 3. G9 só citava um arquivo do ciclo

**O que aconteceu.** O `scripts/gates.mjs` que o agente escreveu transformava cada violação de ciclo do
dependency-cruiser em uma linha com o arquivo `from`. O cruiser reporta um ciclo uma única vez; num ciclo
de três arquivos (`tri-a → tri-b → tri-c → tri-a`), só `tri-a.ts` aparecia na lista final. Um verificador
que procurasse `tri-b.ts` com o ID G9 não acharia a linha.

**Por que importa.** A lista final é o contrato dos gates (ID + arquivo da violação); o agente que lê a
saída também precisa ver todos os arquivos envolvidos para quebrar o ciclo.

**Mudança no harness.** Cada arquivo do ciclo ganha a sua linha `G9 <arquivo> ciclo: …`, e o caso
`harness/violacoes/G09-c-ciclo-de-tres-arquivos/` cita os três arquivos.

**Commit:** `93a0d4c`
