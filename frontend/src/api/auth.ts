import request, { ensureCsrf } from './request'
import type { CurrentUser, LoginRequest } from './types'

export const login = async (data: LoginRequest): Promise<CurrentUser> => {
  await ensureCsrf() // 登录是写请求，必须先种植 CSRF 令牌
  return request.post<CurrentUser>('/auth/login', data)
}
export const logout = (): Promise<void> => request.post('/auth/logout')
export const me = (): Promise<CurrentUser> => request.get('/auth/me')
