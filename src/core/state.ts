import { publicationCheck } from '../domain/publication'
import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import {
  allFinalized,
  boardFor,
  bothCollected,
  isBoardRole,
  isReviewer,
  segmentIds,
  upsertOpinion,
  upsertRuling,
} from '../domain/review'
import type { Item, Parameters, ReviewBoard, Role, SegmentDecision, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], boards: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function replaceBoard(next: ReviewBoard) {
    const boards = current.boards.some(board => board.runId === next.runId)
      ? current.boards.map(board => board.runId === next.runId ? next : board)
      : [...current.boards, next]
    return commit({ ...current, boards })
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    submitOpinion(runId: string, decisions: Record<string, SegmentDecision>) {
      if (!isReviewer(current.role)) return '请切换到复核员甲或复核员乙后提交意见。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      const ids = segmentIds(run)
      if (!ids.length) return '这份演算没有可复核的卷段。'
      if (ids.some(id => !['public', 'withheld'].includes(decisions[id]))) return '请对每个卷段都作出可否公开的判断。'
      const board = boardFor(current.boards, runId)
      // 两份意见收齐后锁定：收齐后的重复提交不再登记。
      if (bothCollected(board)) return '两份复核意见均已收齐，选择已锁定，不能再修改。'
      const opinion = { reviewer: current.role, at: new Date().toISOString(), decisions: { ...decisions } }
      // 同一复核员重试同一份意见按幂等处理，不重复登记。
      return replaceBoard(upsertOpinion(board, opinion))
    },
    adjudicate(runId: string, segmentId: string, decision: SegmentDecision) {
      if (current.role !== 'adjudicator') return '分歧卷段只能由没审过该段的第三人裁定。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (!segmentIds(run).includes(segmentId)) return '该卷段不在这份演算中。'
      const board = boardFor(current.boards, runId)
      if (!bothCollected(board)) return '两份复核意见尚未收齐，暂不能裁定。'
      const dispute = board.opinions.every(opinion => opinion.decisions[segmentId] !== undefined)
        && board.opinions[0].decisions[segmentId] !== board.opinions[1].decisions[segmentId]
      if (!dispute) return '该卷段不处于分歧状态，无需裁定。'
      // 同一卷段重复裁定按幂等处理，以最后一次裁定为准，不重复登记。
      return replaceBoard(upsertRuling(board, { segmentId, decision, at: new Date().toISOString() }))
    },
    sign(runId: string, note: string) {
      if (!isBoardRole(current.role)) return '请切换到复核员或第三人后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(run => run.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      const blocked = publicationCheck(run)
      if (blocked) return blocked
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const board = boardFor(current.boards, runId)
      if (!bothCollected(board)) return '两份复核意见尚未收齐，不能签发。'
      if (!allFinalized(board, run)) return '仍有卷段未定稿（分歧段需第三人裁定），整卷定稿后才可签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
