// Global keyboard shortcuts
// vim-style navigation with two-key sequences

const shortcuts: Record<string, () => void> = {
  t: () => {
    const toggle = document.querySelector<HTMLElement>('[data-theme-toggle]');
    toggle?.click();
  },
  h: () => window.location.assign('/'),
  '/': () => openSearchPage(),
  '?': () => {
    document.dispatchEvent(new CustomEvent('toggle-shortcuts-modal'));
  },
  j: () => scrollToAdjacentSection('next'),
  k: () => scrollToAdjacentSection('prev'),
  arrowleft: () => navigateArticle('prev'),
  arrowright: () => navigateArticle('next'),
};

const twoKeyShortcuts: Record<string, Record<string, () => void>> = {
  g: {
    a: () => window.location.assign('/articles/'),
    p: () => window.location.assign('/projects/'),
    g: () => window.location.assign('/gallery/'),
    c: () => window.location.assign('/contact/'),
    b: () => window.location.assign('/bits/'),
    q: () => window.location.assign('/reads/'),
  },
};

const LANDING_OFFSET = 100;

/** Scroll to the next or previous heading section on the page */
function scrollToAdjacentSection(direction: 'next' | 'prev') {
  // On an article only the essay's own headings count, not the FAQ, related list or footer below it.
  // Hidden headings (the closed contents sheet) and the footnote list's heading are not stops.
  const root = document.getElementById('article-body') ?? document;
  const headings = Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'))
    .filter(h => h.offsetParent !== null && h.id !== 'footnote-label');
  if (!headings.length) return;

  // A heading lands LANDING_OFFSET below the viewport top: the same spot the contents rail counts a
  // section from (table_of_contents.astro), so the rail marks the heading j landed on, not the one before.
  // Compare against that exact spot, so the heading just landed on is never "next" again.
  const tolerance = 10;
  const top = (h: HTMLElement) => Math.round(h.getBoundingClientRect().top + window.scrollY);
  const here = window.scrollY + LANDING_OFFSET;

  const target = direction === 'next'
    ? headings.find(h => top(h) > here + tolerance)
    : [...headings].reverse().find(h => top(h) < here - tolerance);
  if (target) window.scrollTo({ top: top(target) - LANDING_OFFSET, behavior: 'smooth' });
}

/** Navigate to prev/next article using rel links or data attributes */
function navigateArticle(direction: 'prev' | 'next') {
  // Only activate on article pages
  if (!document.querySelector('.article-layout')) return;

  const link = document.querySelector<HTMLAnchorElement>(
    `a[data-article-${direction}], link[rel="${direction}"]`
  );
  if (link?.href) window.location.assign(link.href);
}

let pendingPrefix: string | null = null;
let prefixTimeout: number | null = null;

// On the search page the page itself focuses its field; going to /search/ again would drop the query.
function openSearchPage() {
  if (!window.location.pathname.startsWith('/search')) window.location.assign('/search/');
}

function handleKeydown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement).tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
  if ((e.target as HTMLElement).isContentEditable) return;

  // Cmd+K / Ctrl+K for search (needs meta/ctrl check before we bail)
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.dispatchEvent(new CustomEvent('open-search'));
    openSearchPage();
  }

  if (e.metaKey || e.ctrlKey || e.altKey) return;

  // Use e.key directly for special keys (?, ArrowLeft, ArrowRight), lowercase for letters
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();

  // Two-key sequences
  if (pendingPrefix && twoKeyShortcuts[pendingPrefix]?.[key]) {
    e.preventDefault();
    twoKeyShortcuts[pendingPrefix][key]();
    pendingPrefix = null;
    if (prefixTimeout) clearTimeout(prefixTimeout);
    return;
  }

  // Start two-key sequence
  if (twoKeyShortcuts[key]) {
    pendingPrefix = key;
    prefixTimeout = window.setTimeout(() => {
      pendingPrefix = null;
    }, 500);
    return;
  }

  // Single-key shortcuts
  if (shortcuts[key]) {
    e.preventDefault();
    shortcuts[key]();
  }
}

let initialized = false;

// Shown once per full page load (a reload or a direct visit to any page), not on client-side navigation.
// Only where there is a keyboard to use: a hover-capable pointer and a desktop-width window.
const ENTRY_TIP_DELAY_MS = 800;
const ENTRY_TIP_VISIBLE_MS = 6000;

function showEntryTip() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)').matches) return;

  const searchKeys = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  const toast = document.createElement('div');
  toast.className = 'kb-tip-toast';
  toast.textContent = `Tip: press ? for keyboard shortcuts, or ${searchKeys} to search.`;
  toast.setAttribute('role', 'status');
  document.body.appendChild(toast);

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    // Skip animations — show immediately, then remove after delay
    toast.classList.add('visible');
    setTimeout(() => {
      toast.remove();
    }, ENTRY_TIP_VISIBLE_MS);
  } else {
    // Force reflow then animate in
    requestAnimationFrame(() => { toast.classList.add('visible'); });
    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 300);
    }, ENTRY_TIP_VISIBLE_MS);
  }
}

function injectTipStyles() {
  if (document.getElementById('kb-tip-styles')) return;
  const style = document.createElement('style');
  style.id = 'kb-tip-styles';
  style.textContent = `
    .kb-tip-toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%) translateY(10px);
      background: var(--color-surface);
      color: var(--color-text-secondary);
      font-family: var(--font-ui);
      font-size: 13px;
      padding: 10px 20px;
      border-radius: 8px;
      border: 1px solid var(--color-border);
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      opacity: 0;
      transition: opacity 300ms, transform 300ms;
      z-index: 9999;
      pointer-events: none;
    }
    .kb-tip-toast.visible {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    @media (prefers-reduced-motion: reduce) {
      .kb-tip-toast {
        transition: none;
        transform: translateX(-50%) translateY(0);
      }
      .kb-tip-toast.visible {
        opacity: 1;
      }
    }
  `;
  document.head.appendChild(style);
}

export function initKeyboardShortcuts() {
  if (initialized) return;
  initialized = true;
  document.addEventListener('keydown', handleKeydown);
  injectTipStyles();

  // This module runs once per full page load, so the tip is shown once per load.
  setTimeout(showEntryTip, ENTRY_TIP_DELAY_MS);
}
