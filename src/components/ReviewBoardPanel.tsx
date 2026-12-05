import { useEffect, useMemo, useState } from 'react'
import { Button, StatusPill } from '../library'
import { useWorkspace, workspace } from '../store'
import { rowTime } from '../core/workspace'
import type { SegmentDecision, Snapshot } from '../core/types'
import {
  boardFor,
  bothCollected,
  isReviewer,
  opinionOf,
  reviewRows,
  reviewers,
} from '../domain/review'

const reviewerLabels: Record<string, string> = { 'reviewer-a': '复核员甲', 'reviewer-b': '复核员乙' }
const decisionLabels: Record<SegmentDecision, string> = { public: '可公开', withheld: '不予公开' }

const stageMeta = {
  pending: { tone: 'neutral' as const, label: '待复核' },
  agreed: { tone: 'good' as const, label: '两人一致 · 已定稿' },
  disputed: { tone: 'warn' as const, label: '意见分歧 · 待裁定' },
  ruled: { tone: 'good' as const, label: '第三人已裁定 · 已定稿' },
}

export default function ReviewBoardPanel({ run }: { run: Snapshot }) {
  const { boards, role } = useWorkspace()
  const board = useMemo(() => boardFor(boards, run.id), [boards, run.id])
  const collected = bothCollected(board)
  const rows = useMemo(() => reviewRows(board, run, role), [board, run, role])
  const counts = {
    pending: rows.filter(row => row.stage === 'pending').length,
    agreed: rows.filter(row => row.stage === 'agreed').length,
    disputed: rows.filter(row => row.stage === 'disputed').length,
    ruled: rows.filter(row => row.stage === 'ruled').length,
  }
  // 草稿按复核员隔离：切换身份或演算时清空，杜绝看到上一位的本地选择。
  const [draft, setDraft] = useState<Record<string, SegmentDecision>>({})
  const [error, setError] = useState('')
  useEffect(() => { setDraft({}) }, [run.id, role])

  // 当前复核员已提交的意见：重开页面后从存储恢复，作为草稿初值继续显示。
  const saved = isReviewer(role) ? opinionOf(board, role) : undefined
  const ownDraft = useMemo(() => {
    const base: Record<string, SegmentDecision> = {}
    for (const finding of run.result.findings) {
      const value = saved?.decisions[finding.id] ?? draft[finding.id]
      if (value) base[finding.id] = value
    }
    return base
  }, [saved, draft, run])

  function choose(segmentId: string, decision: SegmentDecision) {
    setError('')
    setDraft(current => ({ ...current, [segmentId]: decision }))
  }

  function submit() {
    const message = workspace.submitOpinion(run.id, ownDraft)
    if (!message) setDraft({})
    setError(message)
  }

  return <section className="panel review-board">
    <div className="actions">
      <h2>遮盖预演复核</h2>
      <StatusPill tone={collected ? 'good' : 'neutral'}>{collected ? '两份意见已收齐' : `已收 ${board.opinions.length}/2 份意见`}</StatusPill>
    </div>
    <p className="review-rule">两位复核员看同一份遮盖预演，逐段判断能否公开；两份意见收齐前互不可见对方选择，一致即定稿，分歧由第三人裁定。</p>
    <div className="review-counts">
      <span>待复核 <strong>{counts.pending}</strong></span>
      <span>一致定稿 <strong>{counts.agreed}</strong></span>
      <span>待裁定 <strong>{counts.disputed}</strong></span>
      <span>裁定定稿 <strong>{counts.ruled}</strong></span>
    </div>
    <ul className="review-segments">
      {run.result.findings.map(finding => {
        const row = rows.find(item => item.segmentId === finding.id)!
        const meta = stageMeta[row.stage]
        return <li key={finding.id} className="review-segment">
          <div className="review-segment-head">
            <h3>{finding.title}</h3>
            <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
          </div>
          <p className="masked-preview" lang="zh-CN">{finding.detail}</p>
          <small className="muted">遮盖坐标：{finding.value}</small>
          <div className="review-choice-row">
            {isReviewer(role) && !collected && (
              <fieldset className="review-choices">
                <legend>{saved ? `我（${reviewerLabels[role]}）已提交，可在收齐前修订` : `我的判断（${reviewerLabels[role]}）`}</legend>
                <label className={ownDraft[finding.id] === 'public' ? 'choice picked good' : 'choice'}>
                  <input type="radio" name={`${run.id}-${finding.id}-choice`} checked={ownDraft[finding.id] === 'public'}
                    onChange={() => choose(finding.id, 'public')} />可公开
                </label>
                <label className={ownDraft[finding.id] === 'withheld' ? 'choice picked warn' : 'choice'}>
                  <input type="radio" name={`${run.id}-${finding.id}-choice`} checked={ownDraft[finding.id] === 'withheld'}
                    onChange={() => choose(finding.id, 'withheld')} />不予公开
                </label>
              </fieldset>
            )}
            {isReviewer(role) && collected && (
              <dl className="review-compare">
                <div><dt>{reviewerLabels[role]}</dt><dd>{row.own ? decisionLabels[row.own] : '未判断'}</dd></div>
                <div><dt>{reviewerLabels[reviewers.find(item => item !== role)!]}</dt><dd>{row.other ? decisionLabels[row.other] : '未判断'}</dd></div>
                {row.stage === 'ruled' && <div className="review-ruling"><dt>第三人裁定</dt><dd>{decisionLabels[row.ruling!]}</dd></div>}
              </dl>
            )}
            {role === 'adjudicator' && (row.stage === 'disputed' ? (
              <div className="review-actions-inline">
                <span className="muted">该段两位复核员判断不一致，请裁定：</span>
                <Button className="small-button" primary onClick={() => setError(workspace.adjudicate(run.id, finding.id, 'public'))}>裁定可公开</Button>
                <Button className="small-button" onClick={() => setError(workspace.adjudicate(run.id, finding.id, 'withheld'))}>裁定不予公开</Button>
              </div>
            ) : (
              <p className="review-note">
                {row.stage === 'agreed' && `两位复核员一致：${decisionLabels[row.decision!]}，无需裁定。`}
                {row.stage === 'ruled' && `已裁定：${decisionLabels[row.decision!]}（${rowTime(board.rulings.find(item => item.segmentId === finding.id)!.at)}）。`}
                {row.stage === 'pending' && '两份复核意见尚未收齐。'}
              </p>
            ))}
            {!isReviewer(role) && role !== 'adjudicator' && (
              <p className="review-note">
                {collected
                  ? (row.stage === 'agreed' || row.stage === 'ruled')
                    ? `定稿结论：${decisionLabels[row.decision!]}`
                    : '该段存在分歧，等待第三人裁定。'
                  : '复核意见收齐前对其他身份保密。'}
              </p>
            )}
          </div>
        </li>
      })}
    </ul>
    {isReviewer(role) && !collected && <div className="actions action-row">
      <Button primary onClick={submit} disabled={run.result.findings.some(finding => !ownDraft[finding.id])}>
        {saved ? '重新提交我的意见' : '提交我的复核意见'}
      </Button>
      <small className="muted">同一复核员重复提交按最新一份登记，不会重复记录；收齐两份后意见锁定。</small>
    </div>}
    {isReviewer(role) && collected && <p className="review-note">两份意见均已收齐并锁定，可查看对照结果；分歧卷段已转交第三人裁定。</p>}
    {role === 'adjudicator' && !collected && <p className="review-note">请等待两位复核员各自提交意见，收齐后才会出现分歧卷段。</p>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </section>
}
