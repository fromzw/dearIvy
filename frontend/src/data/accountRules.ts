// Rules for account details, shared by the app (to explain problems as the student types)
// and the server (which checks everything again before saving).

export const MIN_AGE = 13
export const MIN_PASSWORD = 8
export const USERNAME_RULE = '3 to 20 letters, numbers, dots or underscores'

/** Whole years between a YYYY-MM-DD birthday and today. */
export function ageFrom(birthday: string, now = new Date()): number {
  const [y, m, d] = birthday.split('-').map(Number)
  let age = now.getFullYear() - y
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--
  return age
}

export function ageGroup(birthday: string): string {
  const a = ageFrom(birthday)
  return a < 18 ? 'Under 18' : a <= 24 ? '18 to 24' : a <= 34 ? '25 to 34' : '35 and over'
}

export const normEmail = (email: string) => email.trim().toLowerCase()
export const normUsername = (name: string) => name.trim().toLowerCase().replace(/^@/, '')

/** Checks the shape of a username. Whether it is taken is up to the server. */
export function usernameProblem(name: string): string | null {
  const u = normUsername(name)
  if (!/^[a-z0-9._]{3,20}$/.test(u)) return `Usernames are ${USERNAME_RULE}.`
  if (/^[._]|[._]$/.test(u)) return 'Usernames can’t start or end with a dot or underscore.'
  return null
}

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim()) && e.trim().length <= 254

export function nameProblem(name: string): string | null {
  if (!name.trim()) return 'Please enter your name.'
  if (name.trim().length > 80) return 'Please keep your name under 80 characters.'
  return null
}

export function birthdayProblem(birthday: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(new Date(birthday).getTime())) return 'Please enter your birthday.'
  const a = ageFrom(birthday)
  if (a > 120 || new Date(birthday) > new Date()) return 'Please check your birthday.'
  if (a < MIN_AGE) return `DearIvy is for learners aged ${MIN_AGE} and over.`
  return null
}

export function passwordProblem(p: string): string | null {
  if (p.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Mix letters and at least one number.'
  return null
}

export const CONSENT_NEEDED = 'A parent or guardian needs to agree before we store study records for learners under 18.'

/** Profile photos are small square JPEGs (about 20 KB); anything far bigger is refused. */
export const MAX_PHOTO = 200_000
export const photoOk = (p: unknown) => p === null || (typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p) && p.length <= MAX_PHOTO)
