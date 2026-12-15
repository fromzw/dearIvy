import type { SpotifyLink } from '../data/authApi'

/**
 * Linking a Spotify account with OAuth 2.0 Authorization Code + PKCE. PKCE needs no client secret, so
 * it runs entirely in the browser. It needs the Client ID of an app registered at
 * developer.spotify.com, with this page's address (e.g. https://dearivy.site/ and
 * http://127.0.0.1:5173/) added as Redirect URIs.
 *
 * Once linked, DearIvy reads the student's Spotify profile and playlists; picking a playlist plays
 * it in the Spotify embed player, which works with free accounts.
 */
// The DearIvy app's Client ID. It is public by design (PKCE has no secret); VITE_SPOTIFY_CLIENT_ID overrides it.
export const SPOTIFY_CLIENT_ID = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim() || 'b8e514ad9df24937b41fc61803b09988'
// streaming and the playback scopes let DearIvy play full songs itself (Web Playback SDK, Spotify Premium).
export const SCOPES = 'playlist-read-private playlist-read-collaborative user-read-private user-read-email streaming user-modify-playback-state user-read-playback-state'
const PENDING = 'dearivy.spotify.pending'

// Spotify no longer accepts "localhost" as a redirect address, only the loopback IP, and the desktop
// app's own address can't be registered at all. Any other address must be HTTPS, so a dev server
// opened from another computer on the network (http://192.168.x.x:5173) can't be used either.
export type SpotifyAvailability = 'ready' | 'no-client-id' | 'desktop' | 'localhost' | 'insecure'
export function spotifyAvailability(): SpotifyAvailability {
  if (!/^https?:$/.test(location.protocol) || location.hostname === 'tauri.localhost') return 'desktop'
  if (!SPOTIFY_CLIENT_ID) return 'no-client-id'
  if (location.hostname === 'localhost') return 'localhost'
  const loopback = location.hostname === '127.0.0.1' || location.hostname === '[::1]'
  return location.protocol === 'http:' && !loopback ? 'insecure' : 'ready'
}

export const redirectUri = () => `${location.origin}${location.pathname.replace(/index\.html$/, '')}`

/** A picture at least `min` px wide when Spotify has one, else the largest it has. */
const pick = (imgs: { url: string; width: number | null }[] | null | undefined, min: number) => {
  const xs = [...(imgs ?? [])].sort((a, b) => (a.width ?? 640) - (b.width ?? 640))
  return (xs.find((x) => (x.width ?? 640) >= min) ?? xs[xs.length - 1])?.url ?? null
}

const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)))

/** Sends the browser to Spotify's consent page. It comes back to this page with ?code=…&state=… */
export async function startSpotifyLink(userId: string): Promise<void> {
  const verifier = random(48)
  const state = random(16)
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, userId, redirect: redirectUri() }))
  const q = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: challenge, state,
  })
  location.assign(`https://accounts.spotify.com/authorize?${q}`)
}

/** True when this page load is Spotify sending the student back. */
export function isSpotifyReturn(): boolean {
  const p = new URLSearchParams(location.search)
  return !!sessionStorage.getItem(PENDING) && p.has('state') && (p.has('code') || p.has('error'))
}

async function token(body: Record<string, string>) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...body }),
  })
  if (!r.ok) throw new Error('Spotify didn’t accept the sign-in. Please try connecting again.')
  return r.json() as Promise<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>
}

async function api<T>(path: string, accessToken: string): Promise<T> {
  const r = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (r.status === 403) throw new Error('Spotify refused access. While the DearIvy Spotify app is in development mode, your Spotify account must be added to its user list.')
  if (!r.ok) throw new Error('Spotify could not be reached. Please try again.')
  return r.json() as Promise<T>
}

interface Me { id: string; display_name: string | null; images?: { url: string; width: number | null }[] }

/** Finishes the link after Spotify's redirect, then removes the code from the address bar. */
export async function finishSpotifyLink(): Promise<{ userId: string; link: SpotifyLink }> {
  const p = new URLSearchParams(location.search)
  const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? '{}') as { verifier?: string; state?: string; userId?: string; redirect?: string }
  sessionStorage.removeItem(PENDING)
  history.replaceState(null, '', location.pathname)
  if (p.get('error')) throw new Error(p.get('error') === 'access_denied' ? 'Spotify wasn’t connected because access was declined.' : 'Spotify couldn’t complete the sign-in.')
  if (!pending.state || p.get('state') !== pending.state || !pending.verifier || !pending.userId) throw new Error('That Spotify sign-in had expired. Please try connecting again.')
  const t = await token({ grant_type: 'authorization_code', code: p.get('code')!, redirect_uri: pending.redirect!, code_verifier: pending.verifier })
  const me = await api<Me>('/me', t.access_token)
  return {
    userId: pending.userId,
    link: {
      id: me.id, name: me.display_name || me.id, image: pick(me.images, 64), accessToken: t.access_token, refreshToken: t.refresh_token ?? '',
      expiresAt: Date.now() + t.expires_in * 1000, connectedAt: new Date().toISOString(), scopes: t.scope ?? SCOPES,
    },
  }
}

/** Returns the link with a usable access token, refreshing it if it is about to expire. */
export async function freshLink(link: SpotifyLink): Promise<SpotifyLink> {
  if (link.expiresAt - Date.now() > 60_000) return link
  if (!link.refreshToken) throw new Error('Your Spotify sign-in has expired. Please reconnect.')
  const t = await token({ grant_type: 'refresh_token', refresh_token: link.refreshToken })
  return { ...link, accessToken: t.access_token, refreshToken: t.refresh_token ?? link.refreshToken, expiresAt: Date.now() + t.expires_in * 1000, scopes: t.scope ?? link.scopes }
}

export interface SpotifyPlaylist { id: string; name: string; image: string | null; url: string; count: number | null; owner: string }

interface RawPlaylist {
  id: string; name: string; images?: { url: string; width: number | null }[] | null; external_urls: { spotify: string }
  items?: { total: number }; tracks?: { total: number }; owner?: { display_name?: string }
}

/** The student's own and followed playlists (GET /me/playlists). */
export async function myPlaylists(accessToken: string): Promise<SpotifyPlaylist[]> {
  const r = await api<{ items: (RawPlaylist | null)[] }>('/me/playlists?limit=50', accessToken)
  return r.items.filter((x): x is RawPlaylist => !!x).map((x) => ({
    id: x.id, name: x.name, url: x.external_urls.spotify, owner: x.owner?.display_name ?? '',
    image: pick(x.images, 120),
    count: x.items?.total ?? x.tracks?.total ?? null,
  }))
}

/** Whether the student allowed full playback when they linked (links made earlier need a reconnect). */
export const canStream = (link: SpotifyLink | null) => !!link?.scopes?.split(' ').includes('streaming')

/** spotify:playlist:… from an open.spotify.com link. */
export function spotifyUri(url: string): string | null {
  const m = url.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist|episode|show)\/([A-Za-z0-9]{10,40})/)
  return m ? `spotify:${m[1]}:${m[2]}` : url.match(/^spotify:[a-z]+:[A-Za-z0-9]{10,40}$/) ? url : null
}
