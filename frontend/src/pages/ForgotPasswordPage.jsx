import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthShell, Field, fieldClass } from '@/components/AuthShell'
import { CaptchaField } from '@/components/CaptchaField'
import { Button } from '@/components/ui/Button'
import { api } from '@/services/api'
import { COPY } from '@/copy/operator.js'
import { emailProblem } from '../lib/validators.js'
import { useFieldErrors } from '../hooks/useFieldErrors.js'

export function ForgotPasswordPage() {
  const [identity, setIdentity] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [devToken, setDevToken] = useState('')
  const [captchaId, setCaptchaId] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const identityProblem = !identity.trim() ? 'Enter your username or account email.' : identity.includes('@') ? emailProblem(identity) : null
  const f = useFieldErrors({ identity: identityProblem })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!f.check({ identity: 'forgot-identity' })) return
    setBusy(true)
    setMessage('')
    setError('')
    setDevToken('')
    const raw = identity.trim()
    if (!raw) {
      setError('Enter your username or account email.')
      setBusy(false)
      return
    }
    if (!captchaCode.trim()) {
      setError('Enter the characters shown in the image.')
      setBusy(false)
      return
    }
    const payload = {
      captcha_id: captchaId,
      captcha_code: captchaCode.trim(),
    }
    if (raw.includes('@')) {
      payload.email = raw.toLowerCase()
    } else {
      payload.username = raw
    }
    try {
      const res = await api.forgotPassword(payload)
      setMessage(res?.message || 'If an account exists for that identity, a reset link was issued.')
      if (res?.dev_reset_token) setDevToken(res.dev_reset_token)
    } catch (err) {
      setError(err?.message || 'Request failed.')
      setCaptchaKey((k) => k + 1)
      setCaptchaCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle={COPY.auth.forgotSubtitle}
      footer={
        <p className="text-center text-sm text-[var(--text-muted)]">
          <Link to="/login" className="font-semibold text-[var(--accent)] hover:opacity-90">
            Back to sign in
          </Link>
          {' · '}
          <Link to="/forgot-username" className="font-semibold text-[var(--accent)] hover:opacity-90">
            Forgot username
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field label="Username or email" forId="forgot-identity" error={f.shown('identity')} hint="Use the email on your account if you do not remember your username.">
          <input maxLength={200}
            id="forgot-identity"
            type="text"
            autoComplete="username"
            required
            value={identity}
            onChange={(e) => setIdentity(e.target.value)}
            onBlur={() => f.touch('identity')}
            className={fieldClass}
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
        {message ? (
          <p className="text-sm text-[var(--text-secondary)]" role="status">
            {message}
          </p>
        ) : null}
        {devToken ? (
          <p className="break-all text-xs text-[var(--text-muted)]">
            Lab token (not returned in production):{' '}
            <Link className="text-[var(--accent)]" to={`/reset-password?token=${encodeURIComponent(devToken)}`}>
              continue
            </Link>
          </p>
        ) : null}
        <Button type="submit" className="auth-cta h-11 w-full gap-2 text-sm font-semibold" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Request reset
        </Button>
      </form>
    </AuthShell>
  )
}