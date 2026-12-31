import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './styles.css'

const siteURL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(siteURL),
  title: 'Geritan LPG — Point of Sale',
  description: 'Sistem kasir, stok, dan penjualan LPG 3 kg Pangkalan Geritan.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-white text-zinc-950 antialiased">{children}</body>
    </html>
  )
}
