export const zone = 'Asia/Jakarta'
export const dayKey = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
export const getMonday = (day: string, next = false) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + (next ? 7 : 0))
  return d.toISOString().slice(0, 10)
}
export const periods = ['1 hari', '7 hari', '1 bulan', '3 bulan', '6 bulan', '1 tahun'] as const
export function rangeStart(day: string, period: number) {
  const d = new Date(`${day}T00:00:00Z`)
  if (!period) d.setUTCDate(d.getUTCDate() - 6)
  else {
    const n = d.getUTCDate()
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - ([0, 1, 3, 6, 12][period] ?? 1))
    d.setUTCDate(
      Math.min(n, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()),
    )
  }
  return d.toISOString().slice(0, 10)
}
export type Member = { name: string; nik: string }
export type Family = {
  id: string | number
  kk: string
  nik: string
  name: string
  address: string
  members: Member[]
  stock: number
  createdAt: string
}
export type Entry = {
  id: string | number
  kind: 'stock' | 'sale' | 'close'
  day: string
  stock: number
  createdAt: string
  buyer?: string | null
  amount?: number | null
  count?: number | null
  note?: string | null
}
export type Summary = {
  day: string
  stock: number
  families: number
  todayCount: number
  todayAmount: number
  closed: boolean
  recent: Entry[]
  sequence: number
}
export type Report = { sales: number; amount: number; entries: Entry[]; totalPages: number }
export const money = (n: number) => `Rp${new Intl.NumberFormat('id-ID').format(n)}`
export const dateTime = (s: string) =>
  `${new Intl.DateTimeFormat('id-ID', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s))} WIB`
export const dateLabel = (s: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: zone, dateStyle: 'long' }).format(
    new Date(`${s}T00:00:00+07:00`),
  )
