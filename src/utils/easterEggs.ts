/**
 * Easter Eggs — discoverable delights tucked into natural interactions.
 * Rules: additive only, no external libs, respect prefers-reduced-motion, lightweight.
 */

import { pickEntry } from './curious';
import type { SearchItem } from './search';

const REDUCED_MOTION = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ─────────────────────────────────────────────────
 * Tier 1 #3: Article Completion Celebration
 * Trigger: Reading progress hits 100% on articles ≥ 8 min
 * Effect: CSS confetti dots + "🎉 You made it!" text
 * ───────────────────────────────────────────────── */
const ROLL_WAIT_MS = 1500; // how long to wait for the progress box to come into view before the line below the essay is used

function initArticleCelebration(): void {
  // The progress bar in the table of contents; articles without a contents list have none.
  const bar = document.querySelector<HTMLElement>('[data-reading-progress] [role="progressbar"]');
  if (!bar) return;

  // Parse reading time from the meta — looks for "X min read"
  const metaEl = document.querySelector('.article-meta');
  if (!metaEl) return;
  const metaText = metaEl.textContent || '';
  const match = metaText.match(/(\d+)\s*min/);
  if (!match || parseInt(match[1], 10) < 8) return;

  let celebrated = false;

  const observer = new MutationObserver(() => {
    if (celebrated) return;
    const value = parseInt(bar.getAttribute('aria-valuenow') || '0', 10);
    if (value >= 98) {
      celebrated = true;
      observer.disconnect();
      // Where the progress box is on screen the scene plays in it; elsewhere (a narrow window, or a rail that has
      // already scrolled away at the end of the essay) it is the line below the essay.
      const box = bar.closest<HTMLElement>('[data-reading-progress]');
      const fullyVisible = () => {
        const rect = box?.getBoundingClientRect();
        return !!rect && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
      };
      if (!box || box.getClientRects().length === 0) {
        showCelebration();
      } else if (fullyVisible()) {
        showFilmRoll(box);
      } else {
        // The rail can be taller than the window, so the box may only come into view at the very end of the essay.
        const waitForBox = new IntersectionObserver((entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          waitForBox.disconnect();
          clearTimeout(giveUp);
          showFilmRoll(box);
        }, { threshold: 1 });
        const giveUp = window.setTimeout(() => {
          waitForBox.disconnect();
          showCelebration();
        }, ROLL_WAIT_MS);
        waitForBox.observe(box);
      }
    }
  });

  observer.observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'] });
}

function showCelebration(): void {
  const articleBody = document.getElementById('article-body');
  if (!articleBody) return;

  // Create celebration container
  const container = document.createElement('div');
  container.className = 'article-celebration';
  container.setAttribute('aria-live', 'polite');

  // "You made it!" text
  const text = document.createElement('p');
  text.className = 'celebration-text';
  text.textContent = '🎉 You made it!';
  container.appendChild(text);

  // Confetti dots (CSS-only animation)
  if (!REDUCED_MOTION) {
    const confettiContainer = document.createElement('div');
    confettiContainer.className = 'celebration-confetti';
    confettiContainer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 12; i++) {
      const dot = document.createElement('span');
      dot.className = 'confetti-dot';
      dot.style.setProperty('--i', String(i));
      confettiContainer.appendChild(dot);
    }
    container.appendChild(confettiContainer);
  }

  articleBody.insertAdjacentElement('afterend', container);

  // Fade out after 3s
  setTimeout(() => {
    container.style.opacity = '0';
    setTimeout(() => container.remove(), 500);
  }, 3000);
}

/* ─────────────────────────────────────────────────
 * Film roll wrap
 * Trigger: reaching the end of a long essay while the progress box in the contents rail is on screen
 * Effect: the box becomes a film strip; its frames are exposed one by one, then the box flashes, pops,
 *         rings out and bursts confetti, and it stays as a finished roll with a line saying the essay is read
 *         (the box's own bar, label and value are hidden by CSS)
 * ───────────────────────────────────────────────── */
const ROLL_FRAMES = 12;
const ROLL_START_MS = 500; // the strip slides in first, then the frames are exposed
const ROLL_STEP_MS = 110;
const ROLL_BURST_MS = ROLL_START_MS + ROLL_FRAMES * ROLL_STEP_MS; // the flash, pop, rings and confetti
const ROLL_CONFETTI = 34;
const ROLL_MESSAGE = "You've read the whole essay.";

function showFilmRoll(box: HTMLElement): void {
  const svgNs = 'http://www.w3.org/2000/svg';
  const shape = (name: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(svgNs, name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };

  const roll = document.createElement('div');
  roll.className = 'film-roll';

  const strip = shape('svg', { viewBox: '0 0 180 44', class: 'film-strip', 'aria-hidden': 'true' });
  strip.appendChild(shape('rect', { class: 'film-base', x: '1', y: '1', width: '178', height: '42', rx: '3' }));
  for (let i = 0; i < 18; i++) {
    for (const y of ['4', '37']) strip.appendChild(shape('rect', { class: 'film-hole', x: String(6 + i * 9.4), y, width: '4.6', height: '3', rx: '0.8' }));
  }
  const frameWidth = 11;
  const frameGap = (168 - ROLL_FRAMES * frameWidth) / (ROLL_FRAMES - 1);
  for (let i = 0; i < ROLL_FRAMES; i++) {
    const frame = shape('rect', { class: 'film-frame', x: String(6 + i * (frameWidth + frameGap)), y: '11', width: String(frameWidth), height: '22', rx: '1.5' });
    (frame as SVGElement).style.setProperty('--i', String(i));
    strip.appendChild(frame);
  }
  roll.appendChild(strip);

  const caption = document.createElement('p');
  caption.className = 'film-caption';
  const label = document.createElement('span');
  label.className = 'film-label';
  label.textContent = ROLL_MESSAGE;
  const count = document.createElement('span');
  count.className = 'film-count';
  count.textContent = REDUCED_MOTION ? '100% read' : '0% read';
  caption.append(label, count);
  roll.appendChild(caption);

  const status = document.createElement('span');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  roll.appendChild(status);

  box.classList.add('is-wrapped');
  box.appendChild(roll);

  if (REDUCED_MOTION) {
    status.textContent = ROLL_MESSAGE;
    return;
  }
  box.classList.add('is-bursting');

  const flash = document.createElement('span');
  flash.className = 'film-flash';
  flash.setAttribute('aria-hidden', 'true');
  box.appendChild(flash);

  for (let i = 0; i < ROLL_FRAMES; i++) {
    setTimeout(() => { count.textContent = `${Math.round(((i + 1) / ROLL_FRAMES) * 100)}% read`; }, ROLL_START_MS + i * ROLL_STEP_MS);
  }

  // Confetti flies out of the middle of the box, over the page, and is gone after a second and a half.
  setTimeout(() => {
    const burst = document.createElement('span');
    burst.className = 'film-confetti';
    burst.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < ROLL_CONFETTI; i++) {
      const piece = document.createElement('span');
      const angle = (i / ROLL_CONFETTI) * Math.PI * 2 + Math.random() * 0.5;
      const reach = 70 + Math.random() * 120;
      piece.style.setProperty('--dx', `${Math.cos(angle) * reach}px`);
      piece.style.setProperty('--dy', `${Math.sin(angle) * reach * 0.8 - 20}px`);
      piece.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 720)}deg`);
      piece.style.setProperty('--delay', `${Math.round(Math.random() * 120)}ms`);
      piece.className = `piece piece-${i % 3}`;
      burst.appendChild(piece);
    }
    box.appendChild(burst);
    setTimeout(() => burst.remove(), 1800);
  }, ROLL_BURST_MS);

  setTimeout(() => { status.textContent = ROLL_MESSAGE; }, ROLL_BURST_MS + 400);
  setTimeout(() => flash.remove(), ROLL_BURST_MS + 500);
  setTimeout(() => box.classList.remove('is-bursting'), ROLL_BURST_MS + 3600);
}

/* ─────────────────────────────────────────────────
 * Logo mark: tracker, focus and self-timer
 * Trigger: move the pointer (the lens dot follows it), hover the mark (it focuses),
 *          press and hold the mark (it grows and a ring fills, then 3-2-1 and a flash)
 * Effect: the dot tracks the cursor in orange; hover turns the mark orange and shakes the dot;
 *         the count runs in the lens at the centre of the screen with a "Smile" pill, then the page flashes
 * ───────────────────────────────────────────────── */
const MARK_TRACK_RANGE = 5; // viewBox units the dot may leave the centre
const MARK_TRACK_DISTANCE = 200; // pointer distance in px at which the dot is at full range
const MARK_REST_MS = 3000; // no pointer movement for this long and the eye returns to rest
const MARK_HOLD_MS = 600;
const MARK_STEP_MS = 600;
const MARK_FLASH_MS = 160;
const MARK_DOT_R = 9;
const MARK_DOT_R_TIMER = 11;

type MarkPhase = 'idle' | 'holding' | 'count';
const markState = { hover: false, tracking: false, phase: 'idle' as MarkPhase, n: 0 };
let markHoldTimer = 0;
let markStepTimer = 0;
let markSuppressClick = false;
let markRestTimer = 0;
let markPointer: { x: number; y: number } | null = null;
let markFrame = 0;
let markLastMove = 0;
let markTrackerBound = false;

function markParts() {
  const mark = document.querySelector<SVGSVGElement>('.nav-mark');
  if (!mark) return null;
  const dot = mark.querySelector<SVGCircleElement>('[data-mark-dot]');
  const digit = mark.querySelector<SVGTextElement>('[data-mark-digit]');
  if (!dot || !digit) return null;
  return { mark, dot, digit };
}

function renderMark(): void {
  const parts = markParts();
  if (!parts) return;
  const { mark, dot, digit } = parts;
  const counting = markState.phase === 'count';
  const focus = markState.hover && !counting;

  mark.classList.toggle('is-tracking', markState.tracking);
  mark.classList.toggle('is-focus', focus);
  mark.classList.toggle('is-holding', markState.phase === 'holding');
  mark.classList.toggle('is-timer', counting);

  dot.setAttribute('r', String(counting ? MARK_DOT_R_TIMER : MARK_DOT_R));
  // The resting state: centred and black. Tracking moves the dot with a transform; clearing it returns the dot to the centre.
  if (focus || counting || !markState.tracking) dot.style.transform = '';
  digit.textContent = counting ? String(markState.n) : '';
  digit.classList.toggle('show', counting);

  const pill = document.querySelector('.mark-pill');
  if (counting && !pill) {
    const el = document.createElement('p');
    el.className = 'mark-pill';
    el.setAttribute('role', 'status');
    el.textContent = 'Smile';
    document.body.appendChild(el);
  } else if (!counting && pill) {
    pill.remove();
  }
}

function cancelMarkHold(): void {
  clearTimeout(markHoldTimer);
  if (markState.phase === 'holding') {
    markState.phase = 'idle';
    renderMark();
  }
}

function flashPage(): void {
  if (REDUCED_MOTION) return;
  const flash = document.createElement('div');
  flash.className = 'ee-flash';
  flash.setAttribute('aria-hidden', 'true');
  flash.style.animationDuration = `${MARK_FLASH_MS}ms`;
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), MARK_FLASH_MS + 40);
}

function startMarkCountdown(): void {
  const parts = markParts();
  if (parts) {
    // The mark grows about its own centre, so the distance to the middle of the screen is fixed.
    const rect = parts.mark.getBoundingClientRect();
    parts.mark.style.setProperty('--mark-tx', `${window.innerWidth / 2 - (rect.left + rect.width / 2)}px`);
    parts.mark.style.setProperty('--mark-ty', `${window.innerHeight / 2 - (rect.top + rect.height / 2)}px`);
  }
  markState.phase = 'count';
  markState.n = 3;
  markSuppressClick = true;
  renderMark();
  markStepTimer = window.setInterval(() => {
    markState.n -= 1;
    if (markState.n <= 0) {
      clearInterval(markStepTimer);
      markState.phase = 'idle';
      renderMark();
      flashPage();
      setTimeout(() => { markSuppressClick = false; }, 400);
    } else {
      renderMark();
    }
  }, MARK_STEP_MS);
}

// The pointer fires faster than the screen repaints, so a move only records where the pointer is and the dot
// is placed once per frame. The rest timer is not reset on every move: it checks how long ago the last move was.
function onMarkPointerMove(e: PointerEvent): void {
  if (REDUCED_MOTION || e.pointerType === 'touch') return;
  if (markState.hover || markState.phase !== 'idle') return;
  markPointer = { x: e.clientX, y: e.clientY };
  markLastMove = performance.now();
  if (!markFrame) markFrame = requestAnimationFrame(trackMark);
  if (!markRestTimer) markRestTimer = window.setTimeout(checkMarkRest, MARK_REST_MS);
}

function trackMark(): void {
  markFrame = 0;
  if (!markPointer || markState.hover || markState.phase !== 'idle') return;
  const parts = markParts();
  if (!parts) return;
  if (!markState.tracking) {
    markState.tracking = true;
    parts.mark.classList.add('is-tracking');
  }
  const rect = parts.mark.getBoundingClientRect();
  const dx = markPointer.x - (rect.left + rect.width / 2);
  const dy = markPointer.y - (rect.top + rect.height / 2);
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;
  const reach = Math.min(1, distance / MARK_TRACK_DISTANCE) * MARK_TRACK_RANGE;
  parts.dot.style.transform = `translate(${(dx / distance) * reach}px, ${(dy / distance) * reach}px)`;
}

function checkMarkRest(): void {
  markRestTimer = 0;
  const idle = performance.now() - markLastMove;
  if (idle >= MARK_REST_MS) restMark();
  else markRestTimer = window.setTimeout(checkMarkRest, MARK_REST_MS - idle);
}

// After a while without pointer movement the eye goes back to rest: centred and black.
function restMark(): void {
  markPointer = null;
  markState.tracking = false;
  renderMark();
}

function initLogoMark(): void {
  if (!markTrackerBound) {
    markTrackerBound = true;
    document.addEventListener('pointermove', onMarkPointerMove, { passive: true });
  }

  const link = document.querySelector<HTMLElement>('.nav-name');
  if (!link || link.dataset.markBound) return;
  link.dataset.markBound = 'true';
  link.style.setProperty('--mark-hold', `${MARK_HOLD_MS}ms`);
  markState.hover = false;
  renderMark();

  link.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    markState.hover = true;
    renderMark();
  });
  link.addEventListener('pointerleave', () => {
    markState.hover = false;
    cancelMarkHold();
    renderMark();
  });
  link.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || markState.phase !== 'idle') return;
    markState.phase = 'holding';
    renderMark();
    clearTimeout(markHoldTimer);
    markHoldTimer = window.setTimeout(startMarkCountdown, MARK_HOLD_MS);
  });
  link.addEventListener('pointerup', cancelMarkHold);
  link.addEventListener('pointercancel', cancelMarkHold);
  link.addEventListener('click', (e) => {
    if (markSuppressClick) {
      e.preventDefault();
      markSuppressClick = false;
    }
  });
  // A dragged-out press must not start a navigation either.
  link.addEventListener('dragstart', (e) => e.preventDefault());
}

/* ─────────────────────────────────────────────────
 * Tier 2 #5: Console Greeting
 * Trigger: Opening the browser console
 * Effect: Styled ASCII art + message
 * ───────────────────────────────────────────────── */
function initConsoleGreeting(): void {
  const styles = [
    'color: #FF5A1F; font-size: 14px; font-weight: bold; line-height: 1.4;',
    'color: #6b7280; font-size: 12px; line-height: 1.6;',
    'color: #FF5A1F; font-size: 11px;',
  ];

  console.log('%c  ┌        ┐\n  │   ●    │\n  └        ┘', 'color: #FF5A1F; font-family: monospace; font-size: 12px; line-height: 1.2;');
  console.log(
    '%c✦ rishikc.com %c\n\nHey, curious one! 👀\nLooking under the hood? I respect that.\nTry typing hello()\n\n%cSource → github.com/rishichawda/rishikc.com\n— Rishi',
    styles[0],
    styles[1],
    styles[2],
  );

  (window as unknown as { hello?: () => void }).hello = () => {
    console.log("%cShutter's open.\n%cPsst: type cheese on any page.", styles[0], styles[1]);
  };
}

/* ─────────────────────────────────────────────────
 * Tier 2 #6: "I'm Feeling Curious" in Search
 * Trigger: Submit empty search or click ghost text
 * Effect: Navigate to random content page
 * ───────────────────────────────────────────────── */
function initFeelingCurious(): void {
  const form = document.getElementById('search-form') as HTMLFormElement | null;
  const input = document.getElementById('search-input') as HTMLInputElement | null;
  if (!form || !input) return;

  // Add ghost text below input
  const ghost = document.createElement('button');
  ghost.type = 'button';
  ghost.className = 'feeling-curious-btn';
  ghost.textContent = "I'm feeling curious";
  form.insertAdjacentElement('afterend', ghost);

  // A random entry from the search index: a content type first, then one entry of that type, skipping this page
  // and the last few picks. The four index pages are the fallback if the index cannot be read.
  const FALLBACK_PATHS = ['/articles/', '/bits/', '/gallery/', '/reads/'];
  const RECENT_PICKS_KEY = 'curious-recent';
  const readRecentPicks = (): string[] => {
    try {
      return JSON.parse(sessionStorage.getItem(RECENT_PICKS_KEY) ?? '[]');
    } catch {
      return [];
    }
  };
  const pickTarget = async (): Promise<string> => {
    try {
      const response = await fetch('/api/search-index.json', { cache: 'no-cache' });
      const { items } = (await response.json()) as { items: SearchItem[] };
      const recent = readRecentPicks();
      const pick = pickEntry(items, { exclude: recent, current: window.location.pathname });
      if (pick) {
        try {
          sessionStorage.setItem(RECENT_PICKS_KEY, JSON.stringify([...recent, pick.href].slice(-5)));
        } catch {
          // Without session storage the picks may repeat.
        }
        return pick.href;
      }
    } catch {
      // Fall through to an index page.
    }
    return FALLBACK_PATHS[Math.floor(Math.random() * FALLBACK_PATHS.length)];
  };
  const navigateRandom = async () => {
    const target = await pickTarget();

    // Show toast
    showToast('Here\'s something interesting...');
    setTimeout(() => {
      window.location.href = target;
    }, 600);
  };

  ghost.addEventListener('click', navigateRandom);

  // Intercept empty form submit
  form.addEventListener('submit', (e) => {
    if (input.value.trim() === '') {
      e.preventDefault();
      navigateRandom();
    }
  }, true); // capture phase so it fires before search handler
}

/* ─────────────────────────────────────────────────
 * Tier 3 #7: Konami Code
 * Trigger: ↑ ↑ ↓ ↓ ← → ← → B A
 * Effect: Brief color invert + CSS confetti + toast
 * ───────────────────────────────────────────────── */
const KONAMI_SEQUENCE = [
  'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown',
  'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight',
  'b', 'a',
];
let konamiPosition = 0;
let konamiBound = false;

// Runs in the capture phase on window: the left and right arrows of the code are also the previous and next
// article shortcuts, so a key that continues the code must not reach them.
function onKonamiKey(e: KeyboardEvent): void {
  // Don't capture if user is typing in input
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

  const matches = (index: number) => e.key === KONAMI_SEQUENCE[index] || e.key.toLowerCase() === KONAMI_SEQUENCE[index];
  if (matches(konamiPosition)) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation();
    konamiPosition++;
    if (konamiPosition === KONAMI_SEQUENCE.length) {
      konamiPosition = 0;
      triggerKonami();
    }
  } else {
    konamiPosition = matches(0) ? 1 : 0;
  }
}

function initKonamiCode(): void {
  if (konamiBound) return;
  konamiBound = true;
  window.addEventListener('keydown', onKonamiKey, true);
}

const KONAMI_CONFETTI = 170;
const KONAMI_COLORS = ['#FF5A1F', '#FFB59A', '#f59e0b', '#10b981', '#38bdf8', '#e2e8f0', '#ef4444'];
const KONAMI_ACHIEVEMENT_MS = 3600;

function triggerKonami(): void {
  // Motion and light effects are left out under reduced motion; the card still shows.
  if (!REDUCED_MOTION) {
    // The edge glow of a game unlock: the screen brightens from its sides, then settles.
    const glow = document.createElement('div');
    glow.className = 'konami-glow';
    glow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glow);
    setTimeout(() => glow.remove(), 1900);

    const confetti = document.createElement('div');
    confetti.className = 'konami-confetti';
    confetti.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < KONAMI_CONFETTI; i++) {
      const piece = document.createElement('span');
      piece.className = 'konami-piece';
      piece.style.setProperty('--x', String(Math.random()));
      piece.style.setProperty('--w', `${6 + Math.random() * 8}px`);
      piece.style.setProperty('--h', `${6 + Math.random() * 12}px`);
      piece.style.setProperty('--delay', `${Math.random() * 1.1}s`);
      piece.style.setProperty('--dur', `${2 + Math.random() * 1.6}s`);
      piece.style.setProperty('--sway', `${Math.round((Math.random() - 0.5) * 240)}px`);
      piece.style.setProperty('--spin', `${Math.round((Math.random() - 0.5) * 1440)}deg`);
      piece.style.setProperty('--color', KONAMI_COLORS[Math.floor(Math.random() * KONAMI_COLORS.length)]);
      confetti.appendChild(piece);
    }
    document.body.appendChild(confetti);
    setTimeout(() => confetti.remove(), 4800);
  }

  showAchievement('Achievement unlocked', 'Retro Gamer');
}

// A large game-style card in the upper middle of the screen.
function showAchievement(label: string, title: string): void {
  document.querySelector('.ee-achievement')?.remove();

  const svgNs = 'http://www.w3.org/2000/svg';
  const badge = document.createElementNS(svgNs, 'svg');
  badge.setAttribute('class', 'ee-achievement-badge');
  badge.setAttribute('viewBox', '0 0 64 64');
  badge.setAttribute('aria-hidden', 'true');
  badge.setAttribute('fill', 'none');
  badge.setAttribute('stroke', 'currentColor');
  badge.setAttribute('stroke-width', '4');
  badge.setAttribute('stroke-linejoin', 'round');
  const ring = document.createElementNS(svgNs, 'circle');
  for (const [key, value] of Object.entries({ cx: '32', cy: '32', r: '28' })) ring.setAttribute(key, value);
  const star = document.createElementNS(svgNs, 'path');
  star.setAttribute('d', 'M32 14l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L32 42.7l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z');
  star.setAttribute('fill', 'currentColor');
  badge.append(ring, star);

  const text = document.createElement('div');
  const labelEl = document.createElement('p');
  labelEl.className = 'ee-achievement-label';
  labelEl.textContent = label;
  const titleEl = document.createElement('p');
  titleEl.className = 'ee-achievement-title';
  titleEl.textContent = title;
  text.append(labelEl, titleEl);

  const card = document.createElement('div');
  card.className = 'ee-achievement';
  card.setAttribute('role', 'status');
  card.append(badge, text);
  document.body.appendChild(card);

  setTimeout(() => {
    card.classList.add('leaving');
    setTimeout(() => card.remove(), 420);
  }, KONAMI_ACHIEVEMENT_MS);
}

/* ─────────────────────────────────────────────────
 * Tier 3 #9: Highlight-to-Share
 * Trigger: Selecting text in article body
 * Effect: Floating toolbar with Share/Copy
 * ───────────────────────────────────────────────── */
let highlightToolbar: HTMLElement | null = null;
let highlightBound = false;

function removeHighlightToolbar(): void {
  highlightToolbar?.remove();
  highlightToolbar = null;
}

function onHighlightSelectionChange(): void {
  const articleBody = document.getElementById('article-body');
  const selection = window.getSelection();
  if (!articleBody || !selection || selection.isCollapsed || !selection.toString().trim()) {
    removeHighlightToolbar();
    return;
  }

  // Only trigger for selections within article body
  const anchor = selection.anchorNode;
  if (!anchor || !articleBody.contains(anchor)) {
    removeHighlightToolbar();
    return;
  }

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();

  // A client-side navigation replaces the body, so a toolbar kept from the last page is no longer in the document.
  if (!highlightToolbar || !highlightToolbar.isConnected) {
    highlightToolbar = document.createElement('div');
    highlightToolbar.className = 'highlight-toolbar';
    highlightToolbar.setAttribute('role', 'toolbar');
    highlightToolbar.setAttribute('aria-label', 'Selection actions');
    document.body.appendChild(highlightToolbar);
  }
  const toolbar = highlightToolbar;

  const selectedText = selection.toString().trim();

  toolbar.innerHTML = '';

  // Copy button
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ht-btn';
  copyBtn.setAttribute('aria-label', 'Copy selected text');
  copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg><span>Copy</span>';
  copyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(selectedText);
    copyBtn.querySelector('span')!.textContent = 'Copied!';
    setTimeout(removeHighlightToolbar, 1000);
  });
  toolbar.appendChild(copyBtn);

  // Share button (only if Web Share API available)
  if (navigator.share) {
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'ht-btn';
    shareBtn.setAttribute('aria-label', 'Share selected text');
    shareBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg><span>Share</span>';
    shareBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.share({
        title: document.title,
        text: `"${selectedText}" — ${document.title}`,
        url: window.location.href,
      }).catch(() => {});
      removeHighlightToolbar();
    });
    toolbar.appendChild(shareBtn);
  }

  // Position toolbar above selection
  const top = rect.top + window.scrollY - toolbar.offsetHeight - 8;
  const left = rect.left + window.scrollX + rect.width / 2;
  toolbar.style.top = `${Math.max(0, top)}px`;
  toolbar.style.left = `${left}px`;
  toolbar.style.transform = 'translateX(-50%)';
}

function initHighlightShare(): void {
  if (highlightBound) return;
  highlightBound = true;
  document.addEventListener('selectionchange', onHighlightSelectionChange);
}

/* ─────────────────────────────────────────────────
 * Typed "cheese"
 * Trigger: typing c-h-e-e-s-e outside a text field
 * Effect: "Say cheese." on a card in the centre, then a camera frame, shutter blades and a white flash
 * ───────────────────────────────────────────────── */
const CHEESE_WORD = 'cheese';
const CHEESE_SAY_MS = 1100;
const CHEESE_STAGE_MS = 1600; // the length of the frame, blades and flash animations in global.css
const CHEESE_RESET_MS = 1500;
let cheeseTyped = '';
let cheeseResetTimer = 0;
let cheeseBusy = false;

// Runs in the capture phase on window so that the "h" after a "c" never reaches the "go home" shortcut.
function onCheeseKey(e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
  if (target?.isContentEditable) return;
  if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;

  const key = e.key.toLowerCase();
  let next = cheeseTyped + key;
  if (!CHEESE_WORD.startsWith(next)) next = CHEESE_WORD.startsWith(key) ? key : '';
  cheeseTyped = next;
  clearTimeout(cheeseResetTimer);
  cheeseResetTimer = window.setTimeout(() => { cheeseTyped = ''; }, CHEESE_RESET_MS);

  if (next.length >= 2) e.stopPropagation();
  if (next === CHEESE_WORD) {
    cheeseTyped = '';
    triggerCheese();
  }
}

function triggerCheese(): void {
  if (cheeseBusy) return;
  cheeseBusy = true;

  const say = document.createElement('p');
  say.className = 'cheese-say';
  say.setAttribute('role', 'status');
  say.textContent = 'Say cheese.';
  document.body.appendChild(say);

  setTimeout(() => {
    say.remove();
    if (REDUCED_MOTION) {
      cheeseBusy = false;
      return;
    }
    const stage = document.createElement('div');
    stage.className = 'cheese-stage';
    stage.setAttribute('aria-hidden', 'true');
    for (const name of ['corner', 'corner', 'corner', 'corner', 'blade', 'blade', 'flash']) {
      const part = document.createElement('span');
      part.className = name;
      stage.appendChild(part);
    }
    document.body.appendChild(stage);
    setTimeout(() => {
      stage.remove();
      cheeseBusy = false;
    }, CHEESE_STAGE_MS);
  }, CHEESE_SAY_MS);
}

let cheeseBound = false;
function initCheese(): void {
  if (cheeseBound) return;
  cheeseBound = true;
  window.addEventListener('keydown', onCheeseKey, true);
}

/* ─────────────────────────────────────────────────
 * Tab title
 * Trigger: switching to another browser tab
 * Effect: the title reads "developing" with a growing row of dots until the tab is visible again
 * ───────────────────────────────────────────────── */
const DEVELOPING_FRAMES = ['developing', 'developing.', 'developing..', 'developing...'];
const DEVELOPING_STEP_MS = 1000; // browsers run timers in a hidden tab at most once a second
let titleBeforeHide: string | null = null;
let developingTimer = 0;
let developingFrame = 0;
let tabTitleBound = false;

function initTabTitle(): void {
  if (tabTitleBound) return;
  tabTitleBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (titleBeforeHide !== null) return;
      titleBeforeHide = document.title;
      developingFrame = 0;
      document.title = DEVELOPING_FRAMES[0];
      developingTimer = window.setInterval(() => {
        developingFrame = (developingFrame + 1) % DEVELOPING_FRAMES.length;
        document.title = DEVELOPING_FRAMES[developingFrame];
      }, DEVELOPING_STEP_MS);
    } else {
      clearInterval(developingTimer);
      if (titleBeforeHide !== null) {
        if (DEVELOPING_FRAMES.includes(document.title)) document.title = titleBeforeHide;
        titleBeforeHide = null;
      }
    }
  });
}

/* ─────────────────────────────────────────────────
 * Toast utility
 * ───────────────────────────────────────────────── */
function showToast(message: string): void {
  const existing = document.querySelector('.ee-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'ee-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = message;
  document.body.appendChild(toast);

  // Force reflow then show
  toast.offsetHeight;
  toast.classList.add('visible');

  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

/* ─────────────────────────────────────────────────
 * Initialize all easter eggs
 * ───────────────────────────────────────────────── */
let consoleGreetingDone = false;

export function initEasterEggs(): void {
  // Console greeting — once per session
  if (!consoleGreetingDone) {
    initConsoleGreeting();
    consoleGreetingDone = true;
  }

  // Per-page initializations
  initArticleCelebration();
  initLogoMark();
  initCheese();
  initTabTitle();
  initKonamiCode();
  initFeelingCurious();
  initHighlightShare();
}
