import { useId, type CSSProperties } from "react";
import './quantum-hub.css';

/**
 * Q-TeleScope hub hero: logo hub + 4 provider nodes, scan sweep, orbit rings,
 * data packets flowing along circuit-style traces. Pure SVG + CSS (+ SMIL packets).
 * Zero dependencies. Honors prefers-reduced-motion and light/dark themes.
 */

const CX = 240;
const CY = 210;
const HUB_R = 66;
const RING_A = 96;
const RING_B = 124;

type IconKey = "cloud" | "cpu" | "server" | "atom";

const SATELLITES: { id: string; label: string; icon: IconKey; x: number; y: number }[] = [
  { id: "cloud", label: "Cloud", icon: "cloud", x: 72, y: 76 },
  { id: "sim", label: "Simulator", icon: "cpu", x: 408, y: 76 },
  { id: "onprem", label: "On-prem", icon: "server", x: 72, y: 344 },
  { id: "ion", label: "Ion", icon: "atom", x: 408, y: 344 },
];

const css = (vars: Record<string, string>) => vars as CSSProperties;

const polar = (r: number, deg: number) => {
  const t = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(t), CY + r * Math.sin(t)] as const;
};

/** Pie wedge from the hub centre; a1 < a2 (degrees), drawn clockwise. */
const wedge = (r: number, a1: number, a2: number) => {
  const [x1, y1] = polar(r, a1);
  const [x2, y2] = polar(r, a2);
  return `M${CX} ${CY}L${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z`;
};

/** Circuit-style S-curve between a satellite and the hub. */
const trace = (sx: number, sy: number, reverse = false) => {
  const mx = (sx + CX) / 2;
  return reverse
    ? `M${CX} ${CY}C${mx} ${CY} ${mx} ${sy} ${sx} ${sy}`
    : `M${sx} ${sy}C${mx} ${sy} ${mx} ${CY} ${CX} ${CY}`;
};

function Icon({ name }: { name: IconKey }) {
  switch (name) {
    case "cloud":
      return <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />;
    case "cpu":
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2" />
        </>
      );
    case "server":
      return (
        <>
          <rect x="2" y="2" width="20" height="8" rx="2" />
          <rect x="2" y="14" width="20" height="8" rx="2" />
          <path d="M6 6h.01M6 18h.01" />
        </>
      );
    case "atom":
      return (
        <>
          <circle cx="12" cy="12" r="1" />
          <path d="M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z" />
          <path d="M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z" />
        </>
      );
  }
}

export interface QuantumHubHeroProps {
  /** Transparent PNG of the Q mark (see q-mark.png). */
  logoSrc?: string;
  className?: string;
}

export function QuantumHubHero({
  logoSrc = "/brand/q-mark.png",
  className = "",
}: QuantumHubHeroProps) {
  const uid = useId().replace(/:/g, "");
  const glow = `${uid}-glow`;
  const ring = `${uid}-ring`;
  const sweepOpacity = [0.22, 0.15, 0.09, 0.04];

  return (
    <div
      className={`qh ${className}`}
      role="img"
      aria-label="Q-TeleScope connects cloud providers, simulators, on-premises systems and ion-trap hardware into one unified view"
    >
      <svg viewBox="0 0 480 420" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={glow}>
            <stop offset="0" style={{ stopColor: "var(--qh-accent)", stopOpacity: 0.32 }} />
            <stop offset="1" style={{ stopColor: "var(--qh-accent)", stopOpacity: 0 }} />
          </radialGradient>
          <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--qh-accent)" }} />
            <stop offset="1" style={{ stopColor: "var(--qh-accent-2)" }} />
          </linearGradient>
        </defs>

        {/* scan sweep (trailing wedges fade behind a bright leading edge) */}
        <g className="qh-fade" style={css({ "--d": "0.2s" })}>
          <g className="qh-rot qh-sweep" style={{ animationDuration: "9s" }}>
            {sweepOpacity.map((o, i) => (
              <path
                key={i}
                className="qh-wedge"
                d={wedge(RING_B, -(i + 1) * 9, -i * 9)}
                style={{ opacity: o }}
              />
            ))}
            <line className="qh-sweep-edge" x1={CX} y1={CY} x2={CX + RING_B} y2={CY} />
          </g>
        </g>

        {/* orbit rings + orbiting dots */}
        <g className="qh-fade" style={css({ "--d": "0.3s" })}>
          <g className="qh-rot" style={{ animationDuration: "70s" }}>
            <circle className="qh-ring qh-ring-a" cx={CX} cy={CY} r={RING_A} />
            <circle className="qh-orbit-dot qh-sm" cx={CX - RING_A} cy={CY} r={2.5} />
          </g>
          <g className="qh-rot qh-rev" style={{ animationDuration: "26s" }}>
            <circle className="qh-ring qh-ring-b" cx={CX} cy={CY} r={RING_B} />
            <circle className="qh-orbit-dot" cx={CX + RING_B} cy={CY} r={3.5} />
          </g>
        </g>

        {/* connections + data packets */}
        <g className="qh-fade" style={css({ "--d": "0.45s" })}>
          {SATELLITES.map((s, i) => (
            <g key={s.id}>
              <path className="qh-line-base" d={trace(s.x, s.y)} />
              <path className="qh-line-flow" d={trace(s.x, s.y)} />

              {/* telemetry: satellite -> hub */}
              <g className="qh-packet">
                <circle className="qh-packet-halo qh-tele" r="9" />
                <circle className="qh-packet-core qh-tele" r="3.2" />
                <animateMotion
                  dur="3.4s"
                  begin={`${(i * 0.6).toFixed(1)}s`}
                  repeatCount="indefinite"
                  path={trace(s.x, s.y)}
                  calcMode="spline"
                  keyTimes="0;1"
                  keySplines="0.45 0 0.25 1"
                />
              </g>

              {/* control: hub -> satellite */}
              <g className="qh-packet">
                <circle className="qh-packet-halo qh-ctl" r="8" />
                <circle className="qh-packet-core qh-ctl" r="2.8" />
                <animateMotion
                  dur="3.4s"
                  begin={`${(i * 0.6 + 1.7).toFixed(1)}s`}
                  repeatCount="indefinite"
                  path={trace(s.x, s.y, true)}
                  calcMode="spline"
                  keyTimes="0;1"
                  keySplines="0.45 0 0.25 1"
                />
              </g>
            </g>
          ))}
        </g>

        {/* satellites */}
        {SATELLITES.map((s, i) => (
          <g key={s.id} className="qh-in" style={css({ "--d": `${0.55 + i * 0.12}s` })}>
            <g className="qh-float qh-node" style={css({ "--f": `${i * 0.9}s` })}>
              <circle cx={s.x} cy={s.y} r={50} fill={`url(#${glow})`} opacity={0.55} />
              <circle className="qh-sat" cx={s.x} cy={s.y} r={30} />
              <g
                className="qh-ico"
                transform={`translate(${s.x - 13.2} ${s.y - 13.2}) scale(1.1)`}
              >
                <Icon name={s.icon} />
              </g>
              <circle className="qh-ok-halo" cx={s.x + 21} cy={s.y - 21} r={4.5} />
              <circle className="qh-ok" cx={s.x + 21} cy={s.y - 21} r={4.5} />
              <text className="qh-label" x={s.x} y={s.y + 52}>
                {s.label}
              </text>
            </g>
          </g>
        ))}

        {/* hub */}
        <g className="qh-in" style={css({ "--d": "0.15s" })}>
          <circle cx={CX} cy={CY} r={HUB_R + 38} fill={`url(#${glow})`} />
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              className="qh-pulse"
              cx={CX}
              cy={CY}
              r={HUB_R}
              style={{ animationDelay: `${i * 1.3}s` }}
            />
          ))}
          <circle className="qh-hub" cx={CX} cy={CY} r={HUB_R} stroke={`url(#${ring})`} />
          <image
            href={logoSrc}
            x={CX - 50}
            y={CY - 50}
            width={100}
            height={100}
            preserveAspectRatio="xMidYMid meet"
          />
          <rect className="qh-pill" x={CX - 62} y={288} width={124} height={38} rx={19} />
          <text className="qh-label qh-hub-title" x={CX} y={305}>
            Q-TeleScope
          </text>
          <text className="qh-sub" x={CX} y={318}>
            Unified view
          </text>
        </g>
      </svg>
    </div>
  );
}
