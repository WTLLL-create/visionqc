import { defineStore } from 'pinia'
import type { Role } from '../api/types'

/**
 * 登录态：Pinia + sessionStorage。
 * 页面刷新后从 sessionStorage 恢复，避免"刷新即掉登录"。
 * 缓存的是后端 CurrentUser 的同构子集；恢复时做最小形状校验，损坏数据直接丢弃。
 */
export interface AuthUser {
  id: number
  username: string
  displayName: string
  roles: Role[]
}

const CACHE_KEY = 'vqc-user'

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<AuthUser>
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.username === 'string' &&
    typeof candidate.displayName === 'string' &&
    Array.isArray(candidate.roles) &&
    candidate.roles.every((role) => typeof role === 'string')
  )
}

function readCachedUser(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isAuthUser(parsed) ? parsed : null
  } catch {
    return null
  }
}

interface AuthState {
  user: AuthUser | null
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({ user: readCachedUser() }),
  getters: {
    isLoggedIn: (s: AuthState): boolean => s.user !== null,
    roles: (s: AuthState): Role[] => s.user?.roles ?? [],
    has: (s: AuthState) => (role: Role): boolean => s.user?.roles.includes(role) ?? false
  },
  actions: {
    setUser(user: AuthUser) {
      this.user = user
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(user))
    },
    clear() {
      this.user = null
      sessionStorage.removeItem(CACHE_KEY)
    }
  }
})
