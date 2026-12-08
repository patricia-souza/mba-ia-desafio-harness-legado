// Lint do Balcão (gates G2, G5 e G11). Rode pelos gates: `npm run gates`.
// Mensagens com prefixo [Gx] são mapeadas para a regra x pelo scripts/gates.mjs;
// o resto é G2. Comentários eslint-disable não têm efeito (noInlineConfig).
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import globals from 'globals'

const G5_API = '[G5] process.env só pode ser lido em api/src/config/. Exponha o valor por lá e importe o módulo de config.'
const G5_WEB = '[G5] import.meta.env só pode ser lido em web/src/config/. Exponha o valor por lá e importe o módulo de config.'
const G11 =
  '[G11] Endereço fixo (localhost, porta, /tmp, URL de banco) fora de config/. Cada cópia do Balcão tem as suas portas, banco e pasta de anexos: leia o valor da config.'

// Strings que denunciam endereço fixo: host local, URL com porta, banco, /tmp.
const ENDERECO_FIXO = '/localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\/tmp\\b|postgres(ql)?:\\/\\/|:\\/\\/[^\\/\\s]*:[0-9]{2,5}/'

const processEnv = [
  { selector: "MemberExpression[object.name='process'][property.name='env']", message: G5_API },
  { selector: "MemberExpression[object.name='process'][property.value='env']", message: G5_API },
  // `process` sem ser seguido de propriedade: apelido (`const p = process`), desestruturação etc.
  {
    selector:
      "Identifier[name='process']:not(MemberExpression > Identifier.object):not(MemberExpression > Identifier.property):not(Property > Identifier.key)",
    message: G5_API,
  },
  { selector: "MemberExpression[object.name=/^(globalThis|global)$/][property.name='process']", message: G5_API },
  { selector: "MemberExpression[object.name=/^(globalThis|global)$/][property.value='process']", message: G5_API },
  { selector: "ImportDeclaration[source.value=/^(node:)?process$/]", message: G5_API },
  { selector: "CallExpression[callee.name='require'][arguments.0.value=/^(node:)?process$/]", message: G5_API },
  { selector: "ImportExpression[source.value=/^(node:)?process$/]", message: G5_API },
]

const importMetaEnv = [
  { selector: "MemberExpression[object.type='MetaProperty'][property.name='env']", message: G5_WEB },
  { selector: "MemberExpression[object.type='MetaProperty'][property.value='env']", message: G5_WEB },
  // `import.meta` sem acesso direto a propriedade: apelido ou desestruturação.
  { selector: 'MetaProperty[meta.name="import"]:not(MemberExpression > MetaProperty.object)', message: G5_WEB },
]

const enderecoFixo = [
  { selector: `Literal[value=${ENDERECO_FIXO}]`, message: G11 },
  { selector: `TemplateElement[value.raw=${ENDERECO_FIXO}]`, message: G11 },
]

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['api/**/*.{ts,mts}', 'web/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'all', ignoreRestSiblings: false }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'separate-type-imports' }],
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': true, 'ts-check': false },
      ],
    },
  },
  {
    files: ['api/**/*.{ts,mts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['web/*.ts'],
    languageOptions: { globals: globals.node },
  },
  // G5 e G11 na API: a exceção é a própria pasta de config (definição da regra).
  {
    files: ['api/src/**/*.{ts,mts}'],
    ignores: ['api/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...processEnv, ...enderecoFixo] },
  },
  // G5 e G11 no front: a exceção é web/src/config/.
  {
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...importMetaEnv, ...enderecoFixo] },
  },
)
