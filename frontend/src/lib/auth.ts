import { api } from './api'

// Session check is done once per app run: first call hits /auth/me,
// later calls reuse the cached result. Reset by login/logout.
const SESSION_COOKIE = 'mmdg_session'
let authChecked = false
let authResult = false

export function resetAuthCache() {
  authChecked = false
  authResult = false
}

function hasSessionCookie(): boolean {
  return document.cookie.split(';').some((c) => c.trim().startsWith(`${SESSION_COOKIE}=`))
}

export async function isLoggedIn(): Promise<boolean> {
  if (authChecked) return authResult
  try {
    const res = await api.checkSession()
    authResult = res.ok
  } catch {
    // Offline or server down. Trust the session cookie if present:
    // server re-validates it on the next write anyway.
    return hasSessionCookie()
  }
  authChecked = true
  return authResult
}
