import type { Access, CollectionConfig, Field } from 'payload'

const deny = () => false
const staff: Access = ({ req }) => req.user?.collection === 'users'
const appOnly: Access = ({ req }) => Boolean(req.user?.collection === 'users' && req.context.pos === true)
const privateRecords = { read: appOnly, create: appOnly, update: deny, delete: deny }
const nik = (name: string): Field => ({
  name, type: 'text', required: true, validate: (v: unknown) => (typeof v === 'string' && /^\d{16}$/.test(v)) || 'Masukkan 16 digit.',
})

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { hidden: true },
  auth: { loginWithUsername: { allowEmailLogin: false, requireEmail: false }, tokenExpiration: 28800, maxLoginAttempts: 5, lockTime: 900000 },
  access: { admin: deny, create: deny, read: staff, update: deny, delete: deny },
  fields: [],
}

export const Households: CollectionConfig = {
  slug: 'households',
  admin: { hidden: true },
  access: privateRecords,
  fields: [
    { name: 'sequence', type: 'number', required: true, unique: true },
    { ...nik('kk'), unique: true } as Field,
    { ...nik('nik'), unique: true } as Field,
    { name: 'name', type: 'text', required: true, maxLength: 140 },
    { name: 'address', type: 'textarea', required: true, maxLength: 600 },
    { name: 'members', type: 'array', required: true, minRows: 1, maxRows: 30, fields: [
      { name: 'name', type: 'text', required: true, maxLength: 140 }, nik('nik'),
    ] },
    { name: 'ktpPhoto', type: 'textarea', required: true, maxLength: 1000000 },
    { name: 'kkPhoto', type: 'textarea', required: true, maxLength: 1000000 },
    { name: 'stock', type: 'number', required: true, min: 0 },
  ],
}

// An append-only register: the unique next sequence serializes sales, counts,
// and shift closures at the database boundary, even across server instances.
export const Register: CollectionConfig = {
  slug: 'pos-register',
  admin: { hidden: true },
  access: privateRecords,
  fields: [
    { name: 'sequence', type: 'number', required: true, unique: true },
    { name: 'kind', type: 'select', required: true, index: true, options: ['stock', 'sale', 'close'] },
    { name: 'day', type: 'text', required: true, index: true },
    { name: 'stock', type: 'number', required: true, min: 0 },
    { name: 'household', type: 'relationship', relationTo: 'households' },
    { name: 'weekKey', type: 'text', unique: true },
    { name: 'buyer', type: 'text' },
    { name: 'amount', type: 'number', min: 0 },
    { name: 'count', type: 'number', min: 0 },
    { name: 'note', type: 'textarea', maxLength: 400 },
  ],
}
