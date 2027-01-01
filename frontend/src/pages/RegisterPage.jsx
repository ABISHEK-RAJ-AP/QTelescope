import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Loader2,
  Landmark,
  GraduationCap,
  Building2,
  Rocket,
  FlaskConical,
  Network,
  Globe2,
  HeartHandshake,
  Layers,
} from 'lucide-react'
import { QtTeleScopeMark } from '@/components/brand/QtTeleScopeMark.jsx'
import {
  buildOrgString,
  orgTilesForRegister,
  validateOrgDetail,
  getFieldsForOrgType,
} from '@/data/registerOrgHierarchy'
import { RegisterOrgFields } from '@/components/auth/RegisterOrgFields'
import { RegisterStepTrail } from '@/components/auth/RegisterStepTrail'
import { AuthFridgeVisual } from '@/components/marketing/AuthFridgeVisual'
import { Field, fieldClass } from '@/components/AuthShell'
import { CaptchaField } from '@/components/CaptchaField'
import { AuthShell } from '@/components/AuthShell'
import { Button } from '@/components/ui/Button'
import QuartoOtpField from '@/components/ui/quarto-otp-input'
import { useTheme } from '@/components/ui/ThemeProvider'
import { ConfirmDialog } from '@/components/observability/ConfirmDialog'
import { api } from '@/services/api'
import { markOnboardingPending } from '@/lib/onboardingState'
import { dismissRegistrationOtpToast, notifyRegistrationOtp, notifyWarn } from '@/lib/toast'
import { COPY } from '@/copy/operator.js'
import '@/styles/register-cert.css'
import { passwordProblem } from '../lib/passwordPolicy.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ORG_TYPES = orgTilesForRegister();

const ORG_ICON_MAP = {
  Landmark,
  GraduationCap,
  Building2,
  Rocket,
  FlaskConical,
  Network,
  Globe2,
  HeartHandshake,
  Layers,
};

function RegOrgIcon({ name }) {
  const Icon = ORG_ICON_MAP[name] || Building2;
  return <Icon className="reg-type-tile__icon" strokeWidth={2} aria-hidden />;
}

function normOrg(s) {
  return (s || '').trim().toLowerCase();
}

export function RegisterPage() {
  const navigate = useNavigate()
  const { resolved: themeResolved } = useTheme()
  const quartoTheme = themeResolved === 'dark' ? 'dark' : 'light'
  const registrationResultRef = useRef(null)
  const [flowStep, setFlowStep] = useState('type')
  const [selectedTypeId, setSelectedTypeId] = useState('')
  const [orgDetail, setOrgDetail] = useState({})
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const [captchaId, setCaptchaId] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [registrationOpen, setRegistrationOpen] = useState(true)
  const [requiresAdminApproval, setRequiresAdminApproval] = useState(false)
  const [policyLoading, setPolicyLoading] = useState(true)
  const [fieldErrors, setFieldErrors] = useState({})
  const [registeredOrgs, setRegisteredOrgs] = useState([])
  const [otpSessionId, setOtpSessionId] = useState('')
  const [otpDelivery, setOtpDelivery] = useState('email')
  const [screenOtp, setScreenOtp] = useState('')
  const [orgDialog, setOrgDialog] = useState(null)

  const finishRegistration = useCallback((res) => {
    dismissRegistrationOtpToast()
    const name = username.trim()
    if (res.pending_admin_approval) {
      markOnboardingPending(name)
      setSuccess(res?.message || 'Registration submitted for approval.')
      setTimeout(() => navigate('/login'), 2200)
      return
    }
    markOnboardingPending(name)
    const sessionUser = res?.session?.user || res?.user
    if (sessionUser?.token) {
      try {
        localStorage.setItem('quantum_user', JSON.stringify(sessionUser))
      } catch { /* ignore */ }
      navigate('/app/onboarding', { replace: true })
      return
    }
    setSuccess(res?.message || 'Account created.')
    setTimeout(() => navigate('/login'), 1200)
  }, [navigate, username])

  useEffect(() => {
    document.body.classList.add('qt-auth-route');
    return () => document.body.classList.remove('qt-auth-route');
  }, []);

  useEffect(() => {
    if (flowStep !== 'otp' || !screenOtp.trim()) return;
    const t = window.setTimeout(() => notifyRegistrationOtp(screenOtp), 0);
    return () => window.clearTimeout(t);
  }, [flowStep, screenOtp]);

  const selectedType = useMemo(
    () => ORG_TYPES.find((t) => t.id === selectedTypeId) || null,
    [selectedTypeId],
  );

  const orgTypeLabel = selectedType?.label || '';

  const registeredSet = useMemo(
    () => new Set(registeredOrgs.map(normOrg)),
    [registeredOrgs],
  );

  const orgValue = useMemo(
    () => (selectedTypeId ? buildOrgString(selectedTypeId, orgDetail) : ''),
    [selectedTypeId, orgDetail],
  );

  useEffect(() => {
    let cancelled = false
    api.getRegistrationOptions()
      .then((reg) => {
        if (cancelled) return;
        setRegistrationOpen(reg?.allow_public_registration !== false);
        setRequiresAdminApproval(Boolean(reg?.require_admin_approval));
        setRegisteredOrgs(reg?.registered_orgs || []);
        if (reg?.otp_delivery === 'screen' || reg?.otp_delivery === 'email') {
          setOtpDelivery(reg.otp_delivery);
        }
      })
      .catch(() => { if (!cancelled) setRegistrationOpen(true) })
      .finally(() => { if (!cancelled) setPolicyLoading(false) })
    return () => { cancelled = true }
  }, [])

  const pickType = (typeId) => {
    setError('');
    setSelectedTypeId(typeId);
    setOrgDetail({});
    setFieldErrors({});
    setFlowStep('org');
  };

  const goToTypeStep = () => {
    setSelectedTypeId('');
    setOrgDetail({});
    setFlowStep('type');
    setError('');
    setFieldErrors({});
  };

  const goToOrgStep = () => {
    setFlowStep('org');
    setError('');
    setFieldErrors({});
  };

  const setOrgField = (fieldId, value) => {
    setOrgDetail((prev) => {
      const next = { ...prev, [fieldId]: value };
      if (fieldId === 'gov_scope' || fieldId === 'uni_tier') {
        getFieldsForOrgType(selectedTypeId).forEach((f) => {
          if (f.id !== fieldId) next[f.id] = '';
        });
      }
      return next;
    });
    setFieldErrors((f) => ({ ...f, [fieldId]: undefined, org: undefined, _org: undefined }));
  };

  const validateOrgStep = () => {
    const next = {};
    if (!selectedTypeId) next.org = 'Choose an organisation type.';
    const orgFieldErrors = selectedTypeId ? validateOrgDetail(selectedTypeId, orgDetail) : {};
    Object.assign(next, orgFieldErrors);
    if (orgFieldErrors._org) next.org = orgFieldErrors._org;
    delete next._org;
    if (orgValue && registeredSet.has(normOrg(orgValue))) {
      next.org = 'This organisation already has accounts, contact its administrator for an invitation.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const validateAccountStep = () => {
    const next = {};
    const u = username.trim();
    if (!u || u.length < 3) next.username = 'At least 3 characters.';
    if (!email.trim()) next.email = 'Required.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email.';
    { const pwIssue = passwordProblem(password, u); if (pwIssue) next.password = pwIssue; }
    if (password !== confirmPassword) next.confirmPassword = 'Passwords must match.';
    if (!captchaCode.trim()) next.captcha = 'Enter the image characters.';
    if (!orgValue) next.org = 'Complete organisation details on the previous step.';
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleOrgContinue = (e) => {
    e.preventDefault();
    setError('');
    if (!validateOrgStep()) {
      setError('Check the highlighted organisation fields.');
      return;
    }
    setFlowStep('account');
  };

  const handleSendOtp = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (!validateAccountStep()) {
      setError('Check the highlighted fields.');
      return;
    }

    setBusy(true)
    try {
      const res = await api.registerSendOtp({
        username: username.trim(),
        full_name: fullName.trim() || username.trim(),
        email: email.trim(),
        org: orgValue,
        password,
        captcha_id: captchaId,
        captcha_code: captchaCode.trim(),
      })
      if (res?.status !== 'SUCCESS') throw new Error(res?.message || 'Could not send code.')
      setOtpSessionId(res.otp_session_id || '')
      setOtpDelivery(res.delivery || 'email')
      setFlowStep('otp')
      if (res.screen_otp) {
        const code = String(res.screen_otp).replace(/\s/g, '');
        setScreenOtp(code);
        setOtpDelivery('screen');
        notifyRegistrationOtp(code);
      } else if (res.delivery === 'screen') {
        setScreenOtp('');
        notifyWarn(
          res?.message
            || 'No verification code was returned. Set ENABLE_MOCK_DATA=true or REGISTRATION_OTP_DELIVERY=screen, then restart the API.',
        );
      } else {
        setScreenOtp('');
        dismissRegistrationOtpToast();
      }
    } catch (err) {
      setError(err?.message || 'Registration failed.')
      setCaptchaKey((k) => k + 1)
      setCaptchaCode('')
    } finally {
      setBusy(false)
    }
  }

  const footer = (
    <div className="space-y-2 text-sm text-center text-[var(--text-muted)]">
      <p>
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
      <p className="text-xs leading-relaxed">
        By creating an account you agree to our{' '}
        <Link to="/terms">Terms of Operation</Link> and <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </div>
  );

  const panelHeadCopy = {
    type: { title: 'Create account', subtitle: COPY.auth.registerSubtitle },
    org: { title: 'Organisation details', subtitle: COPY.auth.registerOrgStepSubtitle },
    account: { title: 'Account details', subtitle: COPY.auth.registerAccountStepSubtitle },
    otp: { title: 'Verify email', subtitle: COPY.auth.registerOtpSubtitle },
  }[flowStep] || { title: 'Create account', subtitle: COPY.auth.registerSubtitle };

  const asideText = {
    type: COPY.auth.registerTypeAside,
    org: COPY.auth.registerOrgAside,
    account: COPY.auth.registerAccountAside,
    otp: COPY.auth.registerOtpAside,
  }[flowStep];

  const panelHead = (
    <header className="reg-cert-head">
      <h1>{panelHeadCopy.title}</h1>
      <p>{panelHeadCopy.subtitle}</p>
    </header>
  );

  if (!policyLoading && !registrationOpen) {
    return (
      <AuthShell layout="register-studio" footer={footer}>
        {panelHead}
        <p className="text-sm" style={{ color: 'var(--reg-muted)', textAlign: 'center' }}>
          {COPY.auth.registerClosed}{' '}
          <Link to="/login">Sign in</Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell layout="register-studio" footer={footer}>
      {orgDialog ? (
        <ConfirmDialog
          dlg={orgDialog}
          onCancel={() => setOrgDialog(null)}
          onConfirm={() => setOrgDialog(null)}
        />
      ) : null}

      {panelHead}
      <RegisterStepTrail current={flowStep} requiresAdminApproval={requiresAdminApproval} />

      {success ? (
        <p className="auth-inline-alert auth-inline-alert--success" role="status">{success}</p>
      ) : (
        <div className={`reg-stage reg-stage--flow reg-stage--step-${flowStep}${flowStep !== 'type' ? ' reg-stage--detail' : ''}`}>
          <div className="reg-stage__brand">
            <QtTeleScopeMark size={48} className="reg-stage__logo-mark" decorative />
            <div className="reg-stage__fridge">
              <AuthFridgeVisual />
            </div>
            {asideText ? (
              <aside className="reg-stage__aside" aria-label="Registration guidance">
                <p className="reg-stage__aside-text">{asideText}</p>
              </aside>
            ) : null}
          </div>

          {flowStep === 'type' ? (
            <div className="reg-stage__types reg-stage__types--hero">
              <p className="reg-stage__label">Organisation type</p>
              <div className="reg-type-grid reg-type-grid--tiles" role="listbox" aria-label="Organisation type">
                {ORG_TYPES.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={`reg-type-tile${type.isOther ? ' reg-type-tile--other' : ''}`}
                    onClick={() => pickType(type.id)}
                  >
                    <span className="reg-type-tile__row">
                      <RegOrgIcon name={type.icon} />
                      <span className="reg-type-tile__title">{type.label}</span>
                    </span>
                    <span className="reg-type-tile__hint">{type.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
          <div className="reg-stage__form">
            {flowStep === 'org' ? (
              <form onSubmit={handleOrgContinue} className="reg-form-stack" noValidate>
                <div className="reg-form-type-bar">
                  <div className="reg-form-type-bar__meta">
                    <span className="reg-form-type-bar__label">Type</span>
                    <span className="reg-form-type-bar__value">{orgTypeLabel}</span>
                  </div>
                  <button type="button" className="reg-form-type-bar__back" onClick={goToTypeStep} disabled={busy}>
                    Change type
                  </button>
                </div>
                <RegisterOrgFields
                  typeId={selectedTypeId}
                  values={orgDetail}
                  fieldErrors={fieldErrors}
                  disabled={busy}
                  onChange={setOrgField}
                />
                {fieldErrors.org ? <p className="auth-field-error">{fieldErrors.org}</p> : null}
                {error ? <p className="auth-field-error" role="alert">{error}</p> : null}
                <div className="reg-flow-nav">
                  <button type="button" className="reg-flow-nav__back" onClick={goToTypeStep} disabled={busy}>
                    Back
                  </button>
                  <Button type="submit" className="auth-cta reg-flow-nav__next" disabled={busy}>
                    Continue
                  </Button>
                </div>
              </form>
            ) : null}

            {flowStep === 'account' ? (
              <form onSubmit={handleSendOtp} className="reg-form-stack reg-form-stack--profile" noValidate>
                {orgValue ? (
                  <p className="reg-org-crumb" title={orgValue}>
                    <span className="reg-org-crumb__label">Organisation</span>
                    {orgValue}
                  </p>
                ) : null}
                <div className="reg-form-row reg-form-row--split">
                  <Field label="Username" forId="reg-username" hint={fieldErrors.username}>
                    <input maxLength={200}
                      id="reg-username"
                      className={`${fieldClass}${fieldErrors.username ? ' auth-field--invalid qt-shake' : ''}`}
                      value={username}
                      onChange={(e) => { setUsername(e.target.value); setFieldErrors((f) => ({ ...f, username: undefined })); }}
                      autoComplete="username"
                      required
                    />
                  </Field>
                  <Field label="Full name" forId="reg-fullname">
                    <input maxLength={200}
                      id="reg-fullname"
                      className={fieldClass}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      autoComplete="name"
                    />
                  </Field>
                </div>

                <Field label="Email" forId="reg-email" hint={fieldErrors.email}>
                  <input maxLength={254}
                    id="reg-email"
                    type="email"
                    className={`${fieldClass}${fieldErrors.email ? ' auth-field--invalid qt-shake' : ''}`}
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setFieldErrors((f) => ({ ...f, email: undefined })); }}
                    autoComplete="email"
                    required
                  />
                </Field>

                <div className="reg-form-row reg-form-row--split">
                  <Field label="Password" forId="reg-password" hint={fieldErrors.password}>
                    <div className="reg-org-password">
                      <input maxLength={128}
                        id="reg-password"
                        type={showPw ? 'text' : 'password'}
                        className={`${fieldClass}${fieldErrors.password ? ' auth-field--invalid qt-shake' : ''}`}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); setFieldErrors((f) => ({ ...f, password: undefined })); }}
                        autoComplete="new-password"
                        required
                      />
                      <button type="button" className="reg-org-password__toggle" aria-label={showPw ? 'Hide' : 'Show'} onClick={() => setShowPw((v) => !v)}>
                        {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </Field>
                  <Field label="Confirm" forId="reg-confirm" hint={fieldErrors.confirmPassword}>
                    <input maxLength={128}
                      id="reg-confirm"
                      type={showPw ? 'text' : 'password'}
                      className={`${fieldClass}${fieldErrors.confirmPassword ? ' auth-field--invalid qt-shake' : ''}`}
                      value={confirmPassword}
                      onChange={(e) => { setConfirmPassword(e.target.value); setFieldErrors((f) => ({ ...f, confirmPassword: undefined })); }}
                      autoComplete="new-password"
                      required
                    />
                  </Field>
                </div>

                <CaptchaField
                  key={captchaKey}
                  value={captchaCode}
                  onChange={(v) => { setCaptchaCode(v); setFieldErrors((f) => ({ ...f, captcha: undefined })); }}
                  onChallenge={setCaptchaId}
                />
                {fieldErrors.captcha ? <p className="auth-field-error">{fieldErrors.captcha}</p> : null}
                {error ? <p className="auth-field-error qt-shake" role="alert">{error}</p> : null}
                <div className="reg-flow-nav">
                  <button type="button" className="reg-flow-nav__back" onClick={goToOrgStep} disabled={busy}>
                    Back
                  </button>
                  <Button type="submit" className="auth-cta reg-flow-nav__next" disabled={busy}>
                    {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                    Send verification code
                  </Button>
                </div>
              </form>
            ) : null}

            {flowStep === 'otp' ? (
              <div className="reg-form-stack reg-otp-step">
                {otpDelivery === 'screen' && screenOtp ? (
                  <button
                    type="button"
                    className="reg-otp-toast-again btn btn-secondary btn-sm"
                    onClick={() => notifyRegistrationOtp(screenOtp)}
                  >
                    {COPY.auth.registerOtpToastAgain}
                  </button>
                ) : null}
                <QuartoOtpField
                  embedded
                  length={6}
                  theme={quartoTheme}
                  successUi="compact"
                  showDemoHint={false}
                  disabled={busy}
                  destination={
                    otpDelivery === 'screen'
                      ? 'the on-screen notification'
                      : email.trim() || 'your email address'
                  }
                  checkMs={480}
                  onVerify={async (code) => {
                    setError('')
                    setFieldErrors((f) => ({ ...f, otp: undefined }))
                    setBusy(true)
                    try {
                      const res = await api.registerConfirm({
                        otp_session_id: otpSessionId,
                        otp_code: code,
                      })
                      if (res?.status !== 'SUCCESS') {
                        throw new Error(res?.message || 'Invalid code.')
                      }
                      registrationResultRef.current = res
                    } finally {
                      setBusy(false)
                    }
                  }}
                  onVerified={() => {
                    const res = registrationResultRef.current
                    if (res) finishRegistration(res)
                  }}
                />
                {error ? (
                  <p className="auth-inline-alert auth-inline-alert--error reg-otp-inline-alert" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="reg-flow-nav">
                  <button
                    type="button"
                    className="reg-flow-nav__back"
                    disabled={busy}
                    onClick={() => {
                      setFlowStep('account')
                      setError('')
                    }}
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : null}
          </div>
          )}
        </div>
      )}
    </AuthShell>
  )
}