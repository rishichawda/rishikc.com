import { cursorGated } from '../shell';

let teardown: (() => void) | undefined;
/** Labels closer than this many pixels on the rail would overlap. */
const LABEL_GAP = 12;
// A resting bracket is dimmed by its line color only: dimming the whole element would dim the year labels below text contrast.
const DIM ='color-mix(in srgb, var(--color-text) 35%, transparent)';

// Career: a year rail down the left edge, in the page's own coordinates so it scrolls with the roles. Each role gets a bracket
// from its own top to its own bottom, with the year it ended at the top and the year it started at the bottom; hovering a role
// lights its bracket. Roles carry `data-start` and `data-end` as ISO dates; an empty `data-end` means the role is current.
export function initCareerRuler(): void {
  teardown?.();
  teardown = undefined;
  const roles = [...document.querySelectorAll<HTMLElement>('[data-start]')];
  if (roles.length === 0 || cursorGated() || innerWidth < 900) return;

  const year = (iso: string) => String(new Date(iso).getUTCFullYear());
  const rail = document.createElement('div');
  rail.dataset.careerRail = '';
  Object.assign(rail.style, { position: 'absolute', left: '0', top: '0', width: '44px', zIndex: '40', pointerEvents: 'none' });

  const labels: { el: HTMLElement; bracket: number; edge: 'top' | 'bottom' }[] = [];
  const label = (text: string, edge: 'top' | 'bottom') => {
    const el = document.createElement('span');
    el.dataset.careerYear = '';
    el.textContent = text;
    Object.assign(el.style, { position: 'absolute', right: '12px', [edge]: '-6px', font: '500 9.5px var(--font-mono)', color: 'var(--color-text)', whiteSpace: 'nowrap' });
    return el;
  };
  const brackets = roles.map((role, index) => {
    const bracket = document.createElement('div');
    Object.assign(bracket.style, {
      position: 'absolute',
      left: '34px',
      width: '8px',
      boxSizing: 'border-box',
      border: `1.5px solid ${DIM}`,
      borderRight: '0',
    });
    const top = label(role.dataset.end ? year(role.dataset.end) : 'Now', 'top');
    const bottom = label(year(role.dataset.start!), 'bottom');
    labels.push({ el: top, bracket: index, edge: 'top' }, { el: bottom, bracket: index, edge: 'bottom' });
    bracket.append(top, bottom);
    rail.append(bracket);
    return bracket;
  });
  document.body.append(rail);

  // Place each bracket on its role. The rail sits at the page origin, so a role's page position is its offset from the rail.
  const place = () => {
    const origin = rail.getBoundingClientRect();
    roles.forEach((role, i) => {
      const box = role.getBoundingClientRect();
      brackets[i].style.top = `${box.top - origin.top}px`;
      brackets[i].style.height = `${box.height}px`;
    });
    // Neighbouring roles share a boundary year, so two labels land in the same place: show the first and hide the rest. The
    // hidden ones keep their text, so a lit bracket still names both of its years.
    const shown: number[] = [];
    labels
      .map((entry) => ({ entry, y: parseFloat(brackets[entry.bracket].style.top) + (entry.edge === 'bottom' ? parseFloat(brackets[entry.bracket].style.height) : 0) }))
      .sort((a, b) => a.y - b.y)
      .forEach(({ entry, y }) => {
        const crowded = shown.some((other) => Math.abs(other - y) < LABEL_GAP);
        entry.el.style.visibility = crowded ? 'hidden' : 'visible';
        if (!crowded) shown.push(y);
      });
  };
  place();
  const observer = new ResizeObserver(place);
  observer.observe(document.body);
  void document.fonts?.ready.then(place);

  const listeners = new AbortController();
  let lit: HTMLElement | null = null;
  const light = (bracket: HTMLElement | null) => {
    if (bracket === lit) return;
    lit?.removeAttribute('data-career-span');
    if (lit) lit.style.borderColor = DIM;
    lit = bracket;
    if (bracket) {
      bracket.setAttribute('data-career-span', '');
      bracket.style.borderColor = 'var(--color-text)';
    }
  };
  document.addEventListener(
    'mouseover',
    (e) => {
      const role = (e.target as Element | null)?.closest<HTMLElement>('[data-start]');
      light(role ? brackets[roles.indexOf(role)] : null);
    },
    { signal: listeners.signal },
  );

  const stop = () => {
    listeners.abort();
    observer.disconnect();
    rail.remove();
    document.removeEventListener('astro:before-swap', stop);
  };
  document.addEventListener('astro:before-swap', stop);
  teardown = stop;
}
