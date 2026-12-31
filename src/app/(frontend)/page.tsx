'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  dateLabel,
  dateTime,
  dayKey,
  money,
  periods,
  type Entry,
  type Family,
  type Member,
  type Report,
  type Summary,
} from '@/lib/pos-shared'

const paths = {
  flame:
    'M12 22a7 7 0 0 0 7-7c0-3-1-5-3-7 0 3-1 4-2 4 0-5-3-8-5-10 1 5-4 8-4 13a7 7 0 0 0 7 7Zm0 0a3 3 0 0 1-3-3c0-2 2-3 3-5 0 2 3 3 3 5a3 3 0 0 1-3 3Z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-4-12a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4',
  cart: 'M2 3h2l3 13h12l3-9H5m4 14h.01m8 0h.01',
  chart: 'M3 3v18h18M8 16v-3m5 3V8m5 8V5',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  lock: 'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm2 0V7a4 4 0 0 1 8 0v4m-4 4v2',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-3-10 2 2 4-4',
  calendar: 'M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1Zm3-2v4m10-4v4M3 10h18',
  logout: 'M10 17l5-5-5-5m5 5H3m9-9h8v18h-8',
  plus: 'M12 5v14M5 12h14',
  search: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  check: 'm5 12 4 4L19 6',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
}
type Glyph = keyof typeof paths
function Icon({ name, size = 20 }: { name: Glyph; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="shrink-0"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

const solid =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#145340] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0d4333] disabled:cursor-not-allowed disabled:bg-[#426b5e] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#145340]'
const soft =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d5e0d9] bg-white px-4 py-2 text-sm font-bold text-[#234a3c] hover:bg-[#edf4ee] disabled:cursor-not-allowed disabled:text-[#677970]'
const input =
  'min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3.5 py-2.5 text-sm text-[#192d25] placeholder:text-[#566b60] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#257055]'
const panel = 'rounded-[20px] border border-[#dfe8df] bg-white p-5 sm:p-6'
const sub = 'text-sm leading-relaxed text-[#4e6458]'
const nav = [
  ['Ringkasan', 'grid'],
  ['Data Pelanggan', 'users'],
  ['Stok Barang', 'box'],
  ['Catat Penjualan', 'cart'],
  ['Laporan Penjualan', 'chart'],
] as const
const descriptions = [
  'Pantau aktivitas toko dan penjualan LPG Anda dalam satu tempat.',
  'Kelola data keluarga dan dokumen pelanggan yang terdaftar.',
  'Perbarui jumlah tabung LPG 3 kg yang tersedia di toko.',
  'Verifikasi NIK dan kuota mingguan sebelum mencatat penjualan.',
  'Tinjau riwayat transaksi dan simpan rekap saat shift berakhir.',
]

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
async function api<T>(view = '', body?: Record<string, unknown>): Promise<T> {
  let res
  try {
    res = await fetch(`/api/pos${view ? `?${view}` : ''}`, {
      cache: 'no-store',
      ...(body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    })
  } catch {
    throw new Error('Koneksi terputus. Silakan coba lagi.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw new ApiError(data?.error ?? 'Layanan belum tersedia. Silakan coba lagi.', res.status)
  return data
}
function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`grid size-11 place-items-center rounded-[14px] ${dark ? 'bg-[#d8f0ae] text-[#164739]' : 'bg-[#145340] text-[#e2f6bf]'}`}
      >
        <Icon name="flame" size={24} />
      </div>
      <div>
        <div
          className={`text-lg font-extrabold tracking-tight ${dark ? 'text-white' : 'text-[#18362b]'}`}
        >
          Geritan LPG
        </div>
        <div
          className={`text-xs font-bold tracking-[0.14em] ${dark ? 'text-[#c5ddce]' : 'text-[#4e695b]'}`}
        >
          POINT OF SALE
        </div>
      </div>
    </div>
  )
}

function Cylinders() {
  return (
    <svg
      viewBox="0 0 490 278"
      className="mx-auto mt-1 w-full max-w-[480px]"
      role="img"
      aria-label="Ilustrasi tabung gas LPG 3 kilogram"
    >
      <defs>
        <pattern id="art-grid" width="31" height="31" patternUnits="userSpaceOnUse">
          <path d="M31 0H0v31" fill="none" stroke="#9bc4a3" strokeOpacity=".17" />
        </pattern>
        <linearGradient id="tank" x2="1" y2=".22" gradientUnits="objectBoundingBox">
          <stop stopColor="#a8cf6d" />
          <stop offset=".47" stopColor="#e4f6ac" />
          <stop offset="1" stopColor="#8eb557" />
        </linearGradient>
        <linearGradient id="back-tank">
          <stop stopColor="#2d6d54" />
          <stop offset="1" stopColor="#4a9671" />
        </linearGradient>
      </defs>
      <rect x="2" y="8" width="486" height="255" rx="25" fill="url(#art-grid)" />
      <circle cx="244" cy="139" r="109" fill="#2e654f" />
      <circle cx="244" cy="139" r="123" fill="none" stroke="#65967b" strokeDasharray="3 7" />
      <path d="M42 236h406" stroke="#78a48b" strokeOpacity=".8" />
      <ellipse cx="242" cy="239" rx="151" ry="15" fill="#0c392b" opacity=".56" />
      <g transform="translate(91 34) rotate(-12 75 130)">
        <path
          d="M48 75V54q0-9 9-9h33q9 0 9 9v21H87V57H60v18"
          fill="#77ac82"
          stroke="#123e2f"
          strokeWidth="2"
        />
        <path d="M44 187h58l-3 23H47z" fill="#28654b" stroke="#123e2f" strokeWidth="2" />
        <rect
          x="24"
          y="70"
          width="98"
          height="125"
          rx="30"
          fill="url(#back-tank)"
          stroke="#123e2f"
          strokeWidth="2"
        />
        <path d="M25 123h96m-96 36h96" stroke="#89be95" strokeOpacity=".55" />
      </g>
      <g transform="translate(274 31) rotate(12 59 130)">
        <path
          d="M41 75V56q0-8 8-8h27q8 0 8 8v19H73V59H52v16"
          fill="#77ac82"
          stroke="#123e2f"
          strokeWidth="2"
        />
        <path d="M36 183h54l-3 21H39z" fill="#28654b" stroke="#123e2f" strokeWidth="2" />
        <rect
          x="19"
          y="71"
          width="88"
          height="119"
          rx="28"
          fill="url(#back-tank)"
          stroke="#123e2f"
          strokeWidth="2"
        />
        <path d="M20 122h86m-86 35h86" stroke="#89be95" strokeOpacity=".55" />
      </g>
      <path
        d="M211 83V57a12 12 0 0 1 12-12h45a12 12 0 0 1 12 12v26h-15V61h-39v22Z"
        fill="#b9dd82"
        stroke="#153f2b"
        strokeWidth="2.5"
      />
      <path d="M234 70h23v13h-23zm7-5h9v7h-9z" fill="#649248" stroke="#153f2b" strokeWidth="2" />
      <path d="M204 212h82l-5 26h-72z" fill="#82ab51" stroke="#153f2b" strokeWidth="2.5" />
      <rect
        x="178"
        y="79"
        width="134"
        height="143"
        rx="42"
        fill="url(#tank)"
        stroke="#153f2b"
        strokeWidth="2.5"
      />
      <path
        d="M179 133h132m-132 62h132m-112-77c3-12 12-22 24-24"
        fill="none"
        stroke="#588249"
        strokeWidth="2"
        opacity=".7"
      />
      <text
        x="245"
        y="167"
        textAnchor="middle"
        fontSize="26"
        fontWeight="800"
        fill="#23442c"
        fontFamily="sans-serif"
      >
        3 kg
      </text>
      <text
        x="245"
        y="183"
        textAnchor="middle"
        fontSize="9"
        letterSpacing="3"
        fontWeight="800"
        fill="#23442c"
        fontFamily="sans-serif"
      >
        LPG
      </text>
      <path
        d="M105 48v22M94 59h22m276 51v24m-12-12h24M79 178v14m-7-7h14"
        stroke="#d8f0ae"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="364" cy="58" r="3" fill="#d8f0ae" />
      <circle cx="128" cy="208" r="2" fill="#d8f0ae" />
      <circle cx="417" cy="179" r="3" fill="#a6c48e" />
    </svg>
  )
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-bold text-[#233c31]">
      {label}
      {children}
    </label>
  )
}
function Notice({ children, good = false }: { children: ReactNode; good?: boolean }) {
  return (
    <p
      role={good ? 'status' : 'alert'}
      className={`rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${good ? 'border-[#c5dfc9] bg-[#edf7ed] text-[#23533b]' : 'border-[#ebc9b8] bg-[#fff3e9] text-[#773f29]'}`}
    >
      {children}
    </p>
  )
}
function Login({
  onLogin,
  initialNotice,
}: {
  onLogin: (summary: Summary) => void
  initialNotice: string
}) {
  const [visible, setVisible] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setErr('')
    try {
      await api('', { action: 'login', username: f.get('username'), password: f.get('password') })
      onLogin(await api<Summary>())
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="min-h-screen bg-[#f4f7f0] text-[#19362b]">
      <div className="mx-auto flex min-h-screen max-w-[1350px] flex-col px-5 sm:px-10 lg:px-16">
        <header className="flex items-center justify-between gap-3 py-6 sm:py-8">
          <Brand />
          <span className="hidden items-center gap-2 rounded-full border border-[#d5e2d6] bg-[#fafcf8] px-3 py-2 text-sm font-semibold text-[#476253] sm:flex">
            <span className="size-2 rounded-full bg-[#33855a]" /> Sistem POS LPG
          </span>
        </header>
        <div className="my-auto grid overflow-hidden rounded-[27px] border border-[#dce6da] bg-white shadow-[0_16px_60px_#183d2210] md:grid-cols-[1.12fr_1fr]">
          <section className="relative overflow-hidden bg-[#184b39] px-6 pt-7 pb-5 text-[#f6fff6] sm:px-10 sm:pt-10 md:px-10 lg:px-12 lg:pt-12">
            <div className="flex w-fit items-center gap-2 rounded-full border border-[#67917c] bg-[#285945] px-3 py-1.5 text-xs font-extrabold tracking-[0.14em] text-[#e2f4bd]">
              <Icon name="flame" size={15} /> OPERASIONAL PANGKALAN
            </div>
            <h1 className="mt-4 text-[clamp(1.8rem,4.2vw,3.9rem)] leading-[1.02] font-extrabold tracking-[-0.06em] md:mt-6">
              Kelola LPG,
              <br className="hidden md:block" />{' '}
              <span className="text-[#d8f0ae]">lebih mudah.</span>
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#e2f1e6] sm:text-base">
              Stok, pelanggan, dan penjualan LPG 3 kg dalam satu sistem kasir.
            </p>
            <div className="hidden md:block">
              <Cylinders />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#628674] pt-4 text-sm font-semibold text-[#e3f3e8] md:mt-0">
              {(
                [
                  ['users', 'Data pelanggan'],
                  ['box', 'Stok tabung'],
                  ['chart', 'Rekap harian'],
                ] as const
              ).map(([ico, title]) => (
                <span className="inline-flex items-center gap-1.5" key={title}>
                  <Icon name={ico} size={16} />
                  {title}
                </span>
              ))}
            </div>
          </section>
          <section className="flex items-center px-6 py-8 sm:px-12 lg:px-[clamp(3rem,6vw,6rem)]">
            <div className="mx-auto w-full max-w-md">
              <div className="grid size-12 place-items-center rounded-[15px] bg-[#eaf3e7] text-[#285e47]">
                <Icon name="lock" size={22} />
              </div>
              <p className="mt-5 text-xs font-extrabold tracking-[0.18em] text-[#416e57]">
                AKSES ADMIN
              </p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.05em] sm:text-4xl">
                Masuk ke kasir
              </h2>
              <p className={`mt-2 ${sub}`}>
                Gunakan akun admin untuk mengelola operasional LPG Geritan.
              </p>
              <form onSubmit={login} className="mt-7 grid gap-4">
                <Field label="Username">
                  <span className="relative block">
                    <span className="pointer-events-none absolute top-3.5 left-3.5 text-[#507260]">
                      <Icon name="user" size={18} />
                    </span>
                    <input
                      className={`${input} pl-10`}
                      name="username"
                      autoComplete="username"
                      placeholder="Masukkan username"
                      required
                      maxLength={100}
                    />
                  </span>
                </Field>
                <Field label="Kata sandi">
                  <span className="relative block">
                    <span className="pointer-events-none absolute top-3.5 left-3.5 text-[#507260]">
                      <Icon name="lock" size={18} />
                    </span>
                    <input
                      className={`${input} pr-12 pl-10`}
                      name="password"
                      type={visible ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi"
                      required
                      maxLength={200}
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      aria-pressed={visible}
                      className="absolute inset-y-0 right-0 grid w-12 place-items-center text-[#486557]"
                      onClick={() => setVisible(!visible)}
                    >
                      <Icon name="eye" size={19} />
                    </button>
                  </span>
                </Field>
                {(err || initialNotice) && <Notice>{err || initialNotice}</Notice>}
                <button
                  className={`${solid} mt-1 min-h-12 w-full justify-between px-4`}
                  disabled={busy}
                >
                  {busy ? 'Memeriksa akun…' : 'Masuk ke dashboard'}
                  <Icon name="arrow" size={18} />
                </button>
              </form>
              <div className="mt-6 flex items-start gap-2 border-t border-[#e0e8e0] pt-4 text-sm text-[#4e6458]">
                <Icon name="shield" size={18} /> Hanya untuk admin pangkalan LPG Geritan.
              </div>
            </div>
          </section>
        </div>
        <footer className="flex flex-wrap justify-between gap-2 py-6 text-sm text-[#4e6458]">
          <span>© {dayKey().slice(0, 4)} Geritan LPG</span>
          <span>Sistem operasional pangkalan LPG 3 kg</span>
        </footer>
      </div>
    </main>
  )
}

function Empty({
  title,
  icon = 'file',
  children,
}: {
  title: string
  icon?: Glyph
  children?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#d9e5d9] bg-[#fafcf8] px-4 py-9 text-center">
      <div className="mx-auto mb-3 grid size-11 place-items-center rounded-2xl bg-[#eaf2e7] text-[#35644e]">
        <Icon name={icon} />
      </div>
      <p className="font-bold">{title}</p>
      {children && <p className={`mt-1 ${sub}`}>{children}</p>}
    </div>
  )
}
function Entries({ rows, empty = 'Belum ada transaksi' }: { rows: Entry[]; empty?: string }) {
  if (!rows.length)
    return <Empty title={empty}>Catatan akan muncul di sini setelah tersimpan.</Empty>
  return (
    <ul className="divide-y divide-[#e5ece4]">
      {rows.map((row) => (
        <li className="flex items-center gap-3 py-3" key={row.id}>
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf4eb] text-[#35644e]">
            <Icon
              name={row.kind === 'sale' ? 'cart' : row.kind === 'stock' ? 'box' : 'file'}
              size={18}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold break-words">
              {row.kind === 'sale'
                ? row.buyer
                : row.kind === 'stock'
                  ? 'Penyesuaian stok'
                  : `Tutup shift · ${row.count ?? 0} penjualan`}
            </p>
            <p className={sub}>
              {dateTime(row.createdAt)} · Stok {row.stock}
            </p>
            {row.note && <p className={`${sub} break-words`}>{row.note}</p>}
          </div>
          {row.amount != null && (
            <span className="text-right text-sm font-extrabold">{money(row.amount)}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
function Metrics({ data }: { data: Summary }) {
  const items = [
    ['Stok tersedia', `${data.stock} tabung`, 'box'],
    ['Penjualan hari ini', `${data.todayCount} tabung`, 'cart'],
    ['Pendapatan hari ini', money(data.todayAmount), 'chart'],
    ['KK terdaftar', data.families, 'users'],
  ] as const
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {items.map(([label, value, icon]) => (
        <div key={label} className={panel}>
          <div className="mb-3 grid size-10 place-items-center rounded-xl bg-[#edf4e8] text-[#35644e]">
            <Icon name={icon} size={19} />
          </div>
          <div className={sub}>{label}</div>
          <div className="mt-1 text-lg font-extrabold tracking-tight sm:text-2xl">{value}</div>
        </div>
      ))}
    </div>
  )
}
function Pager({ page, total, set }: { page: number; total: number; set: (n: number) => void }) {
  return total > 1 ? (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <button className={soft} type="button" disabled={page <= 1} onClick={() => set(page - 1)}>
        Sebelumnya
      </button>
      <span className={sub}>
        {page} / {total}
      </span>
      <button type="button" className={soft} disabled={page >= total} onClick={() => set(page + 1)}>
        Berikutnya
      </button>
    </div>
  ) : null
}
function useData<T>(url: string, revision: number) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' })
  const key = `${url}|${revision}`
  useEffect(() => {
    let live = true
    api<T>(url).then(
      (data) => {
        if (live) setState({ key, data })
      },
      (e) => {
        if (live) setState({ key, error: e.message })
      },
    )
    return () => {
      live = false
    }
  }, [key, url])
  return state.key === key ? state : { key }
}
type List<T> = { docs: T[]; totalPages: number }
type Mutate = (b: Record<string, unknown>, message: string) => Promise<boolean>
type BuyerOption = { nik: string; name: string; familyName: string; kk: string }

async function jpeg(file: File) {
  if (file.size > 16000000) throw new Error('Foto tidak boleh lebih besar dari 16 MB.')
  const bmp = await createImageBitmap(file)
  const c = document.createElement('canvas')
  const scale = Math.min(1, 2300 / Math.max(bmp.width, bmp.height))
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const ctx = c.getContext('2d')
  if (!ctx) {
    bmp.close()
    throw new Error('Perangkat tidak dapat membuka foto.')
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  for (const quality of [0.87, 0.77, 0.65, 0.5, 0.36]) {
    const data = c.toDataURL('image/jpeg', quality).split(',')[1]
    if (data && data.length <= 1000000) return data
  }
  throw new Error('Foto terlalu besar. Coba foto lain yang lebih kecil.')
}
function parseKtp(raw: string) {
  const field = (re: RegExp) => raw.match(re)?.[1]?.trim() ?? ''
  const address = [
    field(/^\s*Alamat\s*[:;.]?\s*([^\n]+)/im),
    field(/^\s*RT\s*\/?\s*RW\s*[:;.]?\s*([^\n]+)/im),
    field(/^\s*Kel\s*\/?\s*Desa\s*[:;.]?\s*([^\n]+)/im),
    field(/^\s*Kecamatan\s*[:;.]?\s*([^\n]+)/im),
    field(/^\s*((?:KABUPATEN|KOTA)\s+[^\n]+)/im),
    field(/^\s*(PROVINSI\s+[^\n]+)/im),
  ]
    .filter(Boolean)
    .join(', ')
  return {
    nik: field(/\bN[I1L]K\s*[:;.]?\s*((?:\d[ ]*){16})/im).replace(/\s/g, ''),
    name: field(/^\s*Nama\s*[:;.]?\s*([^\n]+)/im),
    address,
  }
}
function parseKk(raw: string) {
  const kk = (
    raw.match(/(?:\bNo\.?\s*(?:KK)?|\bKARTU KELUARGA)\s*[:;.]?\s*((?:\d[ ]*){16})/i)?.[1] ??
    raw.slice(0, 300).match(/\b\d{16}\b/)?.[0] ??
    ''
  ).replace(/\s/g, '')
  const members = raw
    .split('\n')
    .flatMap((line) => {
      const match = line.match(/(?:^|\s)((?:\d[ ]*){16})(?!\d)/)
      if (!match) return []
      const nik = match[1].replace(/\s/g, '')
      const name = line
        .slice(0, match.index)
        .replace(/^\W*\d{1,2}[\s.)|:]+/, '')
        .replace(/[^a-zÀ-ž.' -]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      return nik !== kk && name.length >= 3 ? [{ nik, name }] : []
    })
    .filter((member, i, list) => list.findIndex((m) => m.nik === member.nik) === i)
  return { kk, members }
}
function FamilyForm({
  initial,
  save,
  busy,
  back,
}: {
  initial?: Family
  save: Mutate
  busy: boolean
  back: () => void
}) {
  const [draft, setDraft] = useState(() => ({
    nik: initial?.nik ?? '',
    name: initial?.name ?? '',
    address: initial?.address ?? '',
    kk: initial?.kk ?? '',
    ktpPhoto: '',
    kkPhoto: '',
  }))
  const [members, setMembers] = useState<Member[]>(
    () => initial?.members.map((member) => ({ ...member })) ?? [{ name: '', nik: '' }],
  )
  const [reads, setReads] = useState<Record<'ktp' | 'kk', string>>({ ktp: '', kk: '' })
  const [reading, setReading] = useState(false)
  async function scan(part: 'ktp' | 'kk', file: File) {
    setReading(true)
    setReads((s) => ({ ...s, [part]: 'Menyiapkan foto…' }))
    setDraft((d) => ({ ...d, [`${part}Photo`]: '' }))
    try {
      const photo = await jpeg(file)
      setDraft((d) => ({ ...d, [`${part}Photo`]: photo }))
      setReads((s) => ({ ...s, [part]: 'Membaca dokumen dengan OCR…' }))
      const { createWorker } = await import('tesseract.js')
      const worker = await createWorker('ind')
      try {
        const { data } = await worker.recognize(`data:image/jpeg;base64,${photo}`)
        if (part === 'ktp') {
          const result = parseKtp(data.text)
          setDraft((d) => ({
            ...d,
            nik: result.nik || d.nik,
            name: result.name || d.name,
            address: result.address || d.address,
          }))
          setReads((s) => ({
            ...s,
            ktp:
              result.nik && result.name && result.address
                ? 'Hasil OCR terisi. Cocokkan dengan foto.'
                : 'Sebagian kolom belum terbaca. Lengkapi secara manual.',
          }))
        } else {
          const result = parseKk(data.text)
          setDraft((d) => ({ ...d, kk: result.kk || d.kk }))
          if (result.members.length) setMembers(result.members.slice(0, 30))
          setReads((s) => ({
            ...s,
            kk:
              result.kk && result.members.length
                ? 'Hasil OCR terisi. Periksa semua baris anggota.'
                : 'Sebagian kolom belum terbaca. Lengkapi secara manual.',
          }))
        }
      } finally {
        await worker.terminate()
      }
    } catch {
      setReads((s) => ({
        ...s,
        [part]:
          'Pembacaan belum berhasil. Periksa foto dan isi data secara manual, atau unggah ulang.',
      }))
    } finally {
      setReading(false)
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    const body = initial
      ? { action: 'family-update', id: initial.id, ...draft, members }
      : { action: 'family', ...draft, members }
    if (
      await save(
        body,
        initial
          ? 'Data pelanggan berhasil diperbarui.'
          : 'Data KK dan dokumen pelanggan tersimpan.',
      )
    )
      back()
  }
  return (
    <form className={`${panel} grid gap-5`} onSubmit={submit}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">
            {initial ? 'Edit data pelanggan' : 'Tambah pelanggan'}
          </h2>
          <p className={sub}>
            {initial
              ? 'Perbarui data dan identitas anggota. Foto lama tetap digunakan jika tidak diganti.'
              : 'Foto yang jelas membantu OCR membaca data dengan akurat.'}
          </p>
        </div>
        <button type="button" className={soft} onClick={back} disabled={reading || busy}>
          Kembali
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {(['ktp', 'kk'] as const).map((part) => (
          <Field
            key={part}
            label={`Foto ${part.toUpperCase()}${initial ? ' · opsional, unggah untuk mengganti' : ' · wajib'}`}
          >
            <span className="flex items-center gap-2 rounded-xl border border-dashed border-[#b5cdb9] bg-[#f4f8f1] p-3 text-[#315e47]">
              <Icon name="upload" />
              <input
                className="min-h-11 min-w-0 flex-1 text-sm file:mr-2 file:min-h-11 file:rounded-lg file:border-0 file:bg-[#e4f0de] file:px-2 file:font-bold"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={reading || busy}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void scan(part, f)
                  e.target.value = ''
                }}
              />
            </span>
            <span className={sub} role="status">
              {reads[part] ||
                (initial
                  ? 'Foto tersimpan; JPG, PNG, atau WebP untuk mengganti · maksimal 16 MB'
                  : 'JPG, PNG, atau WebP · maksimal 16 MB')}
            </span>
          </Field>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['nik', 'NIK KTP'],
            ['name', 'Nama pada KTP'],
            ['kk', 'Nomor KK'],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <input
              className={input}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              inputMode={key === 'name' ? 'text' : 'numeric'}
              pattern={key === 'name' ? undefined : '[0-9]{16}'}
              maxLength={key === 'name' ? 140 : 16}
              required
            />
          </Field>
        ))}
        <Field label="Alamat lengkap">
          <textarea
            className={input}
            rows={2}
            value={draft.address}
            maxLength={600}
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            required
          />
        </Field>
      </div>
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold">Anggota keluarga pada KK</h3>
          <button
            disabled={members.length >= 30}
            className={soft}
            type="button"
            onClick={() => setMembers([...members, { name: '', nik: '' }])}
          >
            <Icon name="plus" size={16} /> Tambah anggota
          </button>
        </div>
        {members.map((m, i) => (
          <div
            key={i}
            className="grid gap-2 rounded-xl bg-[#f4f8f2] p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <Field label={`Nama anggota ${i + 1}`}>
              <input
                className={input}
                required
                maxLength={140}
                value={m.name}
                onChange={(e) =>
                  setMembers((prev) =>
                    prev.map((x, j) => (i === j ? { ...x, name: e.target.value } : x)),
                  )
                }
              />
            </Field>
            <Field label={`NIK anggota ${i + 1}`}>
              <input
                className={input}
                required
                inputMode="numeric"
                pattern="[0-9]{16}"
                maxLength={16}
                value={m.nik}
                onChange={(e) =>
                  setMembers((prev) =>
                    prev.map((x, j) => (i === j ? { ...x, nik: e.target.value } : x)),
                  )
                }
              />
            </Field>
            <button
              className={soft}
              type="button"
              disabled={members.length < 2}
              onClick={() => setMembers((prev) => prev.filter((_, j) => j !== i))}
              aria-label={`Hapus anggota ${i + 1}`}
            >
              Hapus
            </button>
          </div>
        ))}
      </section>
      <div>
        <p className={`mb-3 ${sub}`}>Pastikan seluruh anggota tercantum, termasuk pemilik KTP.</p>
        <button
          className={solid}
          disabled={busy || reading || (!initial && (!draft.ktpPhoto || !draft.kkPhoto))}
        >
          <Icon name="check" size={17} /> {initial ? 'Simpan perubahan' : 'Simpan data pelanggan'}
        </button>
      </div>
    </form>
  )
}

function Customers({ revision, save, busy }: { revision: number; save: Mutate; busy: boolean }) {
  const [add, setAdd] = useState(false)
  const [editing, setEditing] = useState<Family>()
  const [typed, setTyped] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const dialog = useRef<HTMLDialogElement>(null)
  const [documentUrl, setDocumentUrl] = useState('')
  const [photoError, setPhotoError] = useState('')
  const pendingPhoto = useRef<AbortController | null>(null)
  const object = useRef('')
  const data = useData<List<Family>>(
    `view=families&q=${encodeURIComponent(term)}&page=${page}`,
    revision,
  )
  function clearPhoto() {
    pendingPhoto.current?.abort()
    if (object.current) URL.revokeObjectURL(object.current)
    object.current = ''
    setDocumentUrl('')
    setPhotoError('')
  }
  useEffect(
    () => () => {
      pendingPhoto.current?.abort()
      if (object.current) URL.revokeObjectURL(object.current)
    },
    [],
  )
  async function openPhoto(id: Family['id'], part: 'ktp' | 'kk') {
    clearPhoto()
    dialog.current?.showModal()
    const request = new AbortController()
    pendingPhoto.current = request
    try {
      const res = await fetch(`/api/pos?view=photo&id=${encodeURIComponent(id)}&part=${part}`, {
        cache: 'no-store',
        signal: request.signal,
      })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      if (request.signal.aborted) return
      object.current = URL.createObjectURL(blob)
      setDocumentUrl(object.current)
    } catch {
      if (!request.signal.aborted) setPhotoError('Foto tidak dapat ditampilkan.')
    }
  }
  if (add || editing)
    return (
      <FamilyForm
        initial={editing}
        save={save}
        busy={busy}
        back={() => {
          setAdd(false)
          setEditing(undefined)
          setPage(1)
          setTyped('')
          setTerm('')
        }}
      />
    )
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold">Daftar pelanggan</h2>
        <button className={solid} onClick={() => setAdd(true)}>
          <Icon name="plus" size={18} /> Tambah pelanggan
        </button>
      </div>
      <form
        className="mt-4 mb-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setTerm(typed)
        }}
      >
        <input
          className={input}
          value={typed}
          maxLength={100}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Cari nama, NIK, atau nomor KK"
          aria-label="Cari pelanggan"
        />
        <button className={soft}>
          <Icon name="search" size={18} />
          <span className="hidden sm:inline">Cari</span>
          <span className="sr-only sm:hidden">Cari</span>
        </button>
      </form>
      {data.error ? (
        <Notice>{data.error}</Notice>
      ) : !data.data ? (
        <p role="status" className={sub}>
          Memuat daftar pelanggan…
        </p>
      ) : !data.data.docs.length ? (
        <Empty icon="users" title={term ? 'Pelanggan tidak ditemukan' : 'Belum ada pelanggan'}>
          {term ? 'Coba kata kunci lain.' : 'Tambahkan data KK pertama untuk memulai.'}
        </Empty>
      ) : (
        <ul className="grid gap-3">
          {data.data.docs.map((f) => (
            <li key={f.id} className="min-w-0 rounded-xl border border-[#dce7da] p-3 sm:p-4">
              <details>
                <summary className="min-h-11 cursor-pointer text-sm font-bold">
                  <span className="text-base">{f.name}</span>{' '}
                  <span className="font-normal text-[#52675b]">· {f.members.length} anggota</span>
                </summary>
                <div className="grid gap-3 break-words">
                  <p className={sub}>
                    NIK KTP: {f.nik} · No. KK: {f.kk}
                    <br />
                    {f.address}
                    <br />
                    Terdaftar {dateTime(f.createdAt)} · Stok saat input: {f.stock} tabung
                  </p>
                  <ul className="grid gap-1 text-sm">
                    {f.members.map((m) => (
                      <li key={m.nik}>
                        {m.name} · {m.nik}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button className={soft} onClick={() => void openPhoto(f.id, 'ktp')}>
                      <Icon name="file" size={16} /> Lihat KTP
                    </button>
                    <button className={soft} onClick={() => void openPhoto(f.id, 'kk')}>
                      <Icon name="file" size={16} /> Lihat KK
                    </button>
                    <button
                      type="button"
                      className={soft}
                      disabled={busy}
                      aria-label={`Edit data pelanggan ${f.name}`}
                      onClick={() => setEditing(f)}
                    >
                      Edit data
                    </button>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={data.data?.totalPages ?? 1} set={setPage} />
      <dialog
        ref={dialog}
        onClose={clearPhoto}
        aria-labelledby="document-title"
        className="m-auto w-[min(92vw,780px)] rounded-2xl bg-white p-4 shadow-2xl backdrop:bg-[#102a21bb]"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="document-title" className="font-extrabold">
            Foto dokumen
          </h2>
          <form method="dialog">
            <button className={soft} autoFocus>
              Tutup
            </button>
          </form>
        </div>
        {photoError ? (
          <Notice>{photoError}</Notice>
        ) : documentUrl ? (
          <object
            data={documentUrl}
            type="image/jpeg"
            aria-label="Foto dokumen pelanggan"
            className="h-[min(65vh,550px)] w-full rounded-xl bg-[#f3f7f0]"
          >
            <p className={sub}>Foto tidak dapat ditampilkan.</p>
          </object>
        ) : (
          <p role="status" className={sub}>
            Memuat dokumen…
          </p>
        )}
      </dialog>
    </section>
  )
}

function Stock({
  summary,
  revision,
  save,
  busy,
}: {
  summary: Summary
  revision: number
  save: Mutate
  busy: boolean
}) {
  const [page, setPage] = useState(1)
  const [baseStock, setBaseStock] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [stockValue, setStockValue] = useState('')
  const [note, setNote] = useState('')
  const data = useData<List<Entry>>(`view=stock&page=${page}`, revision)
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
      <section className={`${panel} grid content-start gap-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold">Stok tersedia</h2>
            <p className={sub}>
              <strong>{summary.stock} tabung</strong> LPG 3 kg.
            </p>
          </div>
          {!editing && (
            <button
              type="button"
              className={soft}
              disabled={busy}
              onClick={() => {
                setBaseStock(summary.stock)
                setStockValue(String(summary.stock))
                setNote('')
                setEditing(true)
              }}
            >
              Edit stok
            </button>
          )}
        </div>
        {editing && (
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await save(
                  {
                    action: 'stock',
                    stock: Number(stockValue),
                    note,
                    expected: baseStock ?? summary.stock,
                  },
                  'Stok tersedia berhasil diperbarui.',
                )
              ) {
                setEditing(false)
                setBaseStock(null)
                setStockValue('')
                setNote('')
              }
            }}
          >
            <Field label="Jumlah stok tersedia (tabung)">
              <input
                className={input}
                type="number"
                inputMode="numeric"
                min="0"
                max="1000000"
                step="1"
                required
                value={stockValue}
                onChange={(e) => setStockValue(e.target.value)}
              />
            </Field>
            <Field label="Catatan (opsional)">
              <textarea
                className={input}
                rows={2}
                maxLength={400}
                placeholder="Contoh: pasokan pagi"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={soft}
                disabled={busy}
                onClick={() => {
                  setEditing(false)
                  setBaseStock(null)
                  setStockValue('')
                  setNote('')
                }}
              >
                Batal
              </button>
              <button className={solid} disabled={busy}>
                Simpan perubahan
              </button>
            </div>
          </form>
        )}
      </section>
      <section className={panel}>
        <h2 className="mb-4 text-lg font-extrabold">Riwayat pergerakan stok</h2>
        {data.error ? (
          <Notice>{data.error}</Notice>
        ) : data.data ? (
          <Entries rows={data.data.docs} empty="Belum ada riwayat stok" />
        ) : (
          <p role="status" className={sub}>
            Memuat riwayat…
          </p>
        )}
        <Pager page={page} total={data.data?.totalPages ?? 1} set={setPage} />
      </section>
    </div>
  )
}

function Sales({ summary, save, busy }: { summary: Summary; save: Mutate; busy: boolean }) {
  const [nik, setNik] = useState('')
  const [buyerSearch, setBuyerSearch] = useState('')
  const [selectedBuyer, setSelectedBuyer] = useState<BuyerOption>()
  const [buyerOptions, setBuyerOptions] = useState<BuyerOption[]>([])
  const [buyerOptionsOpen, setBuyerOptionsOpen] = useState(false)
  const [buyerOptionsLoading, setBuyerOptionsLoading] = useState(false)
  const [buyerOptionsFailure, setBuyerOptionsFailure] = useState('')
  const [amount, setAmount] = useState('')
  const [lookup, setLookup] = useState<{ name: string; locked: boolean; message: string }>()
  const [searching, setSearching] = useState(false)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    if (!buyerOptionsOpen) return
    let active = true
    setBuyerOptionsLoading(true)
    setBuyerOptionsFailure('')
    const timer = window.setTimeout(async () => {
      const term = buyerSearch.trim()
      try {
        const result = await api<List<Family>>(
          `view=families&page=1${term ? `&q=${encodeURIComponent(term)}` : ''}`,
        )
        if (!active) return
        const normalized = term.toLocaleLowerCase()
        const matches = result.docs.flatMap((family) =>
          family.members
            .filter(
              (member) =>
                !term ||
                family.name.toLocaleLowerCase().includes(normalized) ||
                family.kk.includes(term) ||
                member.name.toLocaleLowerCase().includes(normalized) ||
                member.nik.includes(term),
            )
            .map((member) => ({
              nik: member.nik,
              name: member.name,
              familyName: family.name,
              kk: family.kk,
            })),
        )
        setBuyerOptions(
          Array.from(new Map(matches.map((option) => [option.nik, option])).values()).slice(0, 20),
        )
      } catch (e) {
        if (active) setBuyerOptionsFailure((e as Error).message)
      } finally {
        if (active) setBuyerOptionsLoading(false)
      }
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [buyerOptionsOpen, buyerSearch])

  function chooseBuyer(option: BuyerOption) {
    setNik(option.nik)
    setBuyerSearch(option.nik)
    setSelectedBuyer(option)
    setBuyerOptionsOpen(false)
    setLookup(undefined)
    setFailure('')
  }

  async function check(e: FormEvent) {
    e.preventDefault()
    if (!/^\d{16}$/.test(nik)) {
      setFailure('Pilih pelanggan dari daftar atau masukkan 16 digit NIK terdaftar.')
      return
    }
    setBuyerOptionsOpen(false)
    setSearching(true)
    setFailure('')
    setLookup(undefined)
    try {
      setLookup(await api('', { action: 'lookup', nik }))
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setSearching(false)
    }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
      <section className={`${panel} grid content-start gap-4`}>
        <div>
          <h2 className="text-lg font-extrabold">Transaksi baru</h2>
          <p className={sub}>LPG 3 kg · 1 tabung per transaksi · {summary.stock} tabung tersedia</p>
        </div>
        {summary.closed && (
          <Notice>Shift hari ini telah ditutup. Penjualan dilanjutkan besok.</Notice>
        )}
        {!summary.closed && summary.stock === 0 && (
          <Notice>Stok habis. Perbarui stok untuk mencatat penjualan.</Notice>
        )}
        <form onSubmit={check} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="buyer-search" className="text-sm font-bold text-[#233c31]">
              NIK pembeli
            </label>
            <div
              className="relative"
              onBlur={(event) => {
                const next = event.relatedTarget
                if (!(next instanceof Node) || !event.currentTarget.contains(next))
                  setBuyerOptionsOpen(false)
              }}
            >
              <input
                id="buyer-search"
                className={input}
                role="combobox"
                aria-autocomplete="list"
                aria-controls={
                  buyerOptionsOpen &&
                  !buyerOptionsLoading &&
                  !buyerOptionsFailure &&
                  buyerOptions.length
                    ? 'buyer-options'
                    : undefined
                }
                aria-expanded={buyerOptionsOpen}
                autoComplete="off"
                placeholder="Cari nama atau ketik 16 digit NIK"
                disabled={searching || busy}
                value={buyerSearch}
                onFocus={() => setBuyerOptionsOpen(true)}
                onChange={(event) => {
                  const value = event.target.value
                  setBuyerSearch(value)
                  setNik(/^\d{16}$/.test(value) ? value : '')
                  setSelectedBuyer(undefined)
                  setLookup(undefined)
                  setFailure('')
                  setBuyerOptionsOpen(true)
                }}
              />
              {buyerOptionsOpen && (
                <div className="absolute top-full z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-[#d5dfd7] bg-white p-1 shadow-xl">
                  {buyerOptionsLoading ? (
                    <p role="status" className="px-3 py-2 text-sm text-[#4e6458]">
                      Mencari pelanggan…
                    </p>
                  ) : buyerOptionsFailure ? (
                    <p role="alert" className="px-3 py-2 text-sm text-[#773f29]">
                      {buyerOptionsFailure}
                    </p>
                  ) : buyerOptions.length ? (
                    <ul id="buyer-options" role="listbox" aria-label="Pelanggan terdaftar">
                      {buyerOptions.map((option) => (
                        <li key={option.nik}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={selectedBuyer?.nik === option.nik}
                            className="grid min-h-12 w-full gap-0.5 rounded-lg px-3 py-2 text-left hover:bg-[#edf4eb] focus-visible:outline-2 focus-visible:outline-[#257055]"
                            onClick={() => chooseBuyer(option)}
                          >
                            <span className="text-sm font-bold text-[#19362b]">
                              {option.name} · {option.nik}
                            </span>
                            <span className="text-xs text-[#4e6458]">
                              KK {option.kk} · {option.familyName}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-3 py-2 text-sm text-[#4e6458]">
                      {buyerSearch ? 'Pelanggan tidak ditemukan.' : 'Belum ada data pelanggan.'}
                    </p>
                  )}
                </div>
              )}
            </div>
            {selectedBuyer && (
              <p className={sub}>
                Dipilih: {selectedBuyer.name} · No. KK {selectedBuyer.kk}
              </p>
            )}
          </div>
          <button className={soft} disabled={searching || busy || !/^\d{16}$/.test(nik)}>
            <Icon name="search" size={18} />
            {searching ? 'Memeriksa…' : 'Cek NIK'}
          </button>
        </form>
        {failure && <Notice>{failure}</Notice>}
        {lookup && (
          <>
            <Notice good={!lookup.locked}>
              <strong>{lookup.name}</strong>
              <br />
              {lookup.locked ? lookup.message : 'NIK terdaftar dan kuota KK masih tersedia.'}
            </Notice>
            {!lookup.locked && (
              <form
                className="grid gap-3"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (
                    await save(
                      { action: 'sale', nik, amount: Number(amount) },
                      'Penjualan tersimpan dan stok berkurang satu tabung.',
                    )
                  ) {
                    setNik('')
                    setBuyerSearch('')
                    setSelectedBuyer(undefined)
                    setAmount('')
                    setLookup(undefined)
                  }
                }}
              >
                <Field label="Harga jual (Rp)">
                  <input
                    className={input}
                    type="number"
                    min="1"
                    max="10000000"
                    step="1"
                    inputMode="numeric"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Contoh: 18000"
                  />
                </Field>
                <button className={solid} disabled={busy || summary.closed || summary.stock < 1}>
                  <Icon name="cart" size={17} /> Catat penjualan
                </button>
              </form>
            )}
          </>
        )}
      </section>
      <section className={panel}>
        <h2 className="mb-3 text-lg font-extrabold">Penjualan terakhir</h2>
        <Entries rows={summary.recent} />
      </section>
    </div>
  )
}

function Reports({
  summary,
  revision,
  save,
  busy,
}: {
  summary: Summary
  revision: number
  save: Mutate
  busy: boolean
}) {
  const [period, setPeriod] = useState(1)
  const [page, setPage] = useState(1)
  const close = useRef<HTMLDialogElement>(null)
  const data = useData<Report>(`view=report&period=${period}&page=${page}`, revision)
  return (
    <div className="grid gap-4">
      <section className={`${panel} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="text-lg font-extrabold">Rekap shift hari ini</h2>
          <p className={sub}>
            {dateLabel(summary.day)} · {summary.todayCount} penjualan · {money(summary.todayAmount)}{' '}
            · Stok {summary.stock} tabung
          </p>
        </div>
        <button
          className={solid}
          disabled={busy || summary.closed}
          onClick={() => close.current?.showModal()}
        >
          <Icon name={summary.closed ? 'check' : 'clock'} size={17} />
          {summary.closed ? 'Shift ditutup' : 'Tutup shift'}
        </button>
      </section>
      <section className={panel}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">Riwayat penjualan</h2>
          <label className="flex items-center gap-2 text-sm font-bold">
            Periode{' '}
            <select
              className={input}
              value={period}
              onChange={(e) => {
                setPeriod(Number(e.target.value))
                setPage(1)
              }}
            >
              {periods.map((p, i) => (
                <option key={p} value={i}>
                  {i === 0 ? `${p} (mulai 00:01 WIB)` : `${p} terakhir`}
                </option>
              ))}
            </select>
          </label>
        </div>
        {data.error ? (
          <Notice>{data.error}</Notice>
        ) : data.data ? (
          <>
            <p className="mb-4 rounded-xl bg-[#eff6ea] px-4 py-3 text-sm font-bold">
              {data.data.sales} transaksi · {money(data.data.amount)}
            </p>
            <Entries rows={data.data.entries} empty="Tidak ada penjualan di periode ini" />
          </>
        ) : (
          <p role="status" className={sub}>
            Memuat laporan…
          </p>
        )}
        <Pager page={page} total={data.data?.totalPages ?? 1} set={setPage} />
      </section>
      <dialog
        ref={close}
        aria-labelledby="close-title"
        className="m-auto w-[min(92vw,500px)] rounded-2xl bg-white p-5 shadow-2xl backdrop:bg-[#102a21bb]"
      >
        <h2 id="close-title" className="text-lg font-extrabold">
          Tutup shift hari ini?
        </h2>
        <p className={`mt-2 ${sub}`}>
          Rekap {summary.todayCount} penjualan, pendapatan {money(summary.todayAmount)}, dan stok{' '}
          {summary.stock} tabung akan disimpan. Penjualan tidak bisa dicatat lagi hari ini.
        </p>
        <form
          className="mt-4 grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            const note = new FormData(e.currentTarget).get('note')
            close.current?.close()
            await save(
              {
                action: 'close',
                note,
                count: summary.todayCount,
                amount: summary.todayAmount,
                expected: summary.stock,
                day: summary.day,
              },
              'Shift ditutup dan rekap harian tersimpan.',
            )
          }}
        >
          <Field label="Catatan shift (opsional)">
            <textarea className={input} name="note" rows={3} maxLength={400} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={soft} onClick={() => close.current?.close()}>
              Batal
            </button>
            <button className={solid} disabled={busy || summary.closed}>
              Konfirmasi tutup shift
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}

export default function HomePage() {
  const [data, setData] = useState<Summary>()
  const [checking, setChecking] = useState(true)
  const [view, setView] = useState(0)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState<{ text: string; good: boolean }>()
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const inFlight = useRef(false)
  const version = useRef(0)
  const feed = useRef('')
  const refresh = useCallback(async () => {
    const request = ++version.current
    try {
      const fresh = await api<Summary>()
      if (request !== version.current) return
      const stamp = `${fresh.day}:${fresh.sequence}:${fresh.families}`
      if (stamp !== feed.current) {
        feed.current = stamp
        setRevision((v) => v + 1)
      }
      setData(fresh)
    } catch (e) {
      if (request !== version.current) return
      if (e instanceof ApiError && e.status === 401) setData(undefined)
      else setNotice({ text: (e as Error).message, good: false })
    } finally {
      if (request === version.current) setChecking(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    return () => {
      version.current++
    }
  }, [refresh])
  const signedIn = Boolean(data)
  useEffect(() => {
    if (!signedIn) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !inFlight.current) void refresh()
    }, 10000)
    return () => window.clearInterval(id)
  }, [signedIn, refresh])
  function go(next: number) {
    setView(next)
    setNotice(undefined)
    requestAnimationFrame(() => title.current?.focus())
    window.scrollTo(0, 0)
  }
  async function save(body: Record<string, unknown>, message: string) {
    if (inFlight.current) return false
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      await api('', body)
      await refresh()
      setRevision((v) => v + 1)
      setNotice({ text: message, good: true })
      return true
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 409)) await refresh()
      setNotice({ text: (e as Error).message, good: false })
      return false
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  async function logout() {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    try {
      await api('', { action: 'logout' })
      version.current++
      setData(undefined)
      setNotice(undefined)
      setView(0)
    } catch (e) {
      setNotice({ text: (e as Error).message, good: false })
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }
  if (!data)
    return (
      <div aria-busy={checking}>
        <Login
          initialNotice={notice?.text ?? ''}
          onLogin={(d) => {
            version.current++
            setChecking(false)
            setData(d)
            setNotice(undefined)
            setView(0)
          }}
        />
      </div>
    )
  return (
    <div className="min-h-screen bg-[#f3f7f0] text-[#1e352a] lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4 bg-[#183f31] px-4 py-4 text-white sm:px-6 lg:sticky lg:top-0 lg:h-screen lg:gap-8 lg:px-4 lg:py-6">
        <div className="flex items-center justify-between gap-2 lg:px-2">
          <Brand dark />
          <button
            className="grid size-11 place-items-center rounded-xl border border-[#729386] text-white lg:hidden"
            aria-label="Keluar"
            disabled={busy}
            onClick={logout}
          >
            <Icon name="logout" size={19} />
          </button>
        </div>
        <nav aria-label="Menu POS" className="grid grid-cols-5 gap-1 lg:grid-cols-1 lg:gap-2">
          {nav.map(([name, icon], i) => (
            <button
              type="button"
              key={name}
              aria-current={view === i ? 'page' : undefined}
              aria-label={name}
              onClick={() => go(i)}
              className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-2 text-center text-sm font-bold leading-tight sm:px-2 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-left ${view === i ? 'bg-[#dff1c2] text-[#193c2d]' : 'text-[#ecf5ed] hover:bg-[#2a5948]'}`}
            >
              <Icon name={icon} size={19} />
              <span className="hidden sm:inline lg:inline">{name}</span>
              <span className="sm:hidden">{['Home', 'Data KK', 'Stok', 'Jual', 'Rekap'][i]}</span>
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden border-t border-[#668579] pt-4 lg:block">
          <button
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[#2a5948]"
            onClick={logout}
            disabled={busy}
          >
            <Icon name="logout" size={19} /> Keluar
          </button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-[1380px] px-4 py-6 sm:px-8 lg:py-9">
        <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-extrabold tracking-[.16em] text-[#416b54]">
              RUANG KERJA ADMIN
            </p>
            <h1
              ref={title}
              tabIndex={-1}
              className="text-3xl font-extrabold tracking-[-.05em] sm:text-4xl"
            >
              {nav[view][0]}
            </h1>
            <p className={`mt-2 ${sub}`}>{descriptions[view]}</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#d6e4d6] bg-white px-3 py-2 text-sm font-bold text-[#405e4e]">
            <Icon name="calendar" size={17} />
            {dateLabel(data.day)} · WIB
          </span>
        </header>
        {notice && (
          <div className="mb-4">
            <Notice good={notice.good}>{notice.text}</Notice>
          </div>
        )}
        {view === 0 && (
          <div className="grid gap-4">
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-[#1d503d] px-5 py-6 text-white sm:px-7">
              <div>
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#dff1c2] px-2.5 py-1 text-xs font-extrabold text-[#234735]">
                  <span className="size-2 rounded-full bg-[#39754d]" />
                  {data.closed ? 'SHIFT DITUTUP' : 'SHIFT AKTIF'}
                </span>
                <h2 className="text-xl font-extrabold sm:text-2xl">Operasional LPG Geritan</h2>
                <p className="mt-1 text-sm text-[#e5f1e6]">
                  Kuota 1 tabung per KK setiap minggu, Senin–Minggu.
                </p>
              </div>
              <button
                onClick={() => go(3)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e0f2c0] px-4 text-sm font-extrabold text-[#193c2d] hover:bg-white"
              >
                <Icon name="plus" size={18} /> Catat penjualan
              </button>
            </section>
            <Metrics data={data} />
            <section className={panel}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold">Penjualan terakhir</h2>
                <button className={soft} onClick={() => go(4)}>
                  Lihat laporan <Icon name="arrow" size={16} />
                </button>
              </div>
              <Entries rows={data.recent} />
            </section>
          </div>
        )}
        {view === 1 && <Customers revision={revision} save={save} busy={busy} />}
        {view === 2 && <Stock summary={data} revision={revision} save={save} busy={busy} />}
        {view === 3 && <Sales summary={data} save={save} busy={busy} />}
        {view === 4 && <Reports summary={data} revision={revision} save={save} busy={busy} />}
      </main>
    </div>
  )
}
