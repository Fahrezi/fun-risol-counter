const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const MONEY_UNITS: { divisor: number; suffix: string }[] = [
  { divisor: 1_000_000_000, suffix: 'T' },
  { divisor: 1_000_000, suffix: 'M' },
  { divisor: 1_000, suffix: 'K' },
]

export function compactMoney(value: number): string {
  const abs = Math.abs(value)
  const unit = MONEY_UNITS.find((u) => abs >= u.divisor)
  if (!unit) return String(Math.round(value))
  const rounded = Math.round((value / unit.divisor) * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  return `${text}${unit.suffix}`
}

export function jakartaDate(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

export function formatDayLabel(key: string): string {
  const [, month, day] = key.split('-')
  if (!month || !day) return key
  return `${Number(day)} ${MONTH_LABELS[Number(month) - 1] ?? month}`
}

export function formatMonthLabel(key: string): string {
  const [year, month] = key.split('-')
  if (!year || !month) return key
  return `${MONTH_LABELS[Number(month) - 1] ?? month} ${year}`
}
