// Signing in with Google, Apple or Facebook. Each provider's own script opens its sign-in pop-up and
// hands back a token, which goes to DearIvy's server to be checked (functions/lib/social.ts).
// The scripts are loaded when the buttons appear, because browsers block pop-ups that open late.
import { FACEBOOK_GRAPH, type Provider, type ProviderIds } from '../data/providers'
import { googleSignInToken, preloadGoogleScript } from './googleClassroom'

/** What the server needs to check one sign-in. */
export interface SocialCredential { provider: Provider; token: string; nonce?: string; name?: string }

/** Social sign-in needs a web page the providers know (dearivy.site), so the desktop app uses passwords. */
export const socialAvailable = () => /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost'

function loadScript(src: string, ready: () => boolean): Promise<void> {
  return new Promise((res, rej) => {
    if (ready()) { res(); return }
    const s = Object.assign(document.createElement('script'), { src, async: true, crossOrigin: 'anonymous' })
    s.onload = () => (ready() ? res() : rej(new Error('Sign-in could not load.')))
    s.onerror = () => { s.remove(); rej(new Error('Sign-in could not load. Check your connection, or turn off a blocker for this site.')) }
    document.head.appendChild(s)
  })
}

// ---- Apple ----

interface AppleSignInResult { authorization: { id_token: string }; user?: { name?: { firstName?: string; lastName?: string }; email?: string } }
interface AppleId { auth: { init: (c: Record<string, unknown>) => void; signIn: () => Promise<AppleSignInResult> } }
declare global { interface Window { AppleID?: AppleId; FB?: Fb; fbAsyncInit?: () => void } }

let apple: Promise<void> | null = null
const loadApple = () => (apple ??= loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js', () => Boolean(window.AppleID))
  .catch((e) => { apple = null; throw e }))

async function appleCredential(clientId: string): Promise<SocialCredential> {
  await loadApple()
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('')
  // The redirect address must be listed under the Services ID's Return URLs, even though the pop-up never uses it.
  window.AppleID!.auth.init({ clientId, scope: 'name email', redirectURI: `${location.origin}/`, usePopup: true, nonce, state: nonce })
  try {
    const r = await window.AppleID!.auth.signIn()
    const name = [r.user?.name?.firstName, r.user?.name?.lastName].filter(Boolean).join(' ')
    return { provider: 'apple', token: r.authorization.id_token, nonce, name }
  } catch (e) {
    const code = (e as { error?: string }).error
    throw new Error(code === 'popup_closed_by_user' || code === 'user_cancelled_authorize' ? 'The Apple window was closed before signing in finished.'
      : code === 'popup_blocked_by_browser' ? 'Your browser blocked the Apple sign-in window. Allow pop-ups for this site and try again.'
        : 'Apple couldn’t complete the sign-in.')
  }
}

// ---- Facebook ----

interface FbAuth { authResponse?: { accessToken: string } | null; status: string }
interface Fb { init: (c: Record<string, unknown>) => void; login: (cb: (r: FbAuth) => void, o: { scope: string; auth_type?: string }) => void }

let fb: Promise<void> | null = null
let fbApp = ''
const loadFacebook = (appId: string) => (fb ??= loadScript('https://connect.facebook.net/en_US/sdk.js', () => Boolean(window.FB))
  .then(() => { if (fbApp !== appId) { window.FB!.init({ appId, version: FACEBOOK_GRAPH, cookie: false, xfbml: false, status: false }); fbApp = appId } })
  .catch((e) => { fb = null; throw e }))

async function facebookCredential(appId: string): Promise<SocialCredential> {
  await loadFacebook(appId)
  const r = await new Promise<FbAuth>((res) => window.FB!.login(res, { scope: 'public_profile,email', auth_type: 'rerequest' }))
  if (!r.authResponse?.accessToken) throw new Error('Facebook sign-in was cancelled.')
  return { provider: 'facebook', token: r.authResponse.accessToken }
}

// ---- All three ----

/** Loads the scripts for the providers that are switched on, so a click can open the pop-up straight away. */
export function preloadSocial(ids: ProviderIds) {
  if (!socialAvailable()) return
  if (ids.google) preloadGoogleScript()
  if (ids.apple) void loadApple().catch(() => {})
  if (ids.facebook) void loadFacebook(ids.facebook).catch(() => {})
}

/** Opens the provider's sign-in pop-up. Must run from a click. */
export async function socialCredential(provider: Provider, ids: ProviderIds): Promise<SocialCredential> {
  const id = ids[provider]
  if (!id) throw new Error('That sign-in option isn’t switched on yet.')
  if (provider === 'google') return { provider, token: await googleSignInToken(id) }
  if (provider === 'apple') return appleCredential(id)
  return facebookCredential(id)
}

/** Turns the provider's profile picture into a small square photo, when the picture can be read. */
export async function pictureToPhoto(url: string | null, square: (f: File) => Promise<string>): Promise<string | null> {
  if (!url) return null
  try {
    const r = await fetch(url, { mode: 'cors' })
    if (!r.ok) return null
    const blob = await r.blob()
    return await square(new File([blob], 'photo', { type: blob.type || 'image/jpeg' }))
  } catch { return null }
}
