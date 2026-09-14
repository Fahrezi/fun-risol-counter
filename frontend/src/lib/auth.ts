import { api } from './api'

export async function isLoggedIn(): Promise<boolean> {
  try {
    const res = await api.checkSession()
    return res.ok
  } catch {
    return false
  }
}
