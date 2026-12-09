// Checks a sign-in from Google, Apple or Facebook and returns who it is.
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

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
const text = (b: Uint8Array) => new TextDecoder().decode(b)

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

// ---- Apple: a signed ID token (JWT) from Sign in with Apple JS ----

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let appleKeys: { at: number; keys: Jwk[] } | null = null

async function appleKey(kid: string): Promise<Jwk | undefined> {
  // Apple rotates its keys now and then; refetch when a token names one we haven't seen.
  if (!appleKeys || Date.now() - appleKeys.at > 3_600_000 || !appleKeys.keys.some((k) => k.kid === kid)) {
    const r = await getJson<{ keys?: Jwk[] }>('https://appleid.apple.com/auth/keys')
    if (r.ok && r.data.keys) appleKeys = { at: Date.now(), keys: r.data.keys }
  }
  return appleKeys?.keys.find((k) => k.kid === kid)
}

async function sha256hex(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export async function verifyApple(idToken: string, clientId: string, nonce: string, nameHint: string): Promise<SocialProfile> {
  const bad = () => new SocialError('Apple sign-in didn’t go through. Please try again.')
  const parts = idToken.split('.')
  if (parts.length !== 3) throw bad()
  let header: { kid?: string; alg?: string }
  let claims: { iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean | string; nonce?: string }
  try { header = JSON.parse(text(b64url(parts[0]))); claims = JSON.parse(text(b64url(parts[1]))) } catch { throw bad() }
  if (header.alg !== 'RS256' || !header.kid) throw bad()
  const jwk = await appleKey(header.kid)
  if (!jwk) throw bad()
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!ok) throw bad()
  if (claims.iss !== 'https://appleid.apple.com' || claims.aud !== clientId) throw new SocialError('That Apple sign-in was meant for a different app.')
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new SocialError('That Apple sign-in has expired. Please try again.')
  // The app makes a fresh random nonce for each sign-in, so an old token can't be replayed.
  if (!nonce || (claims.nonce !== nonce && claims.nonce !== await sha256hex(nonce))) throw bad()
  if (!claims.sub) throw bad()
  const email = claims.email?.toLowerCase() || null
  return {
    provider: 'apple', subject: claims.sub, email,
    emailVerified: Boolean(email) && String(claims.email_verified) === 'true',
    // Apple shares the name only on the very first sign-in, and only with the app, so the app passes it on.
    name: nameHint.trim().slice(0, 80), picture: null,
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
