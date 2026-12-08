// Regras de dependência do Balcão (gates G4, G6, G7, G8, G9 e G12).
// Rode pelos gates: `npm run gates`. O nome de cada regra começa com o ID do gate;
// o scripts/gates.mjs usa esse prefixo para montar a lista final.
//
// tsPreCompilationDeps: true faz o cruiser enxergar o código TypeScript antes da
// compilação, então `import type`, `export type ... from` e `import('x').Tipo`
// contam como dependência (o tsc apagaria esses imports do JavaScript gerado).

// Um pacote npm, resolvido (node_modules/...) ou não resolvido (nome cru).
const pacote = (nome) => `(^|/node_modules/)(@types/)?${nome}(/|$)`
const PRISMA = '(^|/node_modules/)(@prisma/client|\\.prisma/client)(/|$)'

module.exports = {
  forbidden: [
    {
      name: 'G4-http-nao-acessa-banco',
      comment: 'A camada http fala com services. Prisma e repositories ficam atrás deles.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: [PRISMA, '^api/src/repositories/'] },
    },
    {
      name: 'G6-services-nao-conhecem-http',
      comment: 'Services não importam express, multer nem nada de api/src/http/, inclusive só tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: [pacote('express'), pacote('multer'), '^api/src/http/'] },
    },
    {
      name: 'G7-openai-so-em-integrations',
      comment: 'O SDK da OpenAI fica isolado em api/src/integrations/.',
      severity: 'error',
      from: { path: '^(api|web)/', pathNot: '^api/src/integrations/' },
      to: { path: pacote('openai') },
    },
    {
      name: 'G8-web-nao-importa-api',
      comment: 'O front não importa arquivos da API, nem só tipo. Tipos do front ficam em web/src/.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9-sem-ciclo',
      comment: 'Nenhum import circular em api/src/ nem em web/src/.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'G12-teste-unitario-sem-banco',
      comment:
        'Teste unitário (api/src/**/*.test.ts) roda sem banco: de @prisma/client e de api/src/repositories/ só `import type`.',
      severity: 'error',
      from: { path: '^api/src/.+\\.test\\.ts$' },
      to: { path: [PRISMA, '^api/src/repositories/'], dependencyTypesNot: ['type-only', 'type-import'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // node_modules não é excluído (as arestas para pacotes precisam aparecer), só não é seguido.
    exclude: { path: '(^|/)dist/' },
    tsPreCompilationDeps: true,
    detectJSDocImports: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.mts', '.d.ts', '.js', '.mjs', '.cjs', '.json'],
    },
    combinedDependencies: false,
    progress: { type: 'none' },
  },
}
