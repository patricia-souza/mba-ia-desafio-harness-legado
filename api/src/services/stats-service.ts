import type { CountRow, StatsRepository } from '../repositories/stats-repository'

function tally(rows: CountRow[], initial: Record<string, number>) {
  const result = { ...initial }
  rows.forEach((row) => {
    result[row.key || 'untriaged'] = row.count
  })
  return result
}

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async summary() {
    const { byStatus, byCategory, byPriority } = await this.stats.countTickets()
    return {
      byStatus: tally(byStatus, { open: 0, in_progress: 0, resolved: 0 }),
      byCategory: tally(byCategory, { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }),
      byPriority: tally(byPriority, { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }),
    }
  }
}
