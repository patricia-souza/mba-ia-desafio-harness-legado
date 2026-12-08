// Identidade e estado de UMA cópia do Balcão (um clone ou uma worktree).
// Tudo que a cópia sobe é nomeado a partir do caminho absoluto dela, e o estado
// fica em <raiz>/.balcao/ (ignorado pelo Git), então duas cópias nunca dividem
// porta, banco, pasta de anexos nem processo.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PASTA_ESTADO = path.join(RAIZ, '.balcao')
export const PASTA_LOGS = path.join(PASTA_ESTADO, 'logs')
export const PASTA_ANEXOS = path.join(PASTA_ESTADO, 'uploads')
const ARQ_ESTADO = path.join(PASTA_ESTADO, 'estado.json')
const ARQ_PROCESSOS = path.join(PASTA_ESTADO, 'processos.json')

// Ex.: /home/x/copia-a -> copia_a_1f3c9a (nome legível + hash do caminho).
const nome = path.basename(RAIZ).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'balcao'
const hash = createHash('sha1').update(RAIZ).digest('hex').slice(0, 6)
export const ID_COPIA = `${nome}_${hash}`
export const PROJETO_COMPOSE = `balcao-${ID_COPIA}`.replace(/_/g, '-')
export const NOME_BANCO = `balcao_${ID_COPIA}`

export const PADROES = { api: 4000, web: 5173, db: 5432 }

function lerJson(arquivo, padrao) {
  try {
    return JSON.parse(readFileSync(arquivo, 'utf8'))
  } catch {
    return padrao
  }
}

function gravarJson(arquivo, dados) {
  mkdirSync(path.dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, JSON.stringify(dados, null, 2) + '\n')
}

export const lerEstado = () => lerJson(ARQ_ESTADO, {})
export const gravarEstado = (estado) => gravarJson(ARQ_ESTADO, estado)
export const lerProcessos = () => lerJson(ARQ_PROCESSOS, [])
export const gravarProcessos = (lista) => gravarJson(ARQ_PROCESSOS, lista)

// ---------- portas ----------
function conecta(porta, host) {
  return new Promise((resolve) => {
    const s = net.connect({ port: porta, host })
    const fim = (ok) => {
      s.destroy()
      resolve(ok)
    }
    s.setTimeout(300, () => fim(false))
    s.once('connect', () => fim(true))
    s.once('error', () => fim(false))
  })
}

function escuta(porta, host) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', (e) => resolve(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL'))
    srv.listen({ port: porta, host, exclusive: true }, () => srv.close(() => resolve(true)))
  })
}

// Livre = ninguém responde nela e dá para escutar nela (IPv4 e IPv6).
export async function portaLivre(porta) {
  if ((await conecta(porta, '127.0.0.1')) || (await conecta(porta, '::1'))) return false
  return (await escuta(porta, '0.0.0.0')) && (await escuta(porta, '::'))
}

// Usa a porta preferida (a da última subida desta cópia) se estiver livre;
// senão, a primeira livre a partir do padrão, pulando as já escolhidas.
export async function escolherPorta(preferida, padrao, evitar) {
  if (preferida && !evitar.includes(preferida) && (await portaLivre(preferida))) return preferida
  for (let p = padrao; p < padrao + 200; p++) {
    if (p === 3000 || evitar.includes(p)) continue // 3000 é de outro sistema da empresa
    if (await portaLivre(p)) return p
  }
  throw new Error(`nenhuma porta livre entre ${padrao} e ${padrao + 199}`)
}

// ---------- processos ----------
export function vivo(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

// Confere que o PID ainda é um processo desta cópia (o comando cita a raiz dela),
// para nunca matar um processo de outra cópia ou um PID reaproveitado.
export function ehDestaCopia(pid) {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  return r.status === 0 && r.stdout.includes(RAIZ + path.sep)
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms))

// Encerra os processos (e os filhos, pelo grupo de processo) que a subida desta cópia iniciou.
export async function pararProcessos({ silencioso = false } = {}) {
  const lista = lerProcessos()
  const log = (m) => silencioso || console.log(m)
  for (const p of lista) {
    if (!vivo(p.pid)) continue
    if (!ehDestaCopia(p.pid)) {
      log(`  ${p.nome}: PID ${p.pid} não é mais desta cópia, ignorado`)
      continue
    }
    try {
      process.kill(-p.pid, 'SIGTERM')
    } catch {
      try {
        process.kill(p.pid, 'SIGTERM')
      } catch {
        // já tinha saído
      }
    }
  }
  for (let i = 0; i < 50 && lista.some((p) => vivo(p.pid)); i++) await espera(100)
  for (const p of lista) {
    if (vivo(p.pid) && ehDestaCopia(p.pid)) {
      try {
        process.kill(-p.pid, 'SIGKILL')
      } catch {
        // já tinha saído
      }
    }
  }
  for (const p of lista) log(`  ${p.nome} (PID ${p.pid}) encerrado`)
  gravarProcessos([])
  return lista.length
}

export function existe(arquivo) {
  return existsSync(arquivo)
}
