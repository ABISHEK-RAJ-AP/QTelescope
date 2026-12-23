import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Repeat, X } from 'lucide-react';
import { CONSOLE_TOUR_STEPS } from '@/lib/consoleTour';
import './onboarding.css';

const SPEEDS = { Slow: 1.5, Normal: 1, Fast: 0.65 };
const WAIT_TRIES = 25;

/** Time to read a step: a base plus roughly 180 words a minute. */
const readingMs = (step, speed) => Math.round((2500 + `${step.title} ${step.body}`.split(/\s+/).length * 330) * SPEEDS[speed]);

const EDGE = 8;

/** Height of the sticky page header, so a highlight is not scrolled under it. */
const headerBottom = () => Math.max(EDGE, document.querySelector('.app-page-head')?.getBoundingClientRect().bottom || 0);

/** The highlight never reaches under the walkthrough bar. */
function measureTarget(el, barHeight) {
  const rect = el.getBoundingClientRect();
  const floor = window.innerHeight - barHeight - EDGE;
  const top = Math.min(Math.max(EDGE, rect.top - EDGE), floor - 40);
  const left = Math.max(EDGE, rect.left - EDGE);
  return {
    top,
    left,
    width: Math.max(40, Math.min(rect.right + EDGE, window.innerWidth - EDGE) - left),
    height: Math.max(40, Math.min(rect.bottom + EDGE, floor) - top),
  };
}

/** Bring the element between the page header and the bar. */
function reveal(el, barHeight) {
  const top = headerBottom() + EDGE;
  const fits = el.getBoundingClientRect().height <= window.innerHeight - top - barHeight - EDGE;
  el.style.scrollMarginTop = `${top}px`;
  el.style.scrollMarginBottom = `${barHeight + EDGE * 2}px`;
  el.scrollIntoView({ block: fits ? 'nearest' : 'start', inline: 'nearest' });
  el.style.scrollMarginTop = '';
  el.style.scrollMarginBottom = '';
}

export function ProductTour({ open, steps = CONSOLE_TOUR_STEPS, autoPlay = false, onClose, onStep }) {
  const [index, setIndex] = useState(0);
  const [spot, setSpot] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [speed, setSpeed] = useState('Normal');
  const boxRef = useRef(null);
  const direction = useRef(1);
  const notified = useRef('');

  const step = steps[index];

  const move = useCallback((by) => {
    direction.current = by;
    setIndex((i) => {
      const next = i + by;
      if (next < 0) return 0;
      if (next >= steps.length) return loop ? 0 : i;
      return next;
    });
  }, [steps.length, loop]);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setSpot(null);
    setPlaying(autoPlay);
    setLoop(autoPlay);
    direction.current = 1;
    notified.current = '';
  }, [open, autoPlay, steps]);

  useEffect(() => {
    if (!open || !step) return;
    const key = `${index}:${step.target}`;
    if (notified.current === key) return;
    notified.current = key;
    onStep?.(step);
  }, [open, step, index, onStep]);

  const barHeight = () => boxRef.current?.offsetHeight || 120;
  const place = useCallback((el) => setSpot(measureTarget(el, barHeight())), []);

  // The page and sidebar make room for the bar instead of being covered by it.
  useLayoutEffect(() => {
    const bar = boxRef.current;
    if (!open || !bar) return undefined;
    const root = document.documentElement;
    const fit = () => root.style.setProperty('--tour-bar-h', `${bar.offsetHeight}px`);
    fit();
    document.body.classList.add('tour-open');
    const watch = new ResizeObserver(fit);
    watch.observe(bar);
    return () => {
      watch.disconnect();
      document.body.classList.remove('tour-open');
      root.style.removeProperty('--tour-bar-h');
    };
  }, [open]);

  // Find the element once the page has drawn it; pass over steps whose element never appears.
  useLayoutEffect(() => {
    if (!open || !step) return undefined;
    setSpot(null);
    let tries = 0;
    const look = () => {
      const el = document.querySelector(step.target);
      if (el && el.getBoundingClientRect().height > 0) {
        window.clearInterval(timer);
        reveal(el, barHeight());
        place(el);
        return;
      }
      tries += 1;
      if (tries < WAIT_TRIES) return;
      window.clearInterval(timer);
      const atEdge = direction.current > 0 ? index >= steps.length - 1 && !loop : index === 0;
      if (!atEdge) move(direction.current);
    };
    const timer = window.setInterval(look, 120);
    return () => window.clearInterval(timer);
  }, [open, step, index, steps.length, loop, move, place]);

  useEffect(() => {
    if (!open || !step) return undefined;
    const follow = () => { const el = document.querySelector(step.target); if (el) place(el); };
    window.addEventListener('resize', follow, { passive: true });
    window.addEventListener('scroll', follow, { passive: true, capture: true });
    // Content that loads late moves the element.
    const settle = window.setTimeout(() => {
      const el = document.querySelector(step.target);
      if (el) { reveal(el, barHeight()); place(el); }
    }, 900);
    return () => {
      window.clearTimeout(settle);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [open, step, place]);

  const ready = Boolean(spot);
  const atEnd = index >= steps.length - 1;
  const duration = step ? readingMs(step, speed) : 0;

  useEffect(() => {
    if (!open || !playing || !ready) return undefined;
    const timer = window.setTimeout(() => (atEnd && !loop ? setPlaying(false) : move(1)), duration);
    return () => window.clearTimeout(timer);
  }, [open, playing, ready, atEnd, loop, duration, move, index]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') move(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') move(-1);
      else if (e.key === ' ') setPlaying((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, move]);

  if (!open || !step) return null;

  const chapters = steps.reduce((out, s, i) => (out.some((c) => c.name === s.chapter) ? out : [...out, { name: s.chapter, at: i }]), []);

  return (
    <div className="product-tour-root" role="dialog" aria-modal="true" aria-label="Walkthrough">
      {/* A stray click during a demonstration must not end the walkthrough. */}
      <div className="product-tour-backdrop" aria-hidden />
      {spot && <div className="product-tour-spotlight" style={spot} />}
      <div ref={boxRef} className="product-tour-popover">
        <div className="product-tour-popover__bar" aria-hidden>
          {playing && ready ? <span key={`${index}-${speed}`} style={{ animationDuration: `${duration}ms` }} /> : null}
        </div>
        <div className="product-tour-popover__top">
          {chapters.length > 1 ? (
            <select aria-label="Jump to page" value={step.chapter} onChange={(e) => { direction.current = 1; setIndex(chapters.find((c) => c.name === e.target.value).at); }}>
              {chapters.map((c) => <option key={c.name}>{c.name}</option>)}
            </select>
          ) : <span>{step.chapter}</span>}
          <span className="product-tour-popover__progress">{index + 1} / {steps.length}</span>
        </div>
        <div className="product-tour-popover__text" aria-live="polite">
          <h3>{step.title}</h3>
          <p>{step.body}</p>
        </div>
        <div className="product-tour-popover__foot">
          <div className="product-tour-popover__actions">
            <button type="button" className="btn btn-secondary btn--xs" aria-pressed={playing} title="Space" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />} {playing ? 'Pause' : 'Play'}
            </button>
            <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(e.target.value)}>{Object.keys(SPEEDS).map((k) => <option key={k}>{k}</option>)}</select>
            <button type="button" className={`product-tour-popover__icon${loop ? ' is-on' : ''}`} aria-pressed={loop} aria-label="Repeat from the start" title="Repeat from the start" onClick={() => setLoop((v) => !v)}><Repeat size={15} /></button>
          </div>
          <div className="product-tour-popover__actions">
            <button type="button" className="btn btn-secondary btn--xs" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={14} aria-hidden /> Back</button>
            <button type="button" className="btn btn-primary btn--xs" onClick={() => (atEnd && !loop ? onClose?.() : move(1))}>{atEnd && !loop ? 'Done' : 'Next'} <ChevronRight size={14} aria-hidden /></button>
            <button type="button" className="product-tour-popover__icon" aria-label="Close walkthrough" title="Close (Esc)" onClick={() => onClose?.()}><X size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
