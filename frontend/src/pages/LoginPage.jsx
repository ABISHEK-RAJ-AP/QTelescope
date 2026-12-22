import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Loader2, ArrowRight, User, Lock } from 'lucide-react'
import { AuthShell, Field, fieldClass } from '@/components/AuthShell'
import { CaptchaField } from '@/components/CaptchaField'
import { Button } from '@/components/ui/Button'
import { api } from '@/services/api'
import { shouldRunOnboarding } from '@/lib/onboardingState'
import { landingPathForRole } from '@/lib/permissions.js'
import { safePostLoginRedirect } from '@/lib/safePostLoginRedirect'
import { usePublicFilmReady } from '@/hooks/usePublicFilmReady.js'
import { COPY } from '@/copy/operator.js'
import { usePublicRegistration } from '@/lib/usePublicRegistration'
import { readSessionUser } from '@/lib/sessionAuth.js'
import { useFieldErrors } from '../hooks/useFieldErrors.js'

export function LoginPage({ onLoginSuccess }) {
  usePublicFilmReady('login')
  const { allowed: registrationOpen } = usePublicRegistration()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [captchaId, setCaptchaId] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const f = useFieldErrors({
    username: username.trim() ? null : 'Enter your username.',
    password: password ? null : 'Enter your password.',
  })
  const [mfaToken, setMfaToken] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [signInSubtitle, setSignInSubtitle] = useState(COPY.auth.signInSubtitle)

  const finishSession = async (res) => {
    let user = res.user
    try {
      localStorage.setItem('quantum_user', JSON.stringify(res.user))
      const me = await api.getMe()
      if (me?.authenticated) {
        user = {
          ...res.user,
          permissions: me.permissions,
          role_label: me.role_label,
          full_name: me.full_name ?? res.user.full_name,
          email: me.email ?? res.user.email,
          org: me.org ?? res.user.org,
        }
      }
    } catch { /* keep login payload */ }
    localStorage.setItem('quantum_user', JSON.stringify(user))
    onLoginSuccess?.(user)
    const postLogin = safePostLoginRedirect(sessionStorage.getItem('qre_post_login_redirect'))
    sessionStorage.removeItem('qre_post_login_redirect')
    if (postLogin) {
      navigate(postLogin)
      return
    }
    if (shouldRunOnboarding(res.user)) {
      navigate('/app/onboarding')
      return
    }
    let landing = landingPathForRole(res.user?.role)
    if (res.user?.role === 'Operator' && landing === '/app/operate') {
      try {
        const profile = await api.getDeploymentProfile()
        if (profile?.ux?.operator_landing && profile.ux.operator_landing !== 'operations') {
          landing = '/app/overview'
        }
      } catch { /* keep operate */ }
    }
    navigate(landing)
  }

  useEffect(() => {
    const stored = readSessionUser()
    if (!stored?.token) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const me = await api.getMe()
        if (cancelled || !me?.authenticated) return
        if (onLoginSuccess) {
          onLoginSuccess({
            ...stored,
            username: me.username ?? stored.username,
            role: me.role ?? stored.role,
            role_label: me.role_label,
            permissions: me.permissions,
            full_name: me.full_name ?? stored.full_name,
            email: me.email ?? stored.email,
            org: me.org ?? stored.org,
            session_expires_at: me.expires_at,
          })
          return
        }
        const postLogin = safePostLoginRedirect(sessionStorage.getItem('qre_post_login_redirect'))
        sessionStorage.removeItem('qre_post_login_redirect')
        if (postLogin) {
          navigate(postLogin, { replace: true })
          return
        }
        if (shouldRunOnboarding(stored)) {
          navigate('/app/onboarding', { replace: true })
          return
        }
        navigate(landingPathForRole(me.role ?? stored.role), { replace: true })
      } catch {
        /* stale token — stay on sign-in */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [navigate, onLoginSuccess])

  useEffect(() => {
    api.getConfigStatus()
      .then((s) => {
        if (s?.ldap?.enabled) {
          setSignInSubtitle(COPY.auth.signInDirectory)
        }
      })
      .catch(() => {})
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!f.check({ username: 'login-username', password: 'login-password' })) return
    if (!captchaCode.trim()) {
      setError('Enter the characters shown in the image.')
      return
    }
    if (!captchaId) {
      setError('Wait for the security image, or tap New image.')
      return
    }

    setLoading(true)
    try {
      const res = await api.login({
        username: username.trim(),
        password: password.trim(),
        captcha_id: captchaId,
        captcha_code: captchaCode.trim(),
      })

      if (res?.status === 'MFA_REQUIRED' && res.mfa_token) {
        setMfaToken(res.mfa_token)
        setMfaCode('')
        return
      }
      if (res?.status === 'SUCCESS') {
        await finishSession(res)
      }
    } catch (err) {
      const st = err?.apiStatus;
      const unavailable = st === 404 || st === 502 || st === 503
        || (!st && /failed to fetch|networkerror|load failed/i.test(String(err?.message || '')));
      setError(unavailable ? COPY.auth.serviceUnavailable : (err?.message || COPY.auth.signInFailed))
      setCaptchaKey((k) => k + 1)
      setCaptchaCode('')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle={signInSubtitle}
      footer={
        <div className="space-y-3">
          <p className="text-center text-sm text-[var(--text-muted)]">
            <Link to="/forgot-password" className="font-semibold text-[var(--accent)] hover:opacity-90">
              Forgot password
            </Link>
            {' · '}
            <Link to="/forgot-username" className="font-semibold text-[var(--accent)] hover:opacity-90">
              Forgot username
            </Link>
            {registrationOpen ? (
              <>
                {' · '}
                <Link to="/register" className="font-semibold text-[var(--accent)] hover:opacity-90">
                  Register
                </Link>
              </>
            ) : null}
          </p>
          <p className="text-center text-xs text-[var(--text-muted)]">
            <Link to="/privacy" className="hover:text-[var(--accent)]">Privacy</Link>
            {' · '}
            <Link to="/terms" className="hover:text-[var(--accent)]">Terms</Link>
            {' · '}
            <Link to="/security" className="hover:text-[var(--accent)]">Security</Link>
          </p>
        </div>
      }
    >
      {mfaToken ? (
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          if (!mfaCode.trim()) {
            setError('Enter the authenticator code.')
            return
          }
          setLoading(true)
          try {
            const res = await api.loginMfa({ mfa_token: mfaToken, code: mfaCode.trim() })
            if (res?.status === 'SUCCESS') await finishSession(res)
          } catch (err) {
            setError(err?.message || 'Authenticator verification failed.')
          } finally {
            setLoading(false)
          }
        }}
      >
        <Field label="Authenticator code" forId="login-mfa-code" hint="6 digits from your TOTP app. Captcha already checked at password step.">
          <input
            id="login-mfa-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
            className={`${fieldClass} font-mono tracking-widest tabular-nums`}
            placeholder="000000"
            maxLength={8}
          />
        </Field>
        {error ? (
          <div key={error} className="auth-inline-alert auth-inline-alert--error qt-shake" role="alert">
            {error}
          </div>
        ) : null}
        <Button type="submit" className="auth-cta h-11 w-full gap-2 text-sm font-semibold" disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Verify and sign in
        </Button>
        <button
          type="button"
          className="w-full min-h-11 text-center text-sm text-[var(--text-muted)] underline"
          onClick={() => { setMfaToken(''); setMfaCode(''); setError('') }}
        >
          Back to password
        </button>
      </form>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field label="Username" forId="login-username" error={f.shown('username')}>
          <div className="relative flex w-full items-center">
            <User className="pointer-events-none absolute left-1 size-4 text-neutral-400" aria-hidden />
            <input maxLength={200}
              id="login-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onBlur={() => f.touch('username')}
              aria-invalid={Boolean(f.shown('username'))}
              aria-describedby={f.shown('username') ? 'login-username-err' : undefined}
              className={`${fieldClass} pl-8`}
            />
          </div>
        </Field>

        <Field label="Password" forId="login-password" error={f.shown('password')}>
          <div className="relative flex w-full items-center">
            <Lock className="pointer-events-none absolute left-1 size-4 text-neutral-400" aria-hidden />
            <input maxLength={128}
              id="login-password"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => f.touch('password')}
              aria-invalid={Boolean(f.shown('password'))}
              aria-describedby={f.shown('password') ? 'login-password-err' : undefined}
              className={`${fieldClass} pl-8 pr-10`}
            />
            <button
              type="button"
              className="absolute right-0 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              onClick={() => setShowPw((v) => !v)}
            >
              {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>

        <CaptchaField
          key={captchaKey}
          value={captchaCode}
          onChange={setCaptchaCode}
          onChallenge={setCaptchaId}
        />

        {error ? (
          <div data-testid="login-error" key={error} className="auth-inline-alert auth-inline-alert--error qt-shake" role="alert">
            {error}
          </div>
        ) : null}

        <Button type="submit" data-testid="login-submit" className="auth-cta h-11 w-full gap-2 text-sm font-semibold" disabled={loading || !captchaId}>
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Sign in <ArrowRight className="size-4" aria-hidden />
        </Button>
      </form>
      )}
    </AuthShell>
  )
}
