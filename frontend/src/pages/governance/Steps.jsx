import React from 'react';
import { Check } from 'lucide-react';

/** Breadcrumb of steps. Earlier steps are clickable; later ones unlock as you go. */
export function Steps({ steps, current, reached, onGo }) {
  return (
    <ol className="gv-crumbs">
      {steps.map((label, i) => (
        <li key={label} className={i === current ? 'is-current' : i < current ? 'is-done' : ''}>
          <button type="button" disabled={i > reached} aria-current={i === current ? 'step' : undefined} onClick={() => onGo(i)}>
            <span className="gv-crumbs__n">{i < current ? <Check size={12} aria-hidden /> : i + 1}</span>{label}
          </button>
        </li>
      ))}
    </ol>
  );
}
