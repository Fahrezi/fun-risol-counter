export type PackageStatKey = 'sweet' | 'savory' | 'filling'

export interface PackageStats {
  sweet: number
  savory: number
  filling: number
}

export const DEFAULT_STATS: PackageStats = { sweet: 50, savory: 50, filling: 50 }

export const MAX_PACKAGE_ITEMS = 4

export const ICON_STATS: Record<string, PackageStats> = {
  'risol-mayo': { sweet: 20, savory: 70, filling: 60 },
  'risol-sayur': { sweet: 10, savory: 75, filling: 55 },
  'pisang-coklat': { sweet: 85, savory: 10, filling: 45 },
  'ketan-serundeng': { sweet: 35, savory: 65, filling: 75 },
  'bolu-ketan': { sweet: 65, savory: 15, filling: 60 },
  'dadar-gulung': { sweet: 75, savory: 10, filling: 40 },
  'kue-lumpur': { sweet: 70, savory: 20, filling: 50 },
  'lontong-sayur': { sweet: 10, savory: 80, filling: 85 },
  kardus: { sweet: 0, savory: 0, filling: 0 },
}

export const STAT_META = [
  { key: 'sweet', label: 'Manis', barClass: 'bg-accent' },
  { key: 'savory', label: 'Gurih', barClass: 'bg-lime' },
  { key: 'filling', label: 'Mengenyangkan', barClass: 'bg-cyan' },
] as const

export function statsForIcon(icon: string): PackageStats {
  const stats = Object.hasOwn(ICON_STATS, icon) ? ICON_STATS[icon] : undefined
  return { ...(stats ?? DEFAULT_STATS) }
}

export function aggregateStats(icons: string[]): PackageStats {
  if (!icons.length) return { sweet: 0, savory: 0, filling: 0 }
  const totals = icons.reduce(
    (sum, icon) => {
      const stats = statsForIcon(icon)
      sum.sweet += stats.sweet
      sum.savory += stats.savory
      sum.filling += stats.filling
      return sum
    },
    { sweet: 0, savory: 0, filling: 0 },
  )
  return {
    sweet: Math.round(totals.sweet / icons.length),
    savory: Math.round(totals.savory / icons.length),
    filling: Math.round(totals.filling / icons.length),
  }
}

export function levelFor(value: number): number {
  if (value <= 0) return 0
  return Math.min(5, Math.max(1, Math.ceil(value / 20)))
}
