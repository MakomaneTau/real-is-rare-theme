import { getIntersectionRoot, scrollContainerMediaQuery } from '@theme/scroll-container';

// Content stays visible by default, including when JavaScript is unavailable.
const main = document.getElementById('MainContent');
const isHomepage = main?.dataset.template === 'index';
const footer = isHomepage ? document.querySelector('#MainContent + footer') : null;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const cardSelector = [
  '.product-grid__item',
  '.resource-list__item',
  ...(isHomepage ? ['.rir-product-card', '.rare-editorial__product'] : []),
].join(', ');
const resourceContent = '.section-resource-list__header, .section-resource-list__content';
const homepageContent = [
  resourceContent,
  '.hero__content-wrapper',
  '.rir-statement-tee__gallery',
  '.rir-statement-tee__copy',
  '.rir-section__header',
  '.rir-rotation__filters',
  '.rir-section__empty',
  '.rare-editorial__heading',
  '.rare-editorial__photo',
  '.rare-editorial__caption',
  '.rir-manifesto__captions',
  '.rir-manifesto__statement',
  '.footer-content',
  '.logo-section',
  '.footer-utilities .utilities',
].join(', ');
const contentSelector = [
  cardSelector,
  isHomepage ? homepageContent : resourceContent,
  '.product-information__media',
  '.product-details',
].join(', ');

if (main && 'IntersectionObserver' in window && 'animate' in Element.prototype && !window.Shopify?.designMode) {
  const scopes = footer ? [main, footer] : [main];
  const seen = new WeakSet();
  const pending = new Set();
  const animations = new Map();
  let observer;
  let scanFrame;

  function reveal(element, delay = 0) {
    observer.unobserve(element);
    pending.delete(element);
    seen.add(element);
    if (reducedMotion.matches || element.contains(document.activeElement)) return;

    // Keep section wrappers and their backgrounds in place.
    const rise = element.matches(cardSelector) || (isHomepage && element.matches(homepageContent));
    const hero = isHomepage && element.matches('.hero__content-wrapper');
    const distance = isHomepage ? (hero || !scrollContainerMediaQuery.matches ? 8 : 14) : 20;
    const startingOpacity = isHomepage ? (hero ? 0.85 : 0.35) : 0;
    const animation = element.animate(
      [
        { opacity: startingOpacity, ...(rise ? { translate: `0 ${distance}px` } : {}) },
        { opacity: 1, ...(rise ? { translate: '0 0' } : {}) },
      ],
      {
        duration: isHomepage ? 1000 : 600,
        delay,
        easing: isHomepage ? 'cubic-bezier(0.37, 0, 0.25, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      }
    );
    animations.set(element, animation);
    animation.onfinish = animation.oncancel = () => animations.delete(element);
  }

  function scan() {
    scanFrame = undefined;
    for (const element of pending) {
      if (!scopes.some((scope) => scope.contains(element))) {
        observer.unobserve(element);
        pending.delete(element);
      }
    }
    for (const [element, animation] of animations) {
      if (!scopes.some((scope) => scope.contains(element))) animation.cancel();
    }
    if (reducedMotion.matches) return;

    const sections = scopes.flatMap((scope) => [...scope.querySelectorAll(':scope > .shopify-section')]);
    for (const section of sections) {
      const candidates = [...section.querySelectorAll(contentSelector)];
      // Sections without individual targets still get a fade.
      const targets = candidates.length ? candidates : [section];
      for (const element of targets) {
        if (seen.has(element) || pending.has(element)) continue;
        // Avoid applying two animations to nested targets.
        if (candidates.some((candidate) => candidate !== element && candidate.contains(element))) continue;
        pending.add(element);
        observer.observe(element);
      }
    }
  }

  function connect() {
    observer?.disconnect();
    pending.clear();
    observer = new IntersectionObserver(
      (entries) => {
        let stagger = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const delay = entry.target.matches(cardSelector) ? (stagger++ % 4) * (isHomepage ? 90 : 65) : 0;
          reveal(entry.target, delay);
        }
      },
      { root: getIntersectionRoot(), threshold: isHomepage ? 0 : 0.01 }
    );
    scan();
  }

  // Filters, pagination, recommendations and theme section rendering replace DOM nodes.
  const mutations = new MutationObserver(() => {
    if (scanFrame === undefined) scanFrame = requestAnimationFrame(scan);
  });

  function revealFocusedContent(event) {
    for (const element of pending) {
      if (element.contains(event.target)) reveal(element);
    }
    for (const [element, animation] of animations) {
      if (element.contains(event.target)) animation.cancel();
    }
  }

  for (const scope of scopes) {
    mutations.observe(scope, { childList: true, subtree: true });
    scope.addEventListener('focusin', revealFocusedContent);
  }

  reducedMotion.addEventListener('change', () => {
    for (const animation of animations.values()) animation.cancel();
    connect();
  });
  scrollContainerMediaQuery.addEventListener('change', connect);
  connect();
}
