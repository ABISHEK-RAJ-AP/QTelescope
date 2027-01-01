/** Turns the page walkthroughs into tour steps: the whole console, a short first run, or one page. */

import { WALKTHROUGHS } from './walkthroughs.js';
import { reservationsOn } from './previewFlags.js';

const SIDEBAR = {
  target: '[data-tour="sidebar-nav"]', path: '/app/overview', chapter: 'Start', nav: 'home',
  title: 'What this is', body: 'A control room for quantum computers from different providers: watch their health, act on problems, and manage who uses them.',
};
const DOCK = {
  target: '[data-tour="quick-actions-dock"]', path: '/app/overview', chapter: 'Finish', nav: 'home',
  title: 'Run this again', body: 'Open Guided tour in the lower-right shortcuts to replay the whole tour or to explain only the page you are on.',
};

// Pages without their own sidebar row highlight the page itself.
const intro = (p) => ({ target: `[data-tour="nav-${p.nav}"], .page-enter`, path: p.path, nav: p.nav, branch: p.branch, chapter: p.title, title: p.title, body: p.intro });
const detail = (p) => p.steps.map((step) => ({ ...step, path: p.path, nav: p.nav, branch: p.branch, chapter: p.title }));

function assertTourContract(steps) {
  for (const s of steps) {
    if (!s.target || !s.title || !s.body || !s.path) {
      throw new Error(`console tour step incomplete: ${s.target || '(missing target)'}`);
    }
  }
}

export const CONSOLE_TOUR_STEPS = [SIDEBAR, ...WALKTHROUGHS.flatMap((p) => [intro(p), ...detail(p)]), DOCK];

/** `overview` keeps one step per page, for someone signing in for the first time. */
export function filterConsoleTourSteps(user, canSeeNavItem, { overview = false } = {}) {
  const pages = WALKTHROUGHS.filter((p) => (p.optional !== 'reservations' || reservationsOn()) && canSeeNavItem(user, p.nav));
  return [SIDEBAR, ...pages.flatMap((p) => (overview ? [intro(p)] : [intro(p), ...detail(p)])), DOCK];
}

/** Steps for the page at this location, or [] when it has no walkthrough. */
export function pageTourSteps(pathname, search = '') {
  const view = new URLSearchParams(search).get('view');
  const found = WALKTHROUGHS.find((p) => p.path === (view ? `${pathname}?view=${view}` : pathname))
    || WALKTHROUGHS.find((p) => p.path === pathname);
  if (!found) return [];
  const head = { target: '.page-enter', path: `${pathname}${search}`, chapter: found.title, title: found.title, body: found.intro };
  return [head, ...detail(found).map((step) => ({ ...step, path: `${pathname}${search}` }))];
}

assertTourContract(CONSOLE_TOUR_STEPS);
