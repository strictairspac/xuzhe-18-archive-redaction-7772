import config from '../../brief.json'

export const meta = config
export const routes = ['/', '/records', '/workbench', '/handoff'] as const
export const roles = [
  { value: 'operator', label: '录入员' },
  { value: 'reviewer-a', label: '复核员甲' },
  { value: 'reviewer-b', label: '复核员乙' },
  { value: 'adjudicator', label: '第三人（裁定）' },
  { value: 'reader', label: '访客' },
] as const

export function numberLabel(value: number) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value)
}

export function rowTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}
