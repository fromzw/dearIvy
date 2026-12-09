// Checks a sign-in from Google or Facebook and returns who it is.
// The app signs the student in with the provider in a pop-up and sends what the provider gave it
// (an access token or an ID token). Nothing from the app is trusted as it is: each token is checked
// with the provider, including that it was issued to DearIvy and not to some other app.
// This file has no request handlers, so Cloudflare Pages does not turn it into a route.

import { FACEBOOK_GRAPH, type Provider } from '../../src/data/providers'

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

// ---- Facebook: a user access token from the Facebook SDK ----

export async function verifyFacebook(accessToken: string, appId: string): Promise<SocialProfile> {
  const t = encodeURIComponent(accessToken)
  const G = `https://graph.facebook.com/${FACEBOOK_GRAPH}`
  // Asking for /app with the token says which app it was issued to.
  const app = await getJson<{ id?: string }>(`${G}/app?access_token=${t}`)
  if (!app.ok || !app.data.id) throw new SocialError('Facebook sign-in didn’t go through. Please try again.')
  if (app.data.id !== appId) throw new SocialError('That Facebook sign-in was meant for a different app.')
  const me = await getJson<{ id?: string; name?: string; email?: string; picture?: { data?: { url?: string; is_silhouette?: boolean } } }>(
    `${G}/me?fields=id,name,email,picture.width(320).height(320)&access_token=${t}`)
  if (!me.ok || !me.data.id) throw new SocialError('Facebook sign-in didn’t go through. Please try again.')
  const pic = me.data.picture?.data
  return {
    provider: 'facebook', subject: me.data.id, email: me.data.email?.toLowerCase() || null,
    // Facebook doesn't say whether the person has confirmed their email, so it is never used to
    // join an existing DearIvy account on its own. The student logs in first and connects Facebook instead.
    emailVerified: false,
    name: me.data.name ?? '', picture: pic?.url && !pic.is_silhouette ? pic.url : null,
  }
}
