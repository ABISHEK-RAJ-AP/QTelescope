import { Accessibility, Bell, Database, Monitor, Moon, Shield, SlidersHorizontal, Sun, User, KeyRound } from 'lucide-react';

export const THEME_OPTIONS = [
  { id: 'light', label: 'Light', hint: 'Light appearance', icon: Sun },
  { id: 'dark', label: 'Dark', hint: 'Dark appearance', icon: Moon },
  { id: 'system', label: 'System', hint: 'Follow system appearance', icon: Monitor },
];

export const NAV_GROUPS = [
  {
    title: 'Account',
    items: [
      { id: 'profile', label: 'Personal information', icon: User },
      { id: 'security', label: 'Security', icon: Shield },
      { id: 'access', label: 'My access', icon: KeyRound },
    ],
  },
  {
    title: 'Personalization',
    items: [
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'appearance', label: 'Appearance', icon: Sun },
      { id: 'workspace', label: 'Workspace', icon: SlidersHorizontal },
      { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
    ],
  },
  {
    title: 'Data',
    items: [
      { id: 'privacy', label: 'Data & privacy', icon: Database },
    ],
  },
];

export const PREF_DEFAULTS = {
  timezone: 'Asia/Kolkata', date_format: 'ist', display_density: 'comfortable', landing_page: 'overview', default_alerts_view: 'alerts',
  notify_critical: true, notify_warning: true, notify_incidents: true, notify_comments: true,
};

export const NOTIFY_GROUPS = [
  {
    title: 'Critical & operational',
    rows: [
      ['notify_critical', 'Critical alerts', 'Critical quantum hardware and fleet health events.'],
      ['notify_warning', 'Warning alerts', 'Degraded qubits and calibration aging.'],
      ['notify_incidents', 'Incidents', 'Assignments, status changes, and escalations.'],
    ],
  },
  {
    title: 'Collaboration',
    rows: [
      ['notify_comments', 'Comments', 'Thread replies and investigation notes.'],
    ],
  },
];

export function initials(name, username) {
  const parts = String(name || username || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(username || 'U').slice(0, 2).toUpperCase();
}

export function profileSnapshot(p) {
  return JSON.stringify({
    full_name: p?.full_name || '',
    email: p?.email || '',
    org: p?.org || '',
    designation: p?.designation || '',
  });
}

export function prefsSnapshot(p, theme) {
  return JSON.stringify({
    timezone: p?.timezone || 'Asia/Kolkata',
    date_format: p?.date_format || 'ist',
    display_density: p?.display_density || 'comfortable',
    landing_page: p?.landing_page || 'overview',
    default_alerts_view: p?.default_alerts_view || 'alerts',
    theme: theme || p?.theme || 'light',
  });
}
