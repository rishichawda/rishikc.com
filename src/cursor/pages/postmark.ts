import { cursorCopy } from '../shell';

const STAMP_MS = 320;

// Contact: after a successful send, a circular postmark with the date stamps onto the confirmation, once.
// Double ring, the message text curved around the top, the date in a banded centre, three dots below, and a rough-ink edge.
export function initPostmark(): void {
  const state = document.getElementById('success-state');
  if (!state || state.dataset.postmarkWatching !== undefined) return;
  state.dataset.postmarkWatching = '';
  let stamped = false;

  const stamp = () => {
    const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    const ink = 'style="fill:var(--color-text);font:500 9px var(--font-mono)"';
    const mark = document.createElement('div');
    mark.dataset.postmark = '';
    mark.setAttribute('aria-hidden', 'true');
    // In the confirmation's own flow, above its text, so it sits in the middle with the message.
    Object.assign(mark.style, { position: 'relative', display: 'block', width: '96px', height: '96px', margin: '0 0 16px', transform: 'rotate(-8deg)', pointerEvents: 'none', opacity: '0.9' });
    mark.innerHTML =
      '<svg width="96" height="96" viewBox="-44 -44 88 88" focusable="false">' +
      '<defs><filter id="postmark-ink" x="-10%" y="-10%" width="120%" height="120%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3" result="noise"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6"/></filter>' +
      '<path id="postmark-arc" d="M -32.5 0 A 32.5 32.5 0 0 1 32.5 0"/></defs>' +
      '<g filter="url(#postmark-ink)" style="stroke:var(--color-text)">' +
      '<circle r="41" fill="none" stroke-width="2.2"/><circle r="28" fill="none" stroke-width="1"/>' +
      '<path d="M-24 -7.5H24M-24 7.5H24" fill="none" stroke-width="1"/>' +
      `<text ${ink} stroke="none" letter-spacing="2.2"><textPath href="#postmark-arc" startOffset="50%" text-anchor="middle">${cursorCopy('postmark-sent')}</textPath></text>` +
      `<text y="2.8" text-anchor="middle" stroke="none" style="fill:var(--color-text);font:500 7.4px var(--font-mono)">${date}</text>` +
      '<g stroke="none" style="fill:var(--color-text)"><circle cx="-12" cy="31" r="1.4"/><circle cx="0" cy="33" r="1.4"/><circle cx="12" cy="31" r="1.4"/></g></g></svg>';
    state.prepend(mark);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // The stamp comes down from above (large, tilted), lands with a small rebound, and an ink ring spreads from the impact.
    mark.animate(
      [
        { transform: 'rotate(-16deg) scale(1.9)', opacity: 0 },
        { transform: 'rotate(-8deg) scale(0.93)', opacity: 1, offset: 0.62 },
        { transform: 'rotate(-8deg) scale(1)', opacity: 0.9 },
      ],
      { duration: STAMP_MS, easing: 'cubic-bezier(0.3, 0.9, 0.4, 1)' },
    );
    const bloom = document.createElement('span');
    Object.assign(bloom.style, { position: 'absolute', left: '50%', top: '50%', width: '82px', height: '82px', marginLeft: '-41px', marginTop: '-41px', border: '1.5px solid var(--color-text)', borderRadius: '50%' });
    mark.append(bloom);
    bloom
      .animate([{ transform: 'scale(1)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.5, offset: 0.6 }, { transform: 'scale(1.45)', opacity: 0 }], { duration: STAMP_MS + 260, easing: 'ease-out' })
      .finished.then(() => bloom.remove(), () => bloom.remove());
  };

  new MutationObserver(() => {
    if (!stamped && !state.classList.contains('hidden')) {
      stamped = true;
      stamp();
    }
  }).observe(state, { attributes: true, attributeFilter: ['class'] });
}
