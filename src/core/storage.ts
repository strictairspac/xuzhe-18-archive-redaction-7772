import { meta } from './workspace'
import type { SegmentDecision, State } from './types'

const key = meta.slug + ':workspace:v1'
const roles = ['operator', 'reviewer-a', 'reviewer-b', 'adjudicator', 'reader']
const decisions: SegmentDecision[] = ['public', 'withheld']

function normalizeOpinion(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const opinion = value as Record<string, unknown>
  if (!['reviewer-a', 'reviewer-b'].includes(String(opinion.reviewer))) return false
  if (typeof opinion.at !== 'string' || !opinion.at) return false
  if (!opinion.decisions || typeof opinion.decisions !== 'object') return false
  return Object.values(opinion.decisions as Record<string, unknown>).every(decision => decisions.includes(decision as SegmentDecision))
}

function normalizeBoard(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const board = value as Record<string, unknown>
  if (typeof board.runId !== 'string' || !board.runId) return false
  if (!Array.isArray(board.opinions) || !board.opinions.every(normalizeOpinion)) return false
  if (!Array.isArray(board.rulings)) return false
  return board.rulings.every(ruling => {
    if (!ruling || typeof ruling !== 'object') return false
    const item = ruling as Record<string, unknown>
    return typeof item.segmentId === 'string' && typeof item.at === 'string'
      && decisions.includes(item.decision as SegmentDecision)
  })
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    // 旧版身份“复核员”迁入第一位复核员，旧工作区没有复核板则补空。
    const role = data.role === 'reviewer' ? 'reviewer-a' : data.role
    if (!roles.includes(role)) return
    const boards = Array.isArray(data.boards) ? data.boards : []
    if (!boards.every(normalizeBoard)) return
    return { ...data, role, boards }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
