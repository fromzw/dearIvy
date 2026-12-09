// Checks a sign-in from Google and returns who it is.
// The app signs the student in with the provider in a pop-up and sends what the provider gave it
// (an access token or an ID token). Nothing from the app is trusted as it is: each token is checked
// with the provider, including that it was issued to DearIvy and not to some other app.
// This file has no request handlers, so Cloudflare Pages does not turn it into a route.

import type { Provider } from '../../src/data/providers'

export interface SocialProfile {
  provider: Provider
  subject: string // the provider's id for the person; never changes
  email: string | null
  emailVerified: boolean // the provider vouches that the person owns this email
  name: string
  picture: string | null
}

export class SocialError extends Error {}

async function getJson<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; data: T }> {
  let r: Response
  try { r = await fetch(url, init) } catch { throw new SocialError('DearIvy couldn’t reach the sign-in service. Please try again.') }
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as T }
}

// ---- Google: an OAuth access token from Google Identity Services ----

export async function verifyGoogle(accessToken: string, clientId: string): Promise<SocialProfile> {
  const t = encodeURIComponent(accessToken)
  const info = await getJson<{ aud?: string; azp?: string; sub?: string; email?: string; email_verified?: string | boolean; expires_in?: string | number }>(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${t}`)
  if (!info.ok || !info.data.sub) throw new SocialError('Google sign-in didn’t go through. Please try again.')
  // The token must have been given to DearIvy's own client, or another app could pass on its users' tokens.
  if (info.data.aud !== clientId && info.data.azp !== clientId) throw new SocialError('That Google sign-in was meant for a different app.')
  const me = await getJson<{ sub?: string; name?: string; picture?: string; email?: string; email_verified?: boolean }>(
    'https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } })
  if (me.data.sub && me.data.sub !== info.data.sub) throw new SocialError('Google sign-in didn’t go through. Please try again.')
  const email = (me.data.email ?? info.data.email ?? '').toLowerCase() || null
  return {
    provider: 'google', subject: info.data.sub, email,
    emailVerified: Boolean(email) && String(me.data.email_verified ?? info.data.email_verified) === 'true',
    name: me.data.name ?? '', picture: me.data.picture ?? null,
  }
}
