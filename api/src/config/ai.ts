// Modo da IA: `fake` (padrão, sem chave) ou `openai`.
export const aiConfig = {
  mode: process.env.AI_MODE === 'openai' ? ('openai' as const) : ('fake' as const),
  openaiApiKey: process.env.OPENAI_API_KEY,
}
