// Unit tests for Wuxia AuthService contracts, MockAuthService, SupabaseConfig,
// SupabaseAuthService (GoTrue login/register/guest/resume/logout), and AuthServiceFactory.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseConfig, isForbiddenSupabaseServerKey } from '../supabase/SupabaseConfig'
import { clearSupabaseSession, readSupabaseSession } from '../supabase/SupabaseSession'
import { isValidLoginId, isValidPassword } from './AuthService'
import { createAuthService } from './AuthServiceFactory'
import { MockAuthService } from './MockAuthService'
import { SupabaseAuthService } from './SupabaseAuthService'

describe('Wuxia Auth Services (Solo Mock & Supabase GoTrue)', () => {
  beforeEach(() => {
    clearSupabaseSession()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearSupabaseSession()
  })

  it('validates loginId (4-20 alphanumeric/underscore) and password (>= 6 chars)', () => {
    expect(isValidLoginId('lenh_ho_xung')).toBe(true)
    expect(isValidLoginId('ab')).toBe(false)
    expect(isValidLoginId('bad space')).toBe(false)
    expect(isValidPassword('123456')).toBe(true)
    expect(isValidPassword('12345')).toBe(false)
  })

  it('rejects Supabase server-only keys (sb_secret_, sbp_, service_role JWT) and defaults factory to solo MockAuthService', () => {
    const fakeServiceRoleJwt = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role: 'service_role' }))}.sig`
    expect(isForbiddenSupabaseServerKey('sb_secret_abc123')).toBe(true)
    expect(isForbiddenSupabaseServerKey('sbp_token')).toBe(true)
    expect(isForbiddenSupabaseServerKey(fakeServiceRoleJwt)).toBe(true)
    expect(isForbiddenSupabaseServerKey('sb_publishable_safe')).toBe(false)

    expect(
      getSupabaseConfig({
        VITE_SUPABASE_URL: 'https://demo.supabase.co/',
        VITE_SUPABASE_ANON_KEY: fakeServiceRoleJwt,
      }),
    ).toBeNull()

    const localSvc = createAuthService({ VITE_BACKEND_MODE: 'local' })
    expect(localSvc).toBeInstanceOf(MockAuthService)

    const onlineSvc = createAuthService({
      VITE_BACKEND_MODE: 'supabase',
      VITE_SUPABASE_URL: 'https://demo.supabase.co/',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_client_key',
    })
    expect(onlineSvc).toBeInstanceOf(SupabaseAuthService)
  })

  it('authenticates guest, login, and register cleanly in solo MockAuthService', async () => {
    const mock = new MockAuthService(0)
    const guest = await mock.authenticate('guest')
    expect(guest.ok).toBe(true)
    if (guest.ok) expect(guest.session.mode).toBe('guest')

    const badId = await mock.authenticate('login', { loginId: 'x', password: 'password1' })
    expect(badId.ok).toBe(false)
    if (!badId.ok) expect(badId.code).toBe('invalid_id')

    const badPw = await mock.authenticate('register', { loginId: 'kieu_phong', password: '123' })
    expect(badPw.ok).toBe(false)
    if (!badPw.ok) expect(badPw.code).toBe('weak_password')

    const okLogin = await mock.authenticate('login', { loginId: 'Kieu_Phong', password: 'secret123' })
    expect(okLogin.ok).toBe(true)
    if (okLogin.ok) {
      expect(okLogin.session.loginId).toBe('kieu_phong')
      expect(okLogin.session.mode).toBe('login')
    }
  })

  it('uses @accounts.hiep-khach-hanh.invalid on SupabaseAuthService and stores/clears session cleanly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const target = String(url)
      if (target.includes('/auth/v1/signup')) {
        return new Response(
          JSON.stringify({
            access_token: 'tok_reg_1',
            refresh_token: 'tok_reg_refresh_1',
            expires_in: 3600,
            user: { id: 'uid-reg-1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (target.includes('/auth/v1/token?grant_type=password')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { email?: string }
        expect(body.email).toBe('doc_co_cau_bai@accounts.hiep-khach-hanh.invalid')
        return new Response(
          JSON.stringify({
            access_token: 'tok_access_1',
            refresh_token: 'tok_refresh_1',
            expires_in: 3600,
            user: { id: 'uid-wuxia-1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (target.includes('/auth/v1/logout')) {
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 })
    })

    const svc = new SupabaseAuthService({
      url: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_client_key',
    })

    const res = await svc.authenticate('login', {
      loginId: 'Doc_Co_Cau_Bai',
      password: 'password123',
    })
    expect(res.ok).toBe(true)
    expect(readSupabaseSession()?.userId).toBe('uid-wuxia-1')

    const resumed = await svc.resumeStoredSession()
    expect(resumed.ok).toBe(true)

    const out = await svc.logout()
    expect(out.signout).toBe('confirmed')
    expect(readSupabaseSession()).toBeNull()

    // Register -> reload resumeStoredSession must promote mode to 'login' so reloads reconcile cloud save cleanly.
    const reg = await svc.authenticate('register', {
      loginId: 'Reg_Hero_01',
      password: 'password123',
    })
    expect(reg.ok).toBe(true)
    if (reg.ok) expect(reg.session.mode).toBe('register')
    const resumedReg = await svc.resumeStoredSession()
    expect(resumedReg.ok).toBe(true)
    if (resumedReg.ok) expect(resumedReg.session.mode).toBe('login')
    expect(readSupabaseSession()?.mode).toBe('login')
    await svc.logout()
    expect(fetchSpy).toHaveBeenCalled()
  })

  it('maps HTTP 422 in guest mode (e.g. anonymous provider disabled) to server_unavailable instead of id_taken', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 422, error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    const svc = new SupabaseAuthService({
      url: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_client_key',
    })
    const res = await svc.authenticate('guest')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('server_unavailable')
      expect(res.message).not.toContain('ID này đã được sử dụng')
    }
  })
})
