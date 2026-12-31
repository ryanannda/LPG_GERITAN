import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server'

export class InvalidCredentialsError extends Error {}

export const appAuth = {
  async login(username: string, password: string) {
    const admin = createSupabaseAdminClient()
    const { data: account, error: accountError } = await admin
      .from('pos_accounts')
      .select('email')
      .eq('username', username.trim().toLowerCase())
      .eq('active', true)
      .maybeSingle()

    if (accountError) throw accountError
    if (!account) throw new InvalidCredentialsError()

    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.signInWithPassword({
      email: account.email,
      password,
    })

    if (error) {
      if (error.status && error.status >= 500) throw error
      throw new InvalidCredentialsError()
    }
  },

  async logout() {
    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  },

  async current() {
    const supabase = await createSupabaseServerClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null

    const { data: account, error } = await supabase
      .from('pos_accounts')
      .select('id')
      .eq('id', user.id)
      .eq('active', true)
      .maybeSingle()

    if (error) throw error
    return account ? { id: user.id } : null
  },
}
