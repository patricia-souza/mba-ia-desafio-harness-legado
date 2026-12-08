#!/usr/bin/env node
// Derruba tudo que o `npm run up` DESTA cópia iniciou: API, worker, front e o
// container do Postgres dela. Não toca em outras cópias (worktrees).
// Uso: npm run down              (mantém os dados do banco para a próxima subida)
//      npm run down -- --apagar-dados   (apaga também o volume do banco e os anexos)
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { ID_COPIA, PASTA_ANEXOS, PROJETO_COMPOSE, RAIZ, pararProcessos } from './copia.mjs'

const apagar = process.argv.includes('--apagar-dados')

console.log(`Derrubando a cópia ${ID_COPIA} (${RAIZ})`)
const n = await pararProcessos()
if (!n) console.log('  nenhum processo desta cópia registrado')

const args = ['compose', '-p', PROJETO_COMPOSE, '-f', path.join(RAIZ, 'docker-compose.yml'), 'down']
if (apagar) args.push('--volumes')
const r = spawnSync('docker', args, { stdio: 'inherit' })
if (r.status !== 0) {
  console.error(`ERRO: docker ${args.join(' ')} saiu com código ${r.status}`)
  process.exit(1)
}
if (apagar) rmSync(PASTA_ANEXOS, { recursive: true, force: true })
console.log(`Cópia ${ID_COPIA} derrubada${apagar ? ', com banco e anexos apagados' : ' (dados do banco mantidos)'}.`)
