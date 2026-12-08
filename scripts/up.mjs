#!/usr/bin/env node
// Sobe o Balcão inteiro DESTA cópia: dependências, hook do Git, Postgres próprio,
// migrations, seed, API, worker e front. Pode rodar de novo sem derrubar antes:
// reaproveita portas e banco e reinicia API, worker e front.
// Uso: npm run up
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  ID_COPIA,
  NOME_BANCO,
  PADROES,
  PASTA_ANEXOS,
  PASTA_LOGS,
  PROJETO_COMPOSE,
  RAIZ,
  escolherPorta,
  existe,
  gravarEstado,
  gravarProcessos,
  lerEstado,
  pararProcessos,
  vivo,
} from './copia.mjs'

const inicio = Date.now()
const passo = (m) => console.log(`\n==> ${m}`)

function falhar(mensagem) {
  console.error(`\nERRO: ${mensagem}`)
  process.exit(1)
}

function executar(comando, args, { cwd = RAIZ, env = process.env, silencioso = false } = {}) {
  const r = spawnSync(comando, args, { cwd, env, stdio: silencioso ? 'pipe' : 'inherit', encoding: 'utf8' })
  if (r.error) falhar(`não consegui rodar ${comando}: ${r.error.message}`)
  if (r.status !== 0) {
    if (silencioso) process.stderr.write((r.stdout || '') + (r.stderr || ''))
    falhar(`\`${comando} ${args.join(' ')}\` saiu com código ${r.status} (em ${path.relative(RAIZ, cwd) || '.'})`)
  }
  return r.stdout || ''
}

// ---------- 1. pré-requisitos ----------
passo(`Cópia ${ID_COPIA} em ${RAIZ}`)
const [major] = process.versions.node.split('.').map(Number)
if (major < 22) falhar(`Node.js 22 ou superior é necessário (encontrado ${process.versions.node}).`)
for (const [cmd, args, dica] of [
  ['docker', ['version', '--format', '{{.Server.Version}}'], 'Instale o Docker e deixe o daemon rodando.'],
  ['docker', ['compose', 'version'], 'Instale o plugin docker compose (v2).'],
]) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' })
  if (r.status !== 0) falhar(`\`${cmd} ${args.join(' ')}\` falhou. ${dica}\n${r.stderr || ''}`)
}

// ---------- 2. hook do Git ----------
passo('Hook do Git (pre-commit roda os gates)')
if (spawnSync('git', ['rev-parse', '--git-dir'], { cwd: RAIZ }).status === 0) {
  chmodSync(path.join(RAIZ, '.githooks', 'pre-commit'), 0o755)
  executar('git', ['config', 'core.hooksPath', '.githooks'])
  console.log('core.hooksPath = .githooks')
} else {
  console.log('Não é um repositório Git: hook não instalado.')
}

// ---------- 3. dependências (npm ci só quando o lockfile mudou) ----------
passo('Dependências (raiz, api, web)')
for (const pasta of ['.', 'api', 'web']) {
  const dir = path.join(RAIZ, pasta)
  const assinatura = createHash('sha1')
    .update(readFileSync(path.join(dir, 'package.json')))
    .update(readFileSync(path.join(dir, 'package-lock.json')))
    .digest('hex')
  const marca = path.join(dir, 'node_modules', '.balcao-instalado')
  if (existe(marca) && readFileSync(marca, 'utf8') === assinatura) {
    console.log(`${pasta}: em dia`)
    continue
  }
  console.log(`${pasta}: npm ci`)
  // npm ci respeita o package-lock.json como está (npm install reescreveria metadados dele).
  executar('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
  writeFileSync(marca, assinatura)
}

// ---------- 4. portas e banco desta cópia ----------
passo('Portas, banco e pasta de anexos desta cópia')
const anterior = lerEstado()
// Reinício: encerra API, worker e front da subida anterior desta cópia (só os dela).
const parados = await pararProcessos({ silencioso: true })
if (parados) console.log(`Processos da subida anterior desta cópia encerrados: ${parados}`)

const compose = (args, opcoes = {}) =>
  executar('docker', ['compose', '-p', PROJETO_COMPOSE, '-f', path.join(RAIZ, 'docker-compose.yml'), ...args], opcoes)

// Se o Postgres desta cópia já está no ar, mantém a porta dele.
let portaDb = null
const publicada = spawnSync(
  'docker',
  ['compose', '-p', PROJETO_COMPOSE, '-f', path.join(RAIZ, 'docker-compose.yml'), 'port', 'db', '5432'],
  { encoding: 'utf8' },
)
if (publicada.status === 0 && /:(\d+)\s*$/.test(publicada.stdout.trim())) portaDb = Number(publicada.stdout.trim().match(/:(\d+)\s*$/)[1])
if (!portaDb) portaDb = await escolherPorta(anterior.portaDb, PADROES.db, [])
const portaApi = await escolherPorta(anterior.portaApi, PADROES.api, [portaDb])
const portaWeb = await escolherPorta(anterior.portaWeb, PADROES.web, [portaDb, portaApi])

const urlBanco = (banco) => `postgresql://balcao:balcao@localhost:${portaDb}/${banco}`
const estado = {
  id: ID_COPIA,
  raiz: RAIZ,
  projetoCompose: PROJETO_COMPOSE,
  portaApi,
  portaWeb,
  portaDb,
  banco: NOME_BANCO,
  databaseUrl: urlBanco(NOME_BANCO),
  pastaAnexos: PASTA_ANEXOS,
  api: `http://localhost:${portaApi}`,
  web: `http://localhost:${portaWeb}`,
}
gravarEstado(estado)
mkdirSync(PASTA_ANEXOS, { recursive: true })
mkdirSync(PASTA_LOGS, { recursive: true })
console.log(`API ${portaApi}, front ${portaWeb}, Postgres ${portaDb}, banco ${NOME_BANCO}`)

// ---------- 5. arquivos .env desta cópia ----------
// api/.env é gerado aqui; valores de IA (AI_MODE, OPENAI_API_KEY) e JWT_SECRET
// que já estiverem nele são mantidos. A IA fica em modo fake por padrão.
function lerEnv(arquivo) {
  const vars = {}
  if (!existe(arquivo)) return vars
  for (const linha of readFileSync(arquivo, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) vars[m[1]] = m[2]
  }
  return vars
}
const envApiArquivo = path.join(RAIZ, 'api', '.env')
const atual = lerEnv(envApiArquivo)
const envApi = {
  DATABASE_URL: estado.databaseUrl,
  DATABASE_URL_TEST: urlBanco(`${NOME_BANCO}_test`),
  JWT_SECRET: atual.JWT_SECRET || 'dev-secret',
  AI_MODE: atual.AI_MODE || 'fake',
  OPENAI_API_KEY: atual.OPENAI_API_KEY || '',
  UPLOAD_DIR: PASTA_ANEXOS,
  PORT: String(portaApi),
  WEB_ORIGIN: estado.web,
  TRIAGE_INTERVAL_MS: atual.TRIAGE_INTERVAL_MS || '2000',
}
const cabecalho = '# Gerado pelo `npm run up` para esta cópia. Portas, banco e anexos são reescritos a cada subida.\n'
writeFileSync(envApiArquivo, cabecalho + Object.entries(envApi).map(([k, v]) => `${k}=${v}`).join('\n') + '\n')
writeFileSync(path.join(RAIZ, 'web', '.env.local'), `${cabecalho}VITE_API_URL=${estado.api}\n`)
console.log('api/.env e web/.env.local gravados')

// ---------- 6. Postgres, migrations e seed ----------
passo(`Postgres desta cópia (projeto docker compose ${PROJETO_COMPOSE})`)
compose(['up', '-d', '--wait'], {
  env: { ...process.env, BALCAO_DB_PORT: String(portaDb), BALCAO_DB_NAME: NOME_BANCO },
})

const envFilho = { ...process.env, ...envApi, NODE_ENV: 'development' }
const binApi = (nome) => path.join(RAIZ, 'api', 'node_modules', '.bin', nome)
passo('Prisma: generate, migrations e seed (idempotente)')
executar(binApi('prisma'), ['generate'], { cwd: path.join(RAIZ, 'api'), env: envFilho, silencioso: true })
executar(binApi('prisma'), ['migrate', 'deploy'], { cwd: path.join(RAIZ, 'api'), env: envFilho, silencioso: true })
console.log('migrations aplicadas')
executar(binApi('tsx'), ['prisma/seed.ts'], { cwd: path.join(RAIZ, 'api'), env: envFilho })

// ---------- 7. API, worker e front ----------
passo('API, worker e front')
function iniciar(nome, comando, args, cwd, env) {
  const log = path.join(PASTA_LOGS, `${nome}.log`)
  const fd = openSync(log, 'w')
  // detached: o processo vira líder de um grupo próprio, e o `npm run down` encerra o grupo todo.
  const filho = spawn(comando, args, { cwd, env, detached: true, stdio: ['ignore', fd, fd] })
  filho.unref()
  return { nome, pid: filho.pid, comando: [comando, ...args].join(' '), log: path.relative(RAIZ, log) }
}
const processos = [
  iniciar('api', binApi('tsx'), ['watch', 'src/main.ts'], path.join(RAIZ, 'api'), envFilho),
  iniciar('worker', binApi('tsx'), ['watch', 'src/jobs/triage-worker.ts'], path.join(RAIZ, 'api'), envFilho),
  iniciar(
    'web',
    path.join(RAIZ, 'web', 'node_modules', '.bin', 'vite'),
    ['--port', String(portaWeb), '--strictPort'],
    path.join(RAIZ, 'web'),
    { ...process.env, VITE_API_URL: estado.api },
  ),
]
gravarProcessos(processos)

const espera = (ms) => new Promise((r) => setTimeout(r, ms))
async function aguardar(nome, url, ok) {
  for (let i = 0; i < 120; i++) {
    const p = processos.find((x) => x.nome === nome)
    if (!vivo(p.pid)) break
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (await ok(res)) return
    } catch {
      // ainda subindo
    }
    await espera(500)
  }
  const p = processos.find((x) => x.nome === nome)
  falhar(`${nome} não respondeu em ${url}. Veja ${p.log} (e rode \`npm run down\` antes de tentar de novo).`)
}
await aguardar('api', `${estado.api}/api/health`, async (res) => res.status === 200)
await aguardar('web', estado.web, async (res) => res.status === 200)
for (let i = 0; i < 60; i++) {
  if (readFileSync(path.join(PASTA_LOGS, 'worker.log'), 'utf8').includes('worker de triagem rodando')) break
  if (!vivo(processos[1].pid) || i === 59) falhar('o worker não subiu. Veja .balcao/logs/worker.log')
  await espera(500)
}

// ---------- 8. resumo ----------
const s = ((Date.now() - inicio) / 1000).toFixed(0)
console.log(`
Balcão no ar (cópia ${ID_COPIA}, ${s}s)
  API:     ${estado.api}  (health: ${estado.api}/api/health)
  Front:   ${estado.web}
  Banco:   ${estado.databaseUrl}  (container do projeto ${PROJETO_COMPOSE})
  Anexos:  ${PASTA_ANEXOS}
  Worker:  PID ${processos[1].pid}, IA em modo ${envApi.AI_MODE}
  Logs:    .balcao/logs/ (api.log, worker.log, web.log)
  Contas:  admin@balcao.dev / Admin@123, agente@balcao.dev / Agente@123, cliente@balcao.dev / Cliente@123
  Derrubar esta cópia: npm run down`)
