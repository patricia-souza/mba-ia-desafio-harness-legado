import { httpConfig } from './config/http'
import { uploadsConfig } from './config/uploads'
import { createApp } from './http/app'
import { suggestReply } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { SuggestionService } from './services/suggestion-service'
import { TicketService } from './services/ticket-service'

// Ponto de montagem: repositories entram nos services, services entram na camada http.
const ticketService = new TicketService(ticketRepository, replyRepository)

const app = createApp(
  {
    authService: new AuthService(userRepository),
    ticketService,
    attachmentService: new AttachmentService(attachmentRepository, ticketService, uploadsConfig.dir),
    suggestionService: new SuggestionService(ticketService, userRepository, suggestReply),
    statsService: new StatsService(statsRepository),
    healthService: new HealthService(healthRepository),
  },
  { webOrigin: httpConfig.webOrigin },
)

app.listen(httpConfig.port, () => {
  console.log(`API rodando na porta ${httpConfig.port} (front autorizado: ${httpConfig.webOrigin})`)
})
