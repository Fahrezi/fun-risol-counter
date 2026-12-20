import { jakartaDate } from './format'

export type IncomeBucketType = 'day' | 'month'

export interface IncomeRange {
  from: string
  to: string
  bucket: IncomeBucketType
}

export function jakartaToday(): string {
  return jakartaDate(new Date().toISOString())
}

export function addDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function lastNDayKeys(count: number): string[] {
  const today = jakartaToday()
  const keys: string[] = []
  for (let i = count - 1; i >= 0; i--) keys.push(addDays(today, -i))
  return keys
}

export function lastNMonthKeys(count: number): string[] {
  const today = jakartaToday()
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const keys: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const offset = month - 1 - i
    const y = year + Math.floor(offset / 12)
    const m = ((offset % 12) + 12) % 12
    keys.push(`${y}-${String(m + 1).padStart(2, '0')}`)
  }
  return keys
}

export function dayKeysBetween(from: string, to: string): string[] {
  if (!from) return []
  if (!to || to < from) return [from]
  const keys: string[] = []
  const cursor = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  while (cursor <= end && keys.length < 400) {
    keys.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return keys
}

export function monthBounds(monthKey: string): { from: string; to: string } {
  const year = Number(monthKey.slice(0, 4))
  const month = Number(monthKey.slice(5, 7))
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { from: `${monthKey}-01`, to: `${monthKey}-${String(lastDay).padStart(2, '0')}` }
}

export function rangeFromKeys(keys: string[], bucket: IncomeBucketType): IncomeRange {
  return { from: keys[0] ?? '', to: keys[keys.length - 1] ?? '', bucket }
}

export function weeklyRange(): IncomeRange {
  return rangeFromKeys(lastNDayKeys(7), 'day')
}

export function monthlyRange(): IncomeRange {
  const keys = lastNMonthKeys(12)
  const first = keys[0]
  const last = keys[keys.length - 1]
  if (!first || !last) return { from: '', to: '', bucket: 'month' }
  return { from: monthBounds(first).from, to: monthBounds(last).to, bucket: 'month' }
}
