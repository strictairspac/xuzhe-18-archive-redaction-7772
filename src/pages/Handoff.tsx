import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../core/exports'
import { isBoardRole, boardFor, bothCollected, allFinalized } from '../domain/review'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import ResultPanel from '../components/ResultPanel'
import ReviewBoardPanel from '../components/ReviewBoardPanel'
import SectionHead from '../components/SectionHead'

export default function Handoff() {
  const { runs, role, handoffs, boards } = useWorkspace()
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const run = runs.find(row => row.id === selected) ?? runs[0]
  if (!run) {
    return <main>
      <SectionHead title={meta.modules[3]} hint="双盲复核卷段，整卷定稿后签发并导出交接凭证。" />
      <section className="empty">暂无结果。<Link className="app-link" to="/workbench">前往{meta.modules[2]}</Link></section>
    </main>
  }
  const signed = handoffs.find(handoff => handoff.runId === run.id)
  const board = boardFor(boards, run.id)
  const collected = bothCollected(board)
  const finalized = allFinalized(board, run)
  const canSign = isBoardRole(role)
  return <main>
    <SectionHead title={meta.modules[3]} hint="两位复核员看同一份遮盖预演独立判断；两份意见收齐前互不可见，一致定稿、分歧由第三人裁定，整卷定稿才可签发。" />
    <div className="work-grid">
      <div className="result-stack">
        <section className="panel"><h2>演算历史</h2><div className="run-list">{runs.map(row => {
          const rowBoard = boardFor(boards, row.id)
          const rowState = allFinalized(rowBoard, row) ? '整卷已定稿' : bothCollected(rowBoard) ? '意见已收齐' : `${rowBoard.opinions.length}/2 份意见`
          return <button key={row.id}
            className="run-choice" aria-pressed={run.id === row.id} onClick={() => { setSelected(row.id); setNote(''); setError('') }}>
            <strong>{row.scenario}</strong><small>{rowTime(row.at)} · {row.inputs.length} 条输入 · {rowState}</small>
          </button>
        })}</div></section>
        <ReviewBoardPanel run={run} />
        <section className="panel">
          <div className="actions"><h2>交接凭证</h2><StatusPill tone={signed ? 'good' : 'neutral'}>{signed ? '已签发' : '待签发'}</StatusPill></div>
          {signed ? <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}</small></p> :
            <label className="field"><span>交接说明</span>
              <textarea rows={3} disabled={!canSign} value={note} onChange={event => setNote(event.target.value)} /></label>}
          <StatusPill tone={finalized ? 'good' : collected ? 'warn' : 'neutral'}>
            {finalized ? '整卷已定稿，满足签发条件' : collected ? '尚有分歧卷段等待第三人裁定' : '等待两份复核意见收齐'}
          </StatusPill>
          <div className="actions action-row">
            {!signed && <Button primary disabled={!canSign} onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>}
            <Button onClick={() => exportHandoff(run, signed, boards)} disabled={!signed || role === 'reader'}>导出凭证</Button>
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
          {!signed && !canSign && <p>请切换到复核员或第三人身份签发。</p>}
          {!signed && canSign && <p className="muted">凭证仅收录定稿中判定可公开的卷段；不予公开或裁定封存的卷段不会出现在导出文件里。</p>}
        </section>
      </div>
      <ResultPanel result={run.result} />
    </div>
  </main>
}
