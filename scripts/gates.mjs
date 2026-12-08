#!/usr/bin/env node
// Gates do Balcão. Uso:
//   npm run gates            todas as regras (G1 a G12)
//   npm run gates:rapido     só tipo, lint e dependências (o que o hook de pre-commit roda)
//
// Roda todas as verificações até o fim, mesmo quando uma falha, e termina com a
// lista final: uma linha por violação, no formato "<ID> <arquivo> <detalhe>".
// Sai com código 1 se houver qualquer violação ou se alguma ferramenta não rodar.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RAPIDO = process.argv.includes('--rapido')
const bin = (pasta, nome) => path.join(RAIZ, pasta, 'node_modules', '.bin', nome)
const rel = (arquivo) => path.relative(RAIZ, path.resolve(RAIZ, arquivo)).split(path.sep).join('/')

function rodar(comando, args, cwd = RAIZ) {
  return new Promise((resolve) => {
    if (!existsSync(comando)) {
      resolve({ codigo: 127, saida: '', erro: `${rel(comando)} não existe: rode \`npm run up\` (ou npm ci) antes` })
      return
    }
    const filho = spawn(comando, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let saida = ''
    let erro = ''
    filho.stdout.on('data', (d) => (saida += d))
    filho.stderr.on('data', (d) => (erro += d))
    filho.on('error', (e) => resolve({ codigo: 127, saida, erro: String(e) }))
    filho.on('close', (codigo) => resolve({ codigo: codigo ?? 1, saida, erro }))
  })
}

const resumo = (texto) => texto.trim().split('\n').slice(-3).join(' | ').slice(0, 300)

// ---------- G1: tsc ----------
async function tipos(pasta) {
  const r = await rodar(bin(pasta, 'tsc'), ['-p', `${pasta}/tsconfig.json`, '--noEmit', '--pretty', 'false'])
  if (r.erro && r.codigo === 127) return { falha: r.erro, id: 'G1', alvo: pasta }
  const violacoes = []
  for (const linha of (r.saida + r.erro).split('\n')) {
    const m = linha.match(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/)
    if (m) violacoes.push({ id: 'G1', arquivo: rel(m[1]), detalhe: `linha ${m[2]} ${m[3]}: ${m[4]}` })
    else if (/error TS\d+/.test(linha)) violacoes.push({ id: 'G1', arquivo: `${pasta}/tsconfig.json`, detalhe: linha.trim() })
  }
  if (r.codigo !== 0 && violacoes.length === 0) return { falha: resumo(r.saida + r.erro), id: 'G1', alvo: pasta }
  return { violacoes }
}

// ---------- G2, G5, G11: eslint ----------
async function lint() {
  const r = await rodar(bin('.', 'eslint'), ['api', 'web', '--format', 'json', '--max-warnings', '0'])
  let resultado
  try {
    resultado = JSON.parse(r.saida)
  } catch {
    return { falha: resumo(r.saida + r.erro) || `eslint saiu com ${r.codigo}`, id: 'G2', alvo: 'api web' }
  }
  const violacoes = []
  for (const arquivo of resultado) {
    for (const m of arquivo.messages) {
      const tag = m.message.match(/^\[(G\d+)\]\s*/)
      violacoes.push({
        id: tag ? tag[1] : 'G2',
        arquivo: rel(arquivo.filePath),
        detalhe: `linha ${m.line ?? '?'} ${m.ruleId ?? 'eslint'}: ${m.message.replace(/^\[G\d+\]\s*/, '').split('\n')[0]}`,
      })
    }
  }
  return { violacoes }
}

// ---------- G3: testes unitários ----------
async function testes() {
  const pasta = mkdtempSync(path.join(tmpdir(), 'balcao-gates-'))
  const json = path.join(pasta, 'vitest.json')
  try {
    const r = await rodar(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${json}`], path.join(RAIZ, 'api'))
    if (r.codigo === 127) return { falha: r.erro, id: 'G3', alvo: 'api' }
    if (!existsSync(json)) return { falha: resumo(r.saida + r.erro), id: 'G3', alvo: 'api' }
    const dados = JSON.parse(readFileSync(json, 'utf8'))
    const violacoes = []
    for (const arq of dados.testResults ?? []) {
      if (arq.status === 'passed') continue
      const falhos = (arq.assertionResults ?? []).filter((t) => t.status === 'failed').map((t) => t.fullName || t.title)
      const detalhe = falhos.length ? `teste falhou: ${falhos.join('; ')}` : `arquivo de teste falhou: ${resumo(arq.message || '')}`
      violacoes.push({ id: 'G3', arquivo: rel(arq.name), detalhe: detalhe.slice(0, 300) })
    }
    if (r.codigo !== 0 && violacoes.length === 0) {
      violacoes.push({ id: 'G3', arquivo: 'api', detalhe: `vitest falhou: ${resumo(r.saida + r.erro)}` })
    }
    return { violacoes }
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

// ---------- G4, G6, G7, G8, G9, G12: dependency-cruiser ----------
async function dependencias() {
  const r = await rodar(bin('.', 'depcruise'), ['api/src', 'web/src', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  let resultado
  try {
    resultado = JSON.parse(r.saida)
  } catch {
    return { falha: resumo(r.saida + r.erro) || `depcruise saiu com ${r.codigo}`, id: 'G4', alvo: 'api/src web/src' }
  }
  const violacoes = []
  for (const v of resultado.summary.violations) {
    const id = v.rule.name.split('-')[0]
    if (v.cycle?.length) {
      // Um ciclo vira uma linha por arquivo dele, para qualquer um dos arquivos aparecer na lista.
      const arquivos = [v.from, ...v.cycle.map((c) => c.name ?? c)]
      const detalhe = `ciclo: ${arquivos.join(' -> ')}`
      for (const arquivo of new Set(arquivos)) violacoes.push({ id, arquivo, detalhe })
    } else {
      violacoes.push({ id, arquivo: v.from, detalhe: `importa ${v.to} (${v.rule.name})` })
    }
  }
  return { violacoes }
}

// ---------- G10: knip ----------
const TIPOS_KNIP = {
  files: 'arquivo sem uso',
  dependencies: 'dependência sem uso',
  devDependencies: 'dependência de desenvolvimento sem uso',
  optionalPeerDependencies: 'peer dependency sem uso',
  unlisted: 'dependência usada mas não declarada',
  unresolved: 'import não resolvido',
  binaries: 'binário usado mas não declarado',
  exports: 'export sem uso',
  types: 'export de tipo sem uso',
  nsExports: 'export sem uso (namespace)',
  nsTypes: 'export de tipo sem uso (namespace)',
  enumMembers: 'membro de enum sem uso',
  duplicates: 'export duplicado',
}

async function codigoMorto(pasta) {
  const r = await rodar(bin('.', 'knip'), ['--reporter', 'json', '--no-progress', '--no-config-hints'], path.join(RAIZ, pasta))
  let resultado
  try {
    resultado = JSON.parse(r.saida)
  } catch {
    return { falha: resumo(r.saida + r.erro) || `knip saiu com ${r.codigo}`, id: 'G10', alvo: pasta }
  }
  const violacoes = []
  for (const issue of resultado.issues ?? []) {
    for (const [tipo, rotulo] of Object.entries(TIPOS_KNIP)) {
      for (const item of issue[tipo] ?? []) {
        const nome = tipo === 'files' ? '' : ` ${item.name ?? (Array.isArray(item) ? item.map((i) => i.name).join(', ') : '')}`
        violacoes.push({ id: 'G10', arquivo: `${pasta}/${issue.file}`, detalhe: `${rotulo}${nome ? ':' + nome : ''}` })
      }
    }
  }
  if (r.codigo !== 0 && violacoes.length === 0) return { falha: resumo(r.saida + r.erro), id: 'G10', alvo: pasta }
  return { violacoes }
}

const verificacoes = [
  { nome: 'G1 tipos api (tsc)', rodar: () => tipos('api') },
  { nome: 'G1 tipos web (tsc)', rodar: () => tipos('web') },
  { nome: 'G2 G5 G11 lint (eslint)', rodar: lint },
  { nome: 'G4 G6 G7 G8 G9 G12 dependências (dependency-cruiser)', rodar: dependencias },
  { nome: 'G3 testes unitários da API (vitest)', rodar: testes, completo: true },
  { nome: 'G10 código morto api (knip)', rodar: () => codigoMorto('api'), completo: true },
  { nome: 'G10 código morto web (knip)', rodar: () => codigoMorto('web'), completo: true },
].filter((v) => !(RAPIDO && v.completo))

console.log(`Gates do Balcão${RAPIDO ? ' (modo rápido: tipo, lint e dependências)' : ''}: ${verificacoes.length} verificações\n`)

const todas = []
await Promise.all(
  verificacoes.map(async (v) => {
    const inicio = Date.now()
    let r
    try {
      r = await v.rodar()
    } catch (e) {
      r = { falha: String(e?.stack || e), id: v.nome.split(' ')[0], alvo: '-' }
    }
    const s = ((Date.now() - inicio) / 1000).toFixed(1)
    if (r.falha) {
      todas.push({ id: r.id, arquivo: r.alvo, detalhe: `a verificação não rodou: ${r.falha}` })
      console.log(`  ERRO  ${v.nome} (${s}s): não rodou`)
    } else {
      todas.push(...r.violacoes)
      console.log(`  ${r.violacoes.length ? 'FALHA' : 'ok   '} ${v.nome} (${s}s)${r.violacoes.length ? `: ${r.violacoes.length} violação(ões)` : ''}`)
    }
  }),
)

const numero = (id) => Number(id.replace(/\D/g, '')) || 99
const unicas = [...new Map(todas.map((v) => [`${v.id} ${v.arquivo} ${v.detalhe}`, v])).values()].sort(
  (a, b) => numero(a.id) - numero(b.id) || a.arquivo.localeCompare(b.arquivo) || a.detalhe.localeCompare(b.detalhe),
)

if (unicas.length === 0) {
  console.log('\nGates passaram: nenhuma violação.')
  process.exit(0)
}
console.log(`\nViolações encontradas (${unicas.length}), uma por linha: <regra> <arquivo> <detalhe>`)
console.log('Regras e como corrigir: docs/gates.md\n')
for (const v of unicas) console.log(`${v.id} ${v.arquivo} ${v.detalhe}`)
process.exit(1)
