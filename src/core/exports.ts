import { publicationCheck, publicationExport } from '../domain/publication'
import { boardFor } from '../domain/review'
import type { Handoff, ReviewBoard, Snapshot } from './types'
import { meta } from './workspace'

export function exportHandoff(run: Snapshot, handoff: Handoff | undefined, boards: ReviewBoard[]) {
  if (!handoff || publicationCheck(run)) return
  const text = JSON.stringify(
    { workspace: meta.title, ...publicationExport(run, handoff, boardFor(boards, run.id)) },
    null,
    2,
  )
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
