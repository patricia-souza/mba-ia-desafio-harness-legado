# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo
plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato).
- `scripts/`, `.githooks/`, `harness/`, `docs/`: o harness (subida, gates, hook, kit e documentação).

## Como rodar

**Pré-requisitos:** Linux ou macOS (no Windows, WSL), Node.js 22 ou superior (LTS), Docker com
`docker compose` v2 e Git. Nada mais: o resto é instalado pelos comandos abaixo.

```bash
npm run up      # sobe tudo desta cópia: deps, hook do Git, Postgres, migrations, seed, API, worker e front
npm run down    # derruba tudo que o up desta cópia iniciou (mantém os dados do banco)
npm run gates   # roda as regras G1 a G12 e lista as violações
```

`npm run up` funciona a partir de um clone limpo, num único terminal, e pode ser repetido sem derrubar
antes (reaproveita portas e banco, reinicia API/worker/front, a seed não duplica). No fim, ele informa:

```
Balcão no ar (cópia copia_a_65cda4, 11s)
  API:     http://localhost:4001  (health: http://localhost:4001/api/health)
  Front:   http://localhost:5174
  Banco:   postgresql://balcao:balcao@localhost:5433/balcao_copia_a_65cda4  (container do projeto balcao-copia-a-65cda4)
  Anexos:  /caminho/da/copia-a/.balcao/uploads
  Worker:  PID 242422, IA em modo fake
  Logs:    .balcao/logs/ (api.log, worker.log, web.log)
  ...
```

Cada clone ou worktree é uma cópia independente: dá para subir várias ao mesmo tempo
(`git worktree add ../copia-b && cd ../copia-b && npm run up`). `npm run down -- --apagar-dados` derruba e
apaga também o banco e os anexos da cópia.

A IA roda em modo `fake` (palavras-chave, sem chave). Para usar a OpenAI, ponha `AI_MODE=openai` e
`OPENAI_API_KEY` em `api/.env` e rode `npm run up` de novo (esses valores são preservados).

Caixa-preta contra uma cópia no ar: `cd blackbox && npm ci && API_URL=<API da cópia> npm test`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` roda tudo em paralelo (cerca de 3 s), não para na primeira falha e termina com uma linha
por violação: `<regra> <arquivo> <detalhe>` (para dependência sem uso, o nome dela). Sai com código
diferente de zero se qualquer regra falhar. O hook `.githooks/pre-commit`, ativado pelo `npm run up`,
roda os mesmos gates (tipo e lint inclusos) antes de cada commit.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint sem erro nem warning em `api/` e `web/` (sem uso, `any`, `@ts-*`) | ESLint + typescript-eslint |
| G3 | Testes unitários da API passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `repositories/` | dependency-cruiser |
| G5 | `process.env` só em `api/src/config/`, `import.meta.env` só em `web/src/config/` | ESLint (`no-restricted-syntax`) |
| G6 | `services/` não importa `express`, `multer` nem `http/` (nem só tipo) | dependency-cruiser |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa `api/` (nem só tipo) | dependency-cruiser |
| G9 | Nenhum import circular | dependency-cruiser |
| G10 | Nenhum arquivo, export ou dependência sem uso | knip |
| G11 | *Própria:* sem endereço fixo (`localhost`, porta, `/tmp`, URL de banco) fora de `config/` | ESLint (`no-restricted-syntax`) |
| G12 | *Própria:* teste unitário não depende de banco (só `import type` de repositories/Prisma) | dependency-cruiser |

**Regras próprias e seus exemplos de violação.** A motivação de cada uma está em
[docs/gates.md](docs/gates.md#regras-próprias). Os exemplos ficam em `harness/violacoes/` (formato do
`kit-gates/`) e são aplicados, testados e desfeitos com o `git status` limpo:

```bash
bash harness/verificar.sh . "npm run gates" G11
bash harness/verificar.sh . "npm run gates" G12
```

O mesmo kit extra traz variações de G1 a G10 que o `kit-gates/` não cobre
(`bash harness/verificar.sh . "npm run gates"`). O kit oficial roda com
`bash kit-gates/verificar.sh . "npm run gates"`.

## Decisões

**Isolamento das cópias.** Cada cópia ganha um id a partir do caminho (`<pasta>_<hash>`). Com ele, o
`npm run up` sobe um Postgres próprio (projeto `docker compose -p balcao-<id>`, volume próprio, porta
livre), cria o banco `balcao_<id>`, escolhe portas livres para API e front (guardadas em
`.balcao/estado.json` para a próxima subida), põe os anexos em `<cópia>/.balcao/uploads` e grava
`api/.env`/`web/.env.local` com a origem do CORS e a URL da API da própria cópia. Os processos sobem em
grupos próprios e o `npm run down` encerra só os grupos registrados e conferidos daquela cópia. A seed
virou idempotente (upsert das contas, chamados de exemplo só se faltarem). Os scripts são Node puro, sem
`setsid` nem ferramentas de Linux, para rodar também no macOS. Detalhes: [docs/ambiente.md](docs/ambiente.md).

**Violações que já existiam.** Foram corrigidas, não escondidas: não há supressão nem arquivo excluído
de ferramenta. A camada `http/` virou fábricas de rotas que recebem services, montados em
`api/src/main.ts`; consultas que estavam nas rotas (stats, health, `/me`, sugestão) ganharam service e
repository; os services lançam `AppError` do domínio e recebem o arquivo de upload sem tipo do Express;
toda leitura de env foi para `config/`; a sugestão de resposta passou a usar o cliente de IA de
`integrations/`; o front ganhou os próprios tipos do contrato; o ciclo entre services foi quebrado;
`any`, código morto, `lodash` e `axios` saíram. A suíte caixa-preta passa contra cada cópia.
Antes/depois em [docs/arquitetura.md](docs/arquitetura.md).

**Documentação para agentes.** O `CLAUDE.md` antigo mentia (citava `npm run migrate`, `api/src/controllers/`,
`api/tests/`, mandava usar `any` e `kill -9`) e saiu de cena: agora só aponta para o `AGENTS.md`, um índice
com menos de 60 linhas (subir, derrubar, gates, contas, regras de camada e onde está o detalhe) cujos
comandos e caminhos existem. O detalhe fica em `docs/` (progressive disclosure), e as regras que importam
são verificadas pelos gates e pelo hook, não só escritas.

## Registro de incidentes

[docs/incidentes.md](docs/incidentes.md): erros reais dos agentes e a mudança no harness que evita cada um.
