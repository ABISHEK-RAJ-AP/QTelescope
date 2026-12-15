/**
 * Quarto — animated OTP field (Code and Chill; adapted for QRP).
 * 4-digit: fold animation. 6-digit: verify without fold (production OTP length).
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react';
import { Lock } from 'lucide-react';
import '../../styles/quarto-otp.css';

type Phase = 'idle' | 'filling' | 'checking' | 'ok' | 'error';
export type QuartoTheme = 'dark' | 'light';

export interface QuartoOtpFieldProps {
  /** Digit count (default 6 for QRP backend). Fold animation runs only when length is 4. */
  length?: number;
  /** Demo-only expected code; shown in helper when showDemoHint. */
  demoCode?: string;
  destination?: string;
  theme?: QuartoTheme;
  checkMs?: number;
  /** Production: server verify. When set, demoCode comparison is skipped. */
  onVerify?: (code: string) => Promise<void>;
  onVerified?: (code: string) => void;
  onContinue?: () => void;
  className?: string;
  embedded?: boolean;
  showDemoHint?: boolean;
  /** compact: hide Continue row (wizard steps advance via onVerified). */
  successUi?: 'full' | 'compact';
  disabled?: boolean;
}

interface DigitAnim {
  i: number;
  prev: string;
  next: string;
  delay: number;
}

const GAP_X = 0.75;
const GAP_Y = 0.45;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const DEFAULT_ERROR = "That code isn't right. Check your messages and try again.";
const MOTES = 18;
const WIRES = ['top', 'left', 'right', 'bottom'] as const;

const round = (v: number) => Math.round(v * 100) / 100;

function clampLength(n: number) {
  return Math.min(Math.max(n, 4), 8);
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

export default function QuartoOtpField({
  length = 6,
  demoCode = '8402',
  destination = '+1 415 ••• 0142',
  theme = 'dark',
  checkMs = 620,
  onVerify,
  onVerified,
  onContinue,
  className = '',
  embedded = false,
  showDemoHint,
  successUi = 'full',
  disabled = false,
}: QuartoOtpFieldProps) {
  const digitCount = clampLength(length);
  const foldEnabled = digitCount === 4;
  const demoMode = !onVerify;
  const hintVisible = showDemoHint ?? demoMode;

  const expected = useMemo(() => {
    if (!demoMode) return '';
    return demoCode.replace(/\D/g, '').slice(0, digitCount).padEnd(digitCount, '0');
  }, [demoCode, demoMode, digitCount]);

  const uid = useId();
  const reduced = usePrefersReducedMotion();

  const [vals, setVals] = useState<string[]>(() => Array.from({ length: digitCount }, () => ''));
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [wired, setWired] = useState(false);
  const [status, setStatus] = useState('');
  const [errorText, setErrorText] = useState('');

  const valsRef = useRef(vals);
  const phaseRef = useRef<Phase>('idle');
  const runId = useRef(0);
  const pending = useRef<DigitAnim[]>([]);
  const running = useRef<Animation[]>([]);
  const timers = useRef<number[]>([]);
  const redirecting = useRef(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const burstRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const slotRefs = useRef<(HTMLLabelElement | null)[]>([]);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const winRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const digitRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const glowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const sparkRefs = useRef<(SVGSVGElement | null)[]>([]);
  const arcRefs = useRef<(SVGRectElement | null)[]>([]);
  const wireRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  }, []);

  const wait = useCallback(
    (ms: number) =>
      new Promise<void>((r) => {
        later(r, ms);
      }),
    [later],
  );

  const play = useCallback(
    (el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      if (!el) return null;
      const a = el.animate(frames, opts);
      running.current.push(a);
      return a;
    },
    [],
  );

  const say = useCallback((msg: string) => {
    setStatus('');
    requestAnimationFrame(() => setStatus(msg));
  }, []);

  const commit = useCallback((next: string[], anims: DigitAnim[]) => {
    valsRef.current = next;
    pending.current.push(...anims);
    setVals(next);
  }, []);

  const firstEmpty = () => {
    const i = valsRef.current.findIndex((v) => !v);
    return i === -1 ? digitCount - 1 : i;
  };

  const focusSlot = useCallback(
    (i: number) => {
      const el = inputRefs.current[Math.max(0, Math.min(digitCount - 1, i))];
      if (!el) return;
      el.focus({ preventScroll: true });
      el.select();
    },
    [digitCount],
  );

  const charge = useCallback(
    (i: number, delay = 0, duration = 700) => {
      play(
        arcRefs.current[i],
        [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
        { duration, delay, easing: 'cubic-bezier(0.35, 0, 0.15, 1)' },
      );
      play(
        sparkRefs.current[i],
        [
          { opacity: 0, offset: 0 },
          { opacity: 1, offset: 0.1 },
          { opacity: 1, offset: 0.78 },
          { opacity: 0, offset: 1 },
        ],
        { duration: duration + 60, delay, easing: 'linear' },
      );
    },
    [play],
  );

  useLayoutEffect(() => {
    const list = pending.current;
    pending.current = [];
    if (reduced) return;
    for (const { i, prev, next, delay } of list) {
      const win = winRefs.current[i];
      const digit = digitRefs.current[i];
      if (prev && win && digit) {
        const ghost = digit.cloneNode(false) as HTMLSpanElement;
        ghost.textContent = prev;
        win.appendChild(ghost);
        const out = ghost.animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(0.7)', opacity: 0 },
          ],
          { duration: 200, delay, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'backwards' },
        );
        const drop = () => ghost.remove();
        out.finished.then(drop, drop);
      }
      if (!next) continue;
      play(
        digit,
        [
          { transform: 'scale(1.35)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 360, delay, easing: EASE, fill: 'backwards' },
      );
      play(
        glowRefs.current[i],
        [
          { transform: 'scale(0.88)', opacity: 0 },
          { transform: 'scale(1.04)', opacity: 0.85, offset: 0.42 },
          { transform: 'scale(1.2)', opacity: 0 },
        ],
        { duration: 640, delay: delay + 30, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
      );
      charge(i, delay);
    }
  }, [vals, reduced, play, charge]);

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const slots = slotRefs.current;
    const N = digitCount;
    if (!foldEnabled || !wrap || slots.some((s) => !s)) return null;
    const r = slots.map((s) => (s as HTMLLabelElement).getBoundingClientRect());
    const box = wrap.getBoundingClientRect();
    const w = r[0].width;
    const h = r[0].height;
    const gx = w * GAP_X;
    const gy = w * GAP_Y;
    const cx = (r[0].left + r[N - 1].right) / 2;
    const cy = r[0].top + h / 2;
    const colX = [cx - (w + gx) / 2, cx + (w + gx) / 2];
    const rowY = [cy - (h + gy) / 2, cy + (h + gy) / 2];
    const target = [
      [colX[0], rowY[0]],
      [colX[0], rowY[1]],
      [colX[1], rowY[0]],
      [colX[1], rowY[1]],
    ];
    return {
      w,
      h,
      gx,
      gy,
      colX,
      rowY,
      box,
      d: r.map((b, i) => [
        round(target[i][0] - (b.left + b.width / 2)),
        round(target[i][1] - (b.top + b.height / 2)),
      ]),
      c: r.map((b) => [round(cx - (b.left + b.width / 2)), round(cy - (b.top + b.height / 2))]),
    };
  }, [digitCount, foldEnabled]);

  const fold = useCallback(
    async (token: number) => {
      const g = measure();
      if (!g) return;
      const slots = slotRefs.current;
      const T = 3;
      const place = (
        el: HTMLSpanElement | null,
        x: number,
        y: number,
        w: number,
        h: number,
        origin: string,
      ) => {
        if (!el) return;
        el.style.left = `${round(x - g.box.left)}px`;
        el.style.top = `${round(y - g.box.top)}px`;
        el.style.width = `${round(w)}px`;
        el.style.height = `${round(h)}px`;
        el.style.transformOrigin = origin;
      };
      const [top, left, right, bottom] = wireRefs.current;
      place(top, g.colX[0] + g.w / 2, g.rowY[0] - T / 2, g.gx, T, 'left center');
      place(bottom, g.colX[0] + g.w / 2, g.rowY[1] - T / 2, g.gx, T, 'left center');
      place(left, g.colX[0] - T / 2, g.rowY[0] + g.h / 2, T, g.gy, 'center top');
      place(right, g.colX[1] - T / 2, g.rowY[0] + g.h / 2, T, g.gy, 'center top');

      slots.forEach((s, i) =>
        play(
          s,
          [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            {
              transform: `translate3d(${round(g.d[i][0] * 0.55)}px, ${round(g.d[i][1] * 0.55)}px, 0) scale(0.96)`,
              offset: 0.5,
            },
            { transform: `translate3d(${g.d[i][0]}px, ${g.d[i][1]}px, 0) scale(1)` },
          ],
          { duration: 720, delay: i * 45, easing: EASE, fill: 'forwards' },
        ),
      );

      await wait(820);
      if (token !== runId.current) return;

      slots.forEach((_, i) => charge(i, i * 55, 720));
      const draw = (el: HTMLSpanElement | null, axis: 'x' | 'y', delay: number) =>
        play(
          el,
          [
            { opacity: 1, transform: axis === 'x' ? 'scaleX(0)' : 'scaleY(0)' },
            { opacity: 1, transform: axis === 'x' ? 'scaleX(1)' : 'scaleY(1)' },
          ],
          { duration: 420, delay, easing: EASE, fill: 'both' },
        );
      draw(top, 'x', 0);
      draw(left, 'y', 70);
      draw(right, 'y', 70);
      draw(bottom, 'x', 140);

      await wait(700);
      if (token !== runId.current) return;

      setWired(true);
      glowRefs.current.forEach((el) =>
        play(
          el,
          [
            { transform: 'scale(0.9)', opacity: 0 },
            { transform: 'scale(1.15)', opacity: 0.9, offset: 0.4 },
            { transform: 'scale(1.35)', opacity: 0 },
          ],
          { duration: 520, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        ),
      );

      await wait(520);
      if (token !== runId.current) return;

      slots.forEach((s, i) => {
        const mx = round((g.d[i][0] + g.c[i][0]) / 2);
        const my = round((g.d[i][1] + g.c[i][1]) / 2);
        play(
          s,
          [
            { transform: `translate3d(${g.d[i][0]}px, ${g.d[i][1]}px, 0) scale(1)`, opacity: 1 },
            { transform: `translate3d(${mx}px, ${my}px, 0) scale(0.74)`, opacity: 1, offset: 0.55 },
            { transform: `translate3d(${g.c[i][0]}px, ${g.c[i][1]}px, 0) scale(0.3)`, opacity: 0 },
          ],
          { duration: 520, delay: i * 26, easing: 'cubic-bezier(0.55, 0, 0.2, 1)', fill: 'forwards' },
        );
      });
      winRefs.current.forEach((el) =>
        play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'linear', fill: 'forwards' }),
      );
      wireRefs.current.forEach((el, i) =>
        play(
          el,
          [
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: i === 0 || i === 3 ? 'scaleX(0.2)' : 'scaleY(0.2)' },
          ],
          { duration: 300, easing: 'cubic-bezier(0.55, 0, 0.2, 1)', fill: 'forwards' },
        ),
      );

      await wait(470);
    },
    [charge, measure, play, wait],
  );

  const throwMotes = useCallback(() => {
    const burst = burstRef.current;
    if (!burst) return;
    for (let i = 0; i < MOTES; i += 1) {
      const mote = document.createElement('span');
      mote.className = 'qo-mote';
      if (i % 3 === 0) mote.classList.add('qo-mote--sm');
      if (i % 5 === 0) mote.classList.add('qo-mote--lg');
      if (i % 4 === 1) mote.classList.add('qo-mote--pale');
      burst.appendChild(mote);
      const a = (i / MOTES) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
      const dist = 74 + Math.random() * 76;
      const at = (k: number, drop: number) =>
        `translate(${round(Math.cos(a) * dist * k)}px, ${round(Math.sin(a) * dist * k + drop)}px)`;
      const anim = play(
        mote,
        [
          { transform: 'translate(0, 0) scale(0.2)', opacity: 0, offset: 0 },
          { transform: `${at(0.36, 0)} scale(1)`, opacity: 1, offset: 0.2 },
          { transform: `${at(0.72, 8)} scale(0.9)`, opacity: 0.95, offset: 0.58 },
          { transform: `${at(1, 18)} scale(0.4)`, opacity: 0, offset: 1 },
        ],
        {
          duration: 1100 + Math.random() * 420,
          delay: 60 + Math.random() * 130,
          easing: 'cubic-bezier(0.12, 0.75, 0.28, 1)',
        },
      );
      const drop = () => mote.remove();
      if (anim) anim.finished.then(drop, drop);
      else drop();
    }
  }, [play]);

  const succeed = useCallback(
    (entered: string) => {
      setPhase('ok');
      setErrorText('');
      say('Code verified. Your number has been verified.');
      if (!reduced) throwMotes();
      onVerified?.(entered);
    },
    [onVerified, reduced, say, setPhase, throwMotes],
  );

  const check = useCallback(
    async (entered: string) => {
      setPhase('checking');
      say('Checking your code.');
      const token = ++runId.current;
      await wait(reduced ? 200 : checkMs);
      if (token !== runId.current) return;

      if (onVerify) {
        try {
          await onVerify(entered);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : DEFAULT_ERROR;
          setErrorText(msg);
          setPhase('error');
          say(msg);
          return;
        }
      } else if (entered !== expected) {
        setErrorText(DEFAULT_ERROR);
        setPhase('error');
        say(DEFAULT_ERROR);
        return;
      }

      if (foldEnabled && !reduced) {
        await fold(token);
        if (token !== runId.current) return;
      }
      succeed(entered);
    },
    [checkMs, expected, fold, foldEnabled, onVerify, reduced, say, setPhase, succeed, wait],
  );

  const maybeSubmit = useCallback(() => {
    later(() => {
      const p = phaseRef.current;
      if (
        valsRef.current.every(Boolean) &&
        p !== 'checking' &&
        p !== 'ok' &&
        p !== 'error'
      ) {
        void check(valsRef.current.join(''));
      }
    }, reduced ? 0 : 340);
  }, [check, later, reduced]);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = phaseRef.current;
    if (p === 'checking' || p === 'ok') return;
    if (!valsRef.current.every(Boolean)) {
      focusSlot(firstEmpty());
      return;
    }
    void check(valsRef.current.join(''));
  };

  useEffect(() => {
    if (phase === 'ok' && successUi === 'full') {
      const id = window.setTimeout(
        () => continueRef.current?.focus({ preventScroll: true }),
        reduced ? 0 : 520,
      );
      return () => window.clearTimeout(id);
    }
    if (phase === 'error') focusSlot(0);
  }, [phase, focusSlot, reduced, successUi]);

  const reset = useCallback(
    (refocus: boolean) => {
      runId.current += 1;
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
      running.current.forEach((a) => a.cancel());
      running.current = [];
      pending.current = [];
      burstRef.current?.replaceChildren();
      const empty = Array.from({ length: digitCount }, () => '');
      valsRef.current = empty;
      setVals(empty);
      setWired(false);
      setPhase('idle');
      setStatus('');
      setErrorText('');
      if (refocus) requestAnimationFrame(() => focusSlot(0));
    },
    [digitCount, focusSlot, setPhase],
  );

  useEffect(() => {
    reset(false);
  }, [expected, digitCount, reset]);

  useEffect(
    () => () => {
      runId.current += 1;
      timers.current.forEach((t) => window.clearTimeout(t));
      running.current.forEach((a) => a.cancel());
    },
    [],
  );

  useEffect(() => {
    const onResize = () => {
      if (phaseRef.current === 'checking') reset(false);
    };
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && phaseRef.current === 'ok') reset(true);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onEsc);
    };
  }, [reset]);

  const leaveError = () => {
    if (phaseRef.current !== 'error') return false;
    commit(Array.from({ length: digitCount }, () => ''), []);
    setPhase('filling');
    setErrorText('');
    return true;
  };

  const distribute = (str: string, from: number) => {
    const chars = str.slice(0, digitCount).split('');
    const start = chars.length >= digitCount ? 0 : from;
    const next = [...valsRef.current];
    const anims: DigitAnim[] = [];
    let i = start;
    for (const ch of chars) {
      if (i >= digitCount) break;
      anims.push({ i, prev: next[i], next: ch, delay: (i - start) * 60 });
      next[i] = ch;
      i += 1;
    }
    commit(next, anims);
    setPhase('filling');
    focusSlot(Math.min(i, digitCount - 1));
    maybeSubmit();
  };

  const onChange = (i: number, raw: string) => {
    const wasError = leaveError();
    const old = wasError ? '' : valsRef.current[i];
    const typed = raw.replace(/\D/g, '');
    if (!typed) {
      if (old)
        commit(
          valsRef.current.map((v, k) => (k === i ? '' : v)),
          [{ i, prev: old, next: '', delay: 0 }],
        );
      setPhase('filling');
      return;
    }
    let ch = typed;
    if (old && typed.length === old.length + 1)
      ch = typed.startsWith(old) ? typed.slice(old.length) : typed.slice(0, 1);
    if (ch.length > 1) {
      distribute(ch, wasError ? 0 : i);
      return;
    }
    const at = wasError ? 0 : i;
    const next = valsRef.current.map((v, k) => (k === at ? ch : v));
    commit(next, [{ i: at, prev: wasError ? '' : old, next: ch, delay: 0 }]);
    setPhase('filling');
    if (at < digitCount - 1) {
      const after = next.findIndex((v, k) => k > at && !v);
      const before = next.findIndex((v) => !v);
      focusSlot(after !== -1 ? after : before !== -1 ? before : at + 1);
    }
    maybeSubmit();
  };

  const clearAt = (i: number) => {
    const old = valsRef.current[i];
    if (!old) return;
    commit(
      valsRef.current.map((v, k) => (k === i ? '' : v)),
      [{ i, prev: old, next: '', delay: 0 }],
    );
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case 'Backspace':
        e.preventDefault();
        if (leaveError()) {
          focusSlot(0);
          return;
        }
        if (valsRef.current[i]) clearAt(i);
        else if (i > 0) {
          clearAt(i - 1);
          focusSlot(i - 1);
        }
        setPhase('filling');
        break;
      case 'Delete':
        e.preventDefault();
        if (leaveError()) {
          focusSlot(0);
          return;
        }
        clearAt(i);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        focusSlot(i - 1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        focusSlot(i + 1);
        break;
      case 'Home':
        e.preventDefault();
        focusSlot(0);
        break;
      case 'End':
        e.preventDefault();
        focusSlot(firstEmpty());
        break;
      default:
        break;
    }
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    const only = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!only) return;
    e.preventDefault();
    const wasError = leaveError();
    distribute(only, wasError ? 0 : i);
  };

  const onFocus = (i: number) => {
    inputRefs.current[i]?.select();
    const target = firstEmpty();
    if (redirecting.current || valsRef.current.every(Boolean) || i <= target) return;
    redirecting.current = true;
    focusSlot(target);
    requestAnimationFrame(() => {
      redirecting.current = false;
    });
  };

  const onContinueClick = () => {
    reset(true);
    onContinue?.();
  };

  const busy = disabled || phase === 'checking' || phase === 'ok';
  const titleId = `${uid}-title`;
  const helpId = `${uid}-help`;
  const errId = `${uid}-err`;
  const errMsg = phase === 'error' ? errorText || DEFAULT_ERROR : '';

  const sheetClass = [
    'qo',
    'qo-sheet',
    'relative',
    'w-full',
    'max-w-[420px]',
    embedded ? 'qo--embedded' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={sheetClass}
      data-theme={theme}
      data-state={phase}
      data-digits={digitCount}
      data-fold={foldEnabled ? 'true' : 'false'}
      data-wired={wired ? '' : undefined}
      data-reduced={reduced ? '' : undefined}
      data-success-ui={successUi}
      aria-label="Verification code"
    >
      <span className="qo-grabber" aria-hidden="true" />

      <form className="qo-form" onSubmit={onSubmit} noValidate>
        <h2 className="qo-title" id={titleId}>
          <span className="qo-swap qo-swap--idle">Verify your identity</span>
          <span className="qo-swap qo-swap--ok" aria-hidden={phase !== 'ok'}>
            Verified successfully
          </span>
        </h2>
        <p className="qo-sub">
          <span className="qo-swap qo-swap--idle">
            Enter the {digitCount}-digit code we sent to <b>{destination}</b>.
          </span>
          <span className="qo-swap qo-swap--ok" aria-hidden={phase !== 'ok'}>
            Your verification is complete.
          </span>
        </p>

        <div ref={wrapRef} className="qo-wrap">
          {foldEnabled ? (
            <div className="qo-wire" aria-hidden="true">
              {WIRES.map((w, i) => (
                <span
                  key={w}
                  ref={(el) => {
                    wireRefs.current[i] = el;
                  }}
                  className="qo-bar"
                />
              ))}
            </div>
          ) : null}

          <div
            className="qo-code"
            role="group"
            aria-labelledby={titleId}
            aria-describedby={`${helpId} ${errId}`}
          >
            {vals.map((v, i) => (
              <label
                key={i}
                ref={(el) => {
                  slotRefs.current[i] = el;
                }}
                className="qo-slot"
                data-filled={v ? '' : undefined}
              >
                <span className="sr-only">
                  Digit {i + 1} of {digitCount}
                </span>
                <input
                  ref={(el) => {
                    inputRefs.current[i] = el;
                  }}
                  className="qo-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={digitCount}
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  enterKeyHint="done"
                  value={v}
                  disabled={busy}
                  aria-invalid={phase === 'error' ? true : undefined}
                  onChange={(e) => onChange(i, e.target.value)}
                  onKeyDown={(e) => onKeyDown(i, e)}
                  onPaste={(e) => onPaste(i, e)}
                  onFocus={() => onFocus(i)}
                />
                <span
                  ref={(el) => {
                    winRefs.current[i] = el;
                  }}
                  className="qo-win"
                  aria-hidden="true"
                >
                  <span
                    ref={(el) => {
                      digitRefs.current[i] = el;
                    }}
                    className="qo-digit"
                  >
                    {v}
                  </span>
                </span>
                <span
                  ref={(el) => {
                    glowRefs.current[i] = el;
                  }}
                  className="qo-glow"
                  aria-hidden="true"
                />
                <svg
                  ref={(el) => {
                    sparkRefs.current[i] = el;
                  }}
                  className="qo-spark"
                  viewBox="0 0 64 64"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect
                    ref={(el) => {
                      arcRefs.current[i] = el;
                    }}
                    className="qo-arc"
                    x="1"
                    y="1"
                    width="62"
                    height="62"
                    rx="15"
                    pathLength={1}
                    strokeLinecap="round"
                  />
                </svg>
              </label>
            ))}
          </div>

          <div className="qo-seal" aria-hidden="true">
            <span className="qo-ring" />
            <span className="qo-ring qo-ring--wide" />
            <span className="qo-tile">
              <span className="qo-sheen" />
              <svg viewBox="0 0 40 40" fill="none" focusable="false">
                <path
                  className="qo-check"
                  d="M11 20.5 L17.5 27 L29 15"
                  pathLength={1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </div>

          <div ref={burstRef} className="qo-burst" aria-hidden="true" />
        </div>

        <p className="qo-err" id={errId}>
          {errMsg}
        </p>

        <div className="qo-actions">
          {hintVisible ? (
            <p className="qo-foot" id={helpId} aria-hidden={phase === 'ok'}>
              <span className="sr-only">
                {digitCount} digits. Paste the full code into any box.{' '}
              </span>
              <span>
                Use code <b>{expected}</b>
              </span>
            </p>
          ) : (
            <p className="qo-foot" id={helpId} aria-hidden={phase === 'ok'}>
              <span className="sr-only">Paste the full code into any box. </span>
              <span>Didn&apos;t get it? Resend below.</span>
            </p>
          )}
          <div className="qo-done" inert={phase !== 'ok'}>
            <span className="qo-secure">
              <Lock className="size-4" aria-hidden="true" strokeWidth={2} />
              Verified and secure
            </span>
            <button ref={continueRef} type="button" className="qo-cta" onClick={onContinueClick}>
              Continue
            </button>
          </div>
        </div>

        <button type="submit" className="sr-only" disabled={busy}>
          Verify code
        </button>
      </form>

      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}

export { QuartoOtpField };