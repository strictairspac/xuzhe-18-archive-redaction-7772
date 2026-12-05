import type { Opinion, ReviewBoard, Role, Ruling, SegmentDecision, SegmentStage, Snapshot } from '../core/types'

/** 两位独立复核员：两人各自看同一份遮盖预演，互不可见对方选择。 */
export const reviewers = ['reviewer-a', 'reviewer-b'] as const
export type ReviewerId = (typeof reviewers)[number]

export function isReviewer(role: Role): role is ReviewerId {
  return (reviewers as readonly string[]).includes(role)
}

export function isBoardRole(role: Role): boolean {
  return isReviewer(role) || role === 'adjudicator'
}

export function boardFor(boards: ReviewBoard[], runId: string): ReviewBoard {
  return boards.find(board => board.runId === runId) ?? { runId, opinions: [], rulings: [] }
}

export function opinionOf(board: ReviewBoard, reviewer: ReviewerId): Opinion | undefined {
  return board.opinions.find(opinion => opinion.reviewer === reviewer)
}

/** 两份意见收齐前，谁也看不到对方的选择。 */
export function bothCollected(board: ReviewBoard): boolean {
  return reviewers.every(reviewer => opinionOf(board, reviewer) !== undefined)
}

export function segmentIds(run: Snapshot): string[] {
  return run.result.findings.map(finding => finding.id)
}

export type SegmentReview = {
  segmentId: string
  stage: SegmentStage
  decision?: SegmentDecision
  own?: SegmentDecision
  other?: SegmentDecision
  ruling?: SegmentDecision
}

/** 汇总单个卷段的复核状态；未收齐两份意见时对非本人选择做盲化。 */
export function reviewSegment(board: ReviewBoard, run: Snapshot, segmentId: string, role: Role): SegmentReview {
  const own = isReviewer(role) ? opinionOf(board, role)?.decisions[segmentId] : undefined
  if (!bothCollected(board)) {
    return { segmentId, stage: 'pending', own }
  }
  const choices = reviewers.map(reviewer => opinionOf(board, reviewer)!.decisions[segmentId])
  const [first, second] = choices
  if (first === second) {
    return { segmentId, stage: 'agreed', decision: first, own, other: isReviewer(role) && reviewers[0] !== role ? first : second }
  }
  const ruling = board.rulings.find(item => item.segmentId === segmentId)
  if (ruling) {
    return {
      segmentId,
      stage: 'ruled',
      decision: ruling.decision,
      own,
      other: choices[reviewers.findIndex(reviewer => reviewer !== role)] ?? choices[1],
      ruling: ruling.decision,
    }
  }
  return {
    segmentId,
    stage: 'disputed',
    own,
    other: choices[reviewers.findIndex(reviewer => reviewer !== role)] ?? choices[1],
  }
}

export function reviewRows(board: ReviewBoard, run: Snapshot, role: Role): SegmentReview[] {
  return segmentIds(run).map(segmentId => reviewSegment(board, run, segmentId, role))
}

export function disputedIds(board: ReviewBoard, run: Snapshot): string[] {
  return segmentIds(run).filter(segmentId => reviewSegment(board, run, segmentId, 'adjudicator').stage === 'disputed')
}

/** 已定稿卷段（两人一致直接定稿，分歧段由第三人裁定后定稿）。 */
export function finalizedDecisions(board: ReviewBoard, run: Snapshot): Record<string, SegmentDecision> {
  const decisions: Record<string, SegmentDecision> = {}
  for (const row of reviewRows(board, run, 'adjudicator')) {
    if (row.decision) decisions[row.segmentId] = row.decision
  }
  return decisions
}

export function allFinalized(board: ReviewBoard, run: Snapshot): boolean {
  const ids = segmentIds(run)
  return ids.length > 0 && ids.every(segmentId => {
    const stage = reviewSegment(board, run, segmentId, 'adjudicator').stage
    return stage === 'agreed' || stage === 'ruled'
  })
}

export function upsertOpinion(board: ReviewBoard, opinion: Opinion): ReviewBoard {
  const rest = board.opinions.filter(item => item.reviewer !== opinion.reviewer)
  return { ...board, opinions: [...rest, opinion] }
}

export function upsertRuling(board: ReviewBoard, ruling: Ruling): ReviewBoard {
  const rest = board.rulings.filter(item => item.segmentId !== ruling.segmentId)
  return { ...board, rulings: [...rest, ruling] }
}
