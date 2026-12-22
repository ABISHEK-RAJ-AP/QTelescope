import React, { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthShell, Field, fieldClass } from '@/components/AuthShell'
import { CaptchaField } from '@/components/CaptchaField'
import { Button } from '@/components/ui/Button'
import { api } from '@/services/api'
import { COPY } from '@/copy/operator.js'
import { passwordProblem } from '../lib/passwordPolicy.js'
import { useFieldErrors } from '../hooks/useFieldErrors.js'

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const tokenFromUrl = useMemo(() => params.get('token') || '', [params])
  const [token, setToken] = useState(tokenFromUrl)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [captchaId, setCaptchaId] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const f = useFieldErrors({
    token: !tokenFromUrl && !token.trim() ? 'Enter the reset token from your email.' : null,
    password: passwordProblem(password),
    confirm: !confirm ? 'Confirm the new password.' : confirm !== password ? 'Passwords do not match.' : null,
  })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!f.check({ token: 'reset-token', password: 'reset-password', confirm: 'reset-confirm' })) return
    if (!captchaCode.trim()) {
      setError('Enter the characters shown in the image.')
      return
    }
    setBusy(true)
    try {
      await api.resetPassword({
        token: token.trim(),
        new_password: password,
        confirm_password: confirm,
        captcha_id: captchaId,
        captcha_code: captchaCode.trim(),
      })
      navigate('/login')
    } catch (err) {
      setError(err?.message || 'Reset failed.')
      setCaptchaKey((k) => k + 1)
      setCaptchaCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle={COPY.auth.resetSubtitle}
      footer={
        <p className="text-center text-sm text-[var(--text-muted)]">
          <Link to="/login" className="font-semibold text-[var(--accent)] hover:opacity-90">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {!tokenFromUrl && (
          <Field label="Reset token" forId="reset-token" error={f.shown('token')}>
            <input maxLength={200} id="reset-token" value={token} onChange={(e) => setToken(e.target.value)} onBlur={() => f.touch('token')} className={fieldClass} required />
          </Field>
        )}
        <Field label="New password" forId="reset-password" error={f.shown('password')} hint="At least 8 characters; avoid common passwords">
          <input maxLength={128}
            id="reset-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => f.touch('password')}
            className={fieldClass}
            required
            minLength={8}
          />
        </Field>
        <Field label="Confirm password" forId="reset-confirm" error={f.shown('confirm')}>
          <input maxLength={128}
            id="reset-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            onBlur={() => f.touch('confirm')}
            className={fieldClass}
            required
            minLength={8}
          />
        </Field>
        <CaptchaField
          key={captchaKey}
          value={captchaCode}
          onChange={setCaptchaCode}
          onChallenge={setCaptchaId}
        />
        {error ? (
          <div className="auth-inline-alert auth-inline-alert--error" role="alert">
            {error}
          </div>
        ) : null}
        <Button type="submit" className="auth-cta h-11 w-full gap-2 text-sm font-semibold" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Update password
        </Button>
      </form>
    </AuthShell>
  )
}
