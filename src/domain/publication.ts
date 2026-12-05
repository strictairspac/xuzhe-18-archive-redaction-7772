import type { Handoff, ReviewBoard, Snapshot } from '../core/types'
import { finalizedDecisions } from './review'

export function publicationCheck(run: Snapshot) {
  const { scope, contacts, references } = run.parameters
  if (scope !== '公开候选' || contacts !== '遮盖' || references !== '遮盖') {
    return '内部校读方案只能在浏览器内复核。签发前请选择公开候选，并启用联络方式和登记码两项遮盖。'
  }
  if (!run.result.findings.length) return '请先生成包含公开候选卷段的遮盖预览。'
  return ''
}

export function publicationExport(run: Snapshot, handoff: Handoff, board: ReviewBoard) {
  const decisions = finalizedDecisions(board, run)
  return {
    at: run.at,
    handoffAt: handoff.at,
    // 凭证只收整卷定稿后判定可公开的卷段，遮盖后的预览与命中坐标随附。
    preview: run.result.findings
      .filter(finding => decisions[finding.id] === 'public')
      .map((finding, index) => ({
        order: index + 1,
        text: finding.detail,
        intervals: finding.value,
      })),
  }
}
