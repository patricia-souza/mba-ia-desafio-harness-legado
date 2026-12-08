import express from 'express'
import cors from 'cors'
import { healthRoutes } from './routes/health'
import { authRoutes } from './routes/auth'
import { ticketRoutes } from './routes/tickets'
import { attachmentRoutes } from './routes/attachments'
import { statsRoutes } from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'
import type { AttachmentService } from '../services/attachment-service'
import type { AuthService } from '../services/auth-service'
import type { HealthService } from '../services/health-service'
import type { StatsService } from '../services/stats-service'
import type { SuggestionService } from '../services/suggestion-service'
import type { TicketService } from '../services/ticket-service'

// A camada http só conhece services. Quem monta os services (com os repositories)
// é o ponto de entrada, api/src/main.ts.
export type AppServices = {
  authService: AuthService
  ticketService: TicketService
  attachmentService: AttachmentService
  suggestionService: SuggestionService
  statsService: StatsService
  healthService: HealthService
}

export function createApp(services: AppServices, options: { webOrigin: string }) {
  const app = express()

  app.use(cors({ origin: options.webOrigin }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(services.healthService))
  app.use('/api/auth', authRoutes(services.authService))
  app.use('/api/tickets', ticketRoutes(services))
  app.use('/api/attachments', attachmentRoutes(services.attachmentService))
  app.use('/api/stats', statsRoutes(services.statsService))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
