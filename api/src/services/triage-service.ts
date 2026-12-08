import type { Ticket } from '../domain/ticket'
import type { Classification } from '../integrations/ai-client'
import type { TicketRepository } from '../repositories/ticket-repository'

type Classify = (ticket: Pick<Ticket, 'title' | 'description'>) => Promise<Classification>

const BATCH_SIZE = 10

export class TriageService {
  constructor(
    private tickets: Pick<TicketRepository, 'findPendingTriage' | 'update'>,
    private classify: Classify,
  ) {}

  async runOnce() {
    const tickets = await this.tickets.findPendingTriage(BATCH_SIZE)
    for (const ticket of tickets) {
      try {
        const result = await this.classify(ticket)
        await this.tickets.update(ticket.id, { category: result.category, priority: result.priority, triageStatus: 'done' })
        console.log(`chamado ${ticket.id} triado: ${result.category}/${result.priority}`)
      } catch (err) {
        console.log(`falha na triagem do chamado ${ticket.id}: ${err instanceof Error ? err.message : String(err)}`)
        await this.tickets.update(ticket.id, { triageStatus: 'failed' })
      }
    }
  }
}
