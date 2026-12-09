// The outside accounts a student can sign in with, shared by the app and the account server.

export type Provider = 'google' | 'apple' | 'facebook'
export const PROVIDERS: Provider[] = ['google', 'apple', 'facebook']
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', apple: 'Apple', facebook: 'Facebook' }

/** Which providers this copy of DearIvy can use, with the public ID each one needs (null when not set up). */
export type ProviderIds = Record<Provider, string | null>

// The Client ID of DearIvy's "Web application" OAuth client in Google Cloud. It is public by design.
// Google Classroom uses the same client.
export const GOOGLE_WEB_CLIENT_ID = '54285931591-6dc02b7vblk39k4pbaf71nga2545ga5j.apps.googleusercontent.com'

// Graph API version used by the Facebook SDK in the app and by the server's checks.
export const FACEBOOK_GRAPH = 'v26.0'
