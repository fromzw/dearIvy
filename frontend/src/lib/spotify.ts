/**
 * Spotify through its public embed player: no Premium, no developer keys and no sign-in inside
 * DearIvy. Paste any playlist, album, track, artist or podcast link. Spotify plays full songs when
 * you are signed in to Spotify in the same browser, and 30-second previews when you are not.
 */
const KINDS = ['playlist', 'album', 'track', 'artist', 'episode', 'show'] as const

export function spotifyEmbed(link: string | null): string | null {
  if (!link) return null
  const s = link.trim()
  const uri = s.match(/^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]{10,40})$/)
  if (uri) return `https://open.spotify.com/embed/${uri[1]}/${uri[2]}?theme=0`
  try {
    const u = new URL(s)
    if (u.hostname !== 'open.spotify.com') return null
    const parts = u.pathname.split('/').filter(Boolean).filter((p) => !p.startsWith('intl-') && p !== 'embed')
    const [kind, id] = parts
    if (!KINDS.includes(kind as (typeof KINDS)[number]) || !/^[A-Za-z0-9]{10,40}$/.test(id ?? '')) return null
    return `https://open.spotify.com/embed/${kind}/${id}?theme=0`
  } catch { return null }
}
