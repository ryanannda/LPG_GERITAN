import { appAuth, InvalidCredentialsError } from '@/lib/app-auth'
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  SupabaseConfigurationError,
} from '@/lib/supabase/server'
import { dayKey, getMonday, dateLabel, rangeStart, type Member } from '@/lib/pos-shared'

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (value: unknown, status = 200) => Response.json(value, { status, headers })

class PosError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

function error(e: unknown) {
  if (e instanceof PosError) return json({ error: e.message }, e.status)
  if (e instanceof SupabaseConfigurationError)
    return json({ error: 'Supabase belum dikonfigurasi untuk aplikasi ini.' }, 503)
  return json({ error: 'Layanan belum dapat memproses permintaan. Coba lagi.' }, 503)
}

type HouseholdRow = {
  id: string
  sequence: number
  kk: string
  nik: string
  name: string
  address: string
  members: Member[]
  stock: number
  created_at: string
}

type RegisterRow = {
  id: string
  kind: 'stock' | 'sale' | 'close'
  day: string
  stock: number
  created_at: string
  buyer: string | null
  amount: number | null
  count: number | null
  note: string | null
  sequence: number
  household_id: string | null
  week_key: string | null
}

type RegisterInsert = {
  kind: 'stock' | 'sale' | 'close'
  stock: number
  household_id?: string
  week_key?: string
  buyer?: string
  amount?: number
  count?: number
  note?: string
}

const householdFields = 'id,sequence,kk,nik,name,address,members,stock,created_at'
const entryFields =
  'id,kind,day,stock,created_at,buyer,amount,count,note,sequence,household_id,week_key'
const nikOK = (value: string) => /^\d{16}$/.test(value)
const uuidOK = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim().length <= max ? value.trim() : ''
const int = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
function familyMembers(value: unknown, ownerNik: string): Member[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 30)
    throw new PosError('Daftar anggota keluarga harus berisi 1–30 orang.')
  const members: Member[] = value.map((value) => {
    const member =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
    return { name: text(member.name, 140), nik: text(member.nik, 16) }
  })
  const niks = members.map((member) => member.nik)
  if (
    members.some((member) => !member.name || !nikOK(member.nik)) ||
    new Set(niks).size !== niks.length ||
    !niks.includes(ownerNik)
  ) {
    throw new PosError('NIK anggota harus unik, 16 digit, dan mencakup pemilik KTP.')
  }
  return members
}
const quotaMessage = (day: string) =>
  `KK ini sudah membeli minggu ini. Seluruh anggota keluarga dapat membeli lagi mulai Senin, ${dateLabel(getMonday(day, true))} (WIB).`

async function scope() {
  const user = await appAuth.current()
  if (!user) throw new PosError('Silakan masuk terlebih dahulu.', 401)
  return {
    supabase: await createSupabaseServerClient(),
    admin: createSupabaseAdminClient(),
  }
}

type Scope = Awaited<ReturnType<typeof scope>>

function mapFamily(row: HouseholdRow) {
  return {
    id: row.id,
    kk: row.kk,
    nik: row.nik,
    name: row.name,
    address: row.address,
    members: row.members,
    stock: row.stock,
    createdAt: row.created_at,
  }
}

function mapEntry(row: RegisterRow) {
  return {
    id: row.id,
    kind: row.kind,
    day: row.day,
    stock: row.stock,
    createdAt: row.created_at,
    buyer: row.buyer,
    amount: row.amount,
    count: row.count,
    note: row.note,
  }
}

async function latest({ supabase }: Scope) {
  const { data, error } = await supabase
    .from('pos_register')
    .select(entryFields)
    .order('sequence', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as RegisterRow | null
}

async function closeFor({ supabase }: Scope, day: string) {
  const { data, error } = await supabase
    .from('pos_register')
    .select(entryFields)
    .eq('kind', 'close')
    .eq('day', day)
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as RegisterRow | null
}

async function salesFor(
  { supabase }: Scope,
  period: { day?: string; start?: string; end?: string; startAt?: string },
) {
  let amount = 0
  let count = 0

  for (let page = 0; ; page++) {
    let query = supabase.from('pos_register').select('amount').eq('kind', 'sale')
    if (period.day) query = query.eq('day', period.day)
    if (period.start) query = query.gte('day', period.start)
    if (period.end) query = query.lte('day', period.end)
    if (period.startAt) query = query.gte('created_at', period.startAt)

    const { data, error } = await query
      .order('sequence', { ascending: true })
      .range(page * 250, page * 250 + 249)
    if (error) throw error

    for (const row of data ?? []) amount += row.amount ?? 0
    count += data?.length ?? 0
    if (!data || data.length < 250) return { amount, count }
  }
}

async function findBuyer({ supabase }: Scope, nik: string) {
  if (!nikOK(nik)) throw new PosError('NIK harus terdiri dari 16 digit.')

  const { data: member, error: memberError } = await supabase
    .from('household_member_index')
    .select('name,household_id')
    .eq('nik', nik)
    .maybeSingle()
  if (memberError) throw memberError
  if (!member) throw new PosError('NIK belum terdaftar. Tambahkan pelanggan terlebih dahulu.', 404)

  const { data: row, error: householdError } = await supabase
    .from('households')
    .select(householdFields)
    .eq('id', member.household_id)
    .maybeSingle()
  if (householdError) throw householdError
  if (!row) throw new PosError('Data KK tidak ditemukan. Periksa data pelanggan.', 404)

  return { family: mapFamily(row as HouseholdRow), name: member.name }
}

async function used({ supabase }: Scope, key: string) {
  const { count, error } = await supabase
    .from('pos_register')
    .select('sequence', { count: 'exact', head: true })
    .eq('week_key', key)
  if (error) throw error
  return (count ?? 0) > 0
}

export async function GET(req: Request) {
  try {
    const s = await scope()
    const { supabase } = s
    const q = new URL(req.url).searchParams
    const view = q.get('view')
    const day = dayKey()
    const page = Math.max(1, Math.min(100000, Math.floor(Number(q.get('page'))) || 1))

    if (view === 'families') {
      const term = text(q.get('q'), 100)
      const { data, error } = await supabase.rpc('pos_search_households', {
        search_term: term || null,
        page_number: page,
      })
      if (error) throw error
      const result = data?.[0] as { docs?: HouseholdRow[]; total_pages?: number } | undefined
      return json({
        docs: (result?.docs ?? []).map(mapFamily),
        totalPages: result?.total_pages ?? 1,
      })
    }

    if (view === 'photo') {
      const id = text(q.get('id'), 80)
      const part = q.get('part')
      if (
        !id ||
        !/^[\w-]+$/.test(id) ||
        (part !== 'ktp' && part !== 'kk') ||
        req.headers.get('sec-fetch-site') === 'cross-site'
      ) {
        throw new PosError('Dokumen tidak ditemukan.', 404)
      }

      const { data, error } = await supabase
        .from('households')
        .select('ktp_photo,kk_photo')
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      const photo = part === 'ktp' ? data?.ktp_photo : data?.kk_photo
      if (!photo) throw new PosError('Dokumen tidak ditemukan.', 404)
      return new Response(new Uint8Array(Buffer.from(photo, 'base64')), {
        headers: {
          ...headers,
          'Content-Type': 'image/jpeg',
          'Cross-Origin-Resource-Policy': 'same-origin',
        },
      })
    }

    if (view === 'stock') {
      const { data, error, count } = await supabase
        .from('pos_register')
        .select(entryFields, { count: 'exact' })
        .neq('kind', 'close')
        .order('sequence', { ascending: false })
        .range((page - 1) * 12, page * 12 - 1)
      if (error) throw error
      return json({
        docs: (data ?? []).map((row) => mapEntry(row as RegisterRow)),
        totalPages: Math.max(1, Math.ceil((count ?? 0) / 12)),
      })
    }

    if (view === 'report') {
      const requestedPeriod = q.has('period') ? Number(q.get('period')) : 1
      const period =
        Number.isInteger(requestedPeriod) && requestedPeriod >= 0 && requestedPeriod <= 5
          ? requestedPeriod
          : 1
      const oneDay = period === 0
      const start = oneDay ? day : rangeStart(day, period - 1)
      const startAt = new Date(`${day}T00:01:00+07:00`).toISOString()
      let rowsQuery = supabase
        .from('pos_register')
        .select(entryFields, { count: 'exact' })
        .in('kind', ['close', 'sale'])
        .order('sequence', { ascending: false })
        .range((page - 1) * 12, page * 12 - 1)
      if (oneDay) rowsQuery = rowsQuery.eq('day', day).gte('created_at', startAt)
      else rowsQuery = rowsQuery.gte('day', start).lte('day', day)
      const [totals, rows] = await Promise.all([
        salesFor(s, oneDay ? { day, startAt } : { start, end: day }),
        rowsQuery,
      ])
      if (rows.error) throw rows.error
      return json({
        sales: totals.count,
        amount: totals.amount,
        entries: (rows.data ?? []).map((row) => mapEntry(row as RegisterRow)),
        totalPages: Math.max(1, Math.ceil((rows.count ?? 0) / 12)),
      })
    }

    const [last, families, close, today, recent] = await Promise.all([
      latest(s),
      supabase.from('households').select('id', { count: 'exact', head: true }),
      closeFor(s, day),
      salesFor(s, { day }),
      supabase
        .from('pos_register')
        .select(entryFields)
        .eq('kind', 'sale')
        .order('sequence', { ascending: false })
        .limit(6),
    ])
    if (families.error) throw families.error
    if (recent.error) throw recent.error
    return json({
      day,
      stock: last?.stock ?? 0,
      families: families.count ?? 0,
      closed: !!close,
      todayCount: today.count,
      todayAmount: today.amount,
      recent: (recent.data ?? []).map((row) => mapEntry(row as RegisterRow)),
      sequence: last?.sequence ?? 0,
    })
  } catch (e) {
    return error(e)
  }
}

function photo(value: unknown) {
  if (
    typeof value !== 'string' ||
    value.length > 1000000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) {
    throw new PosError('Unggah foto KTP dan KK yang valid.')
  }
  const bytes = Buffer.from(value, 'base64')
  if (
    bytes.length < 100 ||
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes[2] !== 255 ||
    bytes.at(-2) !== 255 ||
    bytes.at(-1) !== 217
  ) {
    throw new PosError('Foto dokumen tidak dapat dibaca.')
  }
  return value
}

export async function POST(req: Request) {
  try {
    if (
      req.headers.get('sec-fetch-site') === 'cross-site' ||
      !req.headers.get('content-type')?.startsWith('application/json')
    ) {
      throw new PosError('Permintaan tidak diizinkan.', 403)
    }

    const reader = req.body?.getReader()
    if (!reader) throw new PosError('Permintaan kosong.')
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 2100000) {
        await reader.cancel()
        throw new PosError('Ukuran unggahan terlalu besar.', 413)
      }
      chunks.push(chunk.value)
    }

    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error('Invalid body')
      body = parsed as Record<string, unknown>
    } catch {
      throw new PosError('Format data tidak valid.')
    }

    if (body.action === 'login') {
      const username = text(body.username, 100)
      if (
        !username ||
        typeof body.password !== 'string' ||
        !body.password ||
        body.password.length > 200
      ) {
        throw new PosError('Masukkan username dan kata sandi.')
      }
      try {
        await appAuth.login(username, body.password)
      } catch (e) {
        if (e instanceof InvalidCredentialsError) {
          throw new PosError('Username atau kata sandi salah, atau akun dikunci sementara.', 401)
        }
        throw e
      }
      return json({ ok: true })
    }

    if (body.action === 'logout') {
      await appAuth.logout()
      return json({ ok: true })
    }

    const s = await scope()
    const { supabase } = s

    if (body.action === 'lookup') {
      const day = dayKey()
      const { family, name } = await findBuyer(s, text(body.nik, 16))
      const locked = await used(s, `${family.kk}:${getMonday(day)}`)
      return json({ name, locked, message: locked ? quotaMessage(day) : '' })
    }

    if (body.action === 'family-update') {
      const id = text(body.id, 36)
      const nik = text(body.nik, 16)
      const kk = text(body.kk, 16)
      const name = text(body.name, 140)
      const address = text(body.address, 600)
      if (!uuidOK(id)) throw new PosError('ID pelanggan tidak valid.')
      if (!nikOK(nik) || !nikOK(kk) || !name || !address)
        throw new PosError('Periksa NIK, nomor KK, nama, dan alamat.')
      const members = familyMembers(body.members, nik)
      const ktpPhoto =
        body.ktpPhoto === undefined || body.ktpPhoto === '' ? null : photo(body.ktpPhoto)
      const kkPhoto = body.kkPhoto === undefined || body.kkPhoto === '' ? null : photo(body.kkPhoto)
      const niks = members.map((member) => member.nik)
      const [duplicateNik, duplicateKK, duplicateMember] = await Promise.all([
        s.admin.from('households').select('id').eq('nik', nik).neq('id', id).limit(1).maybeSingle(),
        s.admin.from('households').select('id').eq('kk', kk).neq('id', id).limit(1).maybeSingle(),
        s.admin
          .from('household_member_index')
          .select('nik')
          .in('nik', niks)
          .neq('household_id', id)
          .limit(1)
          .maybeSingle(),
      ])
      if (duplicateNik.error) throw duplicateNik.error
      if (duplicateKK.error) throw duplicateKK.error
      if (duplicateMember.error) throw duplicateMember.error
      if (duplicateNik.data || duplicateKK.data || duplicateMember.data)
        throw new PosError('NIK pemilik, nomor KK, atau NIK anggota sudah terdaftar.', 409)

      const { data: result, error: rpcError } = await s.admin.rpc('pos_update_household', {
        p_household_id: id,
        p_nik: nik,
        p_kk: kk,
        p_name: name,
        p_address: address,
        p_members: members,
        p_ktp_photo: ktpPhoto,
        p_kk_photo: kkPhoto,
      })
      if (rpcError) {
        if (rpcError.code === 'PGRST202')
          throw new PosError('Jalankan migrasi edit pelanggan di Supabase terlebih dahulu.', 503)
        if (rpcError.code === '23505')
          throw new PosError('NIK, nomor KK, atau NIK anggota baru saja digunakan.', 409)
        if (rpcError.code === '23514')
          throw new PosError('Perubahan pelanggan tidak cocok dengan riwayat penjualan.', 409)
        throw rpcError
      }
      const outcome = result as { ok?: unknown; error?: unknown; status?: unknown } | null
      if (outcome?.ok !== true) {
        throw new PosError(
          typeof outcome?.error === 'string' ? outcome.error : 'Data pelanggan tidak dapat diubah.',
          typeof outcome?.status === 'number' ? outcome.status : 409,
        )
      }
      return json({ ok: true })
    }

    if (body.action === 'family') {
      const nik = text(body.nik, 16)
      const kk = text(body.kk, 16)
      const name = text(body.name, 140)
      const address = text(body.address, 600)
      if (!nikOK(nik) || !nikOK(kk) || !name || !address) {
        throw new PosError('Periksa NIK, nomor KK, nama, alamat, dan daftar anggota.')
      }

      const members = familyMembers(body.members, nik)
      const niks = members.map((member) => member.nik)

      const ktpPhoto = photo(body.ktpPhoto)
      const kkPhoto = photo(body.kkPhoto)
      const [lastFamily, lastRegister, duplicateKK, duplicateMember] = await Promise.all([
        supabase
          .from('households')
          .select('sequence')
          .order('sequence', { ascending: false })
          .limit(1)
          .maybeSingle(),
        latest(s),
        supabase.from('households').select('id').eq('kk', kk).limit(1).maybeSingle(),
        supabase
          .from('household_member_index')
          .select('nik')
          .in('nik', niks)
          .limit(1)
          .maybeSingle(),
      ])
      if (lastFamily.error) throw lastFamily.error
      if (duplicateKK.error) throw duplicateKK.error
      if (duplicateMember.error) throw duplicateMember.error
      if (duplicateKK.data || duplicateMember.data)
        throw new PosError('Nomor KK atau salah satu NIK sudah terdaftar.', 409)

      const { error } = await s.admin.from('households').insert({
        sequence: (lastFamily.data?.sequence ?? 0) + 1,
        nik,
        kk,
        name,
        address,
        members,
        ktp_photo: ktpPhoto,
        kk_photo: kkPhoto,
        stock: lastRegister?.stock ?? 0,
      })
      if (error) {
        if (error.code === '23505')
          throw new PosError(
            'Nomor KK, NIK, atau data pelanggan baru saja berubah. Periksa lalu coba lagi.',
            409,
          )
        throw error
      }
      return json({ ok: true }, 201)
    }

    if (!['stock', 'sale', 'close'].includes(String(body.action)))
      throw new PosError('Tindakan tidak dikenal.')
    const last = await latest(s)
    const day = dayKey()
    const sequence = (last?.sequence ?? 0) + 1
    const stock = last?.stock ?? 0
    const closed = await closeFor(s, day)
    if (closed && body.action !== 'stock')
      throw new PosError('Shift hari ini sudah ditutup. Penjualan dapat dilanjutkan besok.', 409)

    async function append(data: RegisterInsert) {
      if (day !== dayKey())
        throw new PosError('Tanggal operasional telah berganti. Silakan coba lagi.', 409)
      const { error } = await s.admin.from('pos_register').insert({ ...data, day, sequence })
      if (error) {
        if (error.code === '23514')
          throw new PosError('Data KK baru saja berubah. Periksa pelanggan lalu coba lagi.', 409)
        if (data.week_key && error.code === '23505' && (await used(s, data.week_key)))
          throw new PosError(quotaMessage(day), 409)
        if ((await latest(s))?.sequence === last?.sequence) throw error
        throw new PosError('Stok atau status shift baru saja berubah. Periksa lalu coba lagi.', 409)
      }
    }

    if (body.action === 'stock') {
      if (!int(body.stock, 0, 1000000))
        throw new PosError('Masukkan total stok yang valid (0–1.000.000).')
      if (body.expected !== stock)
        throw new PosError('Stok berubah setelah halaman dibuka. Periksa stok terbaru.', 409)
      await append({ kind: 'stock', stock: body.stock, note: text(body.note, 400) })
    }

    if (body.action === 'sale') {
      const { family, name } = await findBuyer(s, text(body.nik, 16))
      const weekKey = `${family.kk}:${getMonday(day)}`
      if (await used(s, weekKey)) throw new PosError(quotaMessage(day), 409)
      if (stock < 1) throw new PosError('Stok habis. Perbarui stok terlebih dahulu.', 409)
      if (!int(body.amount, 1, 10000000)) throw new PosError('Masukkan harga jual yang valid.')
      await append({
        kind: 'sale',
        stock: stock - 1,
        buyer: name,
        amount: body.amount,
        household_id: family.id,
        week_key: weekKey,
      })
    }

    if (body.action === 'close') {
      const totals = await salesFor(s, { day })
      if (
        body.count !== totals.count ||
        body.amount !== totals.amount ||
        body.expected !== stock ||
        body.day !== day
      ) {
        throw new PosError('Rekap berubah. Tinjau angka terbaru sebelum menutup shift.', 409)
      }
      await append({
        kind: 'close',
        stock,
        count: totals.count,
        amount: totals.amount,
        note: text(body.note, 400),
      })
    }

    return json({ ok: true }, 201)
  } catch (e) {
    return error(e)
  }
}
