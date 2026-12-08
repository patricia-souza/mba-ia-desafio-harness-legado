# Gates do Balcão

`npm run gates` roda todas as verificações em paralelo, **sem parar na primeira falha**, e termina com a
lista final: uma linha por violação, no formato `<regra> <arquivo> <detalhe>`. Sai com código 1 se
houver qualquer violação ou se alguma ferramenta não rodar. Orquestrador: `scripts/gates.mjs`.

```
G4 api/src/http/routes/stats.ts importa api/src/repositories/prisma.ts (G4-http-nao-acessa-banco)
G10 api/package.json dependência sem uso: left-pad
```

## Regras

| ID | Invariante | Ferramenta | Configuração |
|---|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` de cada pacote | `api/tsconfig.json`, `web/tsconfig.json` |
| G2 | Lint sem erro e sem warning em `api/` e `web/` (variável/import sem uso, `any` explícito, `import type`, `@ts-*` proibidos) | ESLint + typescript-eslint | `eslint.config.mjs` |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest | `api/vitest.config.mts` |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint (`no-restricted-syntax`) | `eslint.config.mjs` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G8 | `web/` não importa arquivos de `api/`, nem só tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G9 | Nenhum import circular em `api/src/` e `web/src/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G10 | Nenhum arquivo, export (inclusive de tipo) ou dependência sem uso em `api/` e `web/` | knip (config padrão, por pacote) | plugins do knip leem `package.json`, Vite e Vitest |
| G11 | **Regra própria.** Sem endereço fixo fora de `config/` em `api/src/` e `web/src/` | ESLint (`no-restricted-syntax`) | `eslint.config.mjs` |
| G12 | **Regra própria.** Teste unitário não depende de banco | dependency-cruiser | `.dependency-cruiser.cjs` |

### Como os casos difíceis são cobertos

- **Imports só de tipo (G6, G8, G12).** O dependency-cruiser roda com `tsPreCompilationDeps: true`, então
  vê o TypeScript antes da compilação: `import type`, `export type … from` e `import('express').Request`
  contam como dependência. Na G12, `import type` (e `import('…').T`) de repositories é permitido, porque
  some do JavaScript e não abre conexão.
- **Pacotes npm (G4, G6, G7).** `node_modules` não é *excluído* do cruiser, só não é *seguido*. Excluir
  apaga as arestas para pacotes e cega G6/G7 sem aviso (ver incidente 2).
- **Formas de ler env (G5).** Além de `process.env.X`: `process['env']`, `const { env } = process`,
  `const p = process`, `globalThis.process`, `import { env } from 'node:process'`, `require('process')`,
  `import.meta['env']` e `const { env } = import.meta`.
- **Supressões.** `noInlineConfig: true` faz `eslint-disable` não ter efeito, e `ban-ts-comment` proíbe
  `@ts-ignore`, `@ts-expect-error` e `@ts-nocheck`. Nenhum arquivo de `api/src/` ou `web/src/` é excluído
  de ferramenta alguma; as únicas exceções são as que definem a regra (`config/` na G5 e na G11).
- **Ciclos (G9).** Cada arquivo do ciclo ganha a sua linha (ver incidente 3).

## Regras próprias

### G11: sem endereço fixo fora de `config/`

**Motivação.** O Balcão foi escrito achando que era a única cópia no mundo: `localhost:4000` no front
(três vezes), `localhost:5173` no CORS da API, `/tmp/balcao/uploads` no serviço de anexos. Com duas
worktrees, cada endereço fixo vira conflito ou, pior, uma cópia falando com a API/pasta da outra sem erro
nenhum. Agora cada cópia recebe portas, origem e pasta pelo `npm run up`, lidas só em `config/`.
A regra barra strings (literais e template strings) com `localhost`, `127.0.0.1`, `0.0.0.0`, `/tmp`,
`postgres://` ou URL com porta em `api/src/` e `web/src/`, fora de `api/src/config/` e `web/src/config/`.

**Exemplos de violação:** `harness/violacoes/G11-a-url-fixa-no-front/` e `harness/violacoes/G11-b-pasta-tmp-no-servico/`.

### G12: teste unitário não depende de banco

**Motivação.** Os testes de `api/src/**/*.test.ts` rodam no hook de pre-commit e num clone sem banco
(G3). Os services recebem repositories por injeção e os testes usam fakes. Um teste que importa o
repository de verdade (ou `@prisma/client`) puxa `repositories/prisma.ts`, que exige `DATABASE_URL`:
o teste passa na máquina de quem tem o banco no ar e quebra no hook de todo mundo. A regra só deixa
`import type` desses módulos em arquivos `.test.ts` de `api/src/`.

**Exemplos de violação:** `harness/violacoes/G12-a-teste-unitario-com-banco/` e `harness/violacoes/G12-b-teste-unitario-com-prisma/`.

### Como aplicar os exemplos

Os exemplos usam o formato do `kit-gates/`. Com o `git status` limpo e as dependências instaladas:

```bash
bash harness/verificar.sh . "npm run gates" G11   # só os exemplos da G11
bash harness/verificar.sh . "npm run gates" G12   # só os exemplos da G12
bash harness/verificar.sh . "npm run gates"       # todo o kit extra (variações de G1 a G12)
```

O script planta cada violação, roda os gates, confere a linha com o ID e o arquivo e desfaz tudo.
Para ver a falha à mão, copie o arquivo `.modelo` para o caminho dele sem a extensão
(ex.: `harness/violacoes/G11-a-url-fixa-no-front/arquivos/web/src/api/status-api.ts.modelo` →
`web/src/api/status-api.ts`), rode `npm run gates` e apague o arquivo.

## Mexeu na configuração de um gate?

Uma opção errada desliga uma regra sem aviso e os gates continuam verdes. Depois de mexer em
`eslint.config.mjs`, `.dependency-cruiser.cjs`, `tsconfig.json`, configs do Vitest ou `scripts/gates.mjs`, rode os dois kits:

```bash
bash kit-gates/verificar.sh . "npm run gates"
bash harness/verificar.sh . "npm run gates"
```

Ao encontrar uma forma nova de violar uma regra, acrescente um caso em `harness/violacoes/`.
