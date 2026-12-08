// Configuração do servidor HTTP. Cada cópia do Balcão (worktree) recebe a sua
// porta e a origem do seu front pelo `npm run up`; os padrões valem para uma cópia só.
export const httpConfig = {
  port: Number(process.env.PORT || 4000),
  webOrigin: process.env.WEB_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
}
