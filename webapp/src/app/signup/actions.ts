'use server'

import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'

const BETA_INVITE_CODE = process.env.BETA_INVITE_CODE || ''

export async function signupWithInviteCode(
  email: string,
  password: string,
  inviteCode: string,
  firstName?: string,
): Promise<{ error?: string }> {
  if (inviteCode.trim().toUpperCase() !== BETA_INVITE_CODE) {
    return { error: 'Invalid invite code. You need a valid invite code to create an account during the beta.' }
  }

  const headersList = await headers()
  const origin = headersList.get('origin') || headersList.get('referer')?.replace(/\/signup.*/, '') || ''

  const supabase = await createClient()
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: {
        ...(firstName ? { first_name: firstName } : {}),
      },
    },
  })

  if (error) {
    return { error: error.message }
  }

  return {}
}
