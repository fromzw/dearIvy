// Signing in with Google. Google's script opens its sign-in pop-up and hands back a token, which goes
// to DearIvy's server to be checked (functions/lib/social.ts). The script is loaded when the button
// appears, because browsers block pop-ups that open late.
import { type Provider, type ProviderIds } from '../data/providers'
import { googleSignInToken, preloadGoogleScript } from './googleClassroom'

/** What the server needs to check one sign-in. */
export interface SocialCredential { provider: Provider; token: string }

/** Google sign-in needs a web page Google knows (dearivy.site), so the desktop app uses passwords. */
export const socialAvailable = () => /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost'

/** Loads the scripts for the providers that are switched on, so a click can open the pop-up straight away. */
export function preloadSocial(ids: ProviderIds) {
  if (!socialAvailable()) return
  if (ids.google) preloadGoogleScript()
}

/** Opens the provider's sign-in pop-up. Must run from a click. */
export async function socialCredential(provider: Provider, ids: ProviderIds): Promise<SocialCredential> {
  const id = ids[provider]
  if (!id) throw new Error('That sign-in option isn’t switched on yet.')
  return { provider, token: await googleSignInToken(id) }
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
