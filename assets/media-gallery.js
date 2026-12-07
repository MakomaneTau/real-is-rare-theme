import { Component } from '@theme/component';
import { SlideshowSelectEvent, ThemeEvents, ZoomMediaSelectedEvent } from '@theme/events';
import { scrollIntoView } from '@theme/scrolling';
import { prefersReducedMotion } from '@theme/utilities';
import { StandardEvents, ProductSelectEvent } from '@shopify/events';

/**
 * A custom element that renders a media gallery.
 *
 * @typedef {object} Refs
 * @property {import('./zoom-dialog').ZoomDialog} [zoomDialogComponent] - The zoom dialog component.
 * @property {import('./slideshow').Slideshow} [slideshow] - The slideshow component.
 * @property {HTMLElement[]} [media] - The media elements.
 *
 * @extends Component<Refs>
 */
export class MediaGallery extends Component {
  connectedCallback() {
    super.connectedCallback();

    const { signal } = this.#controller;
    const target = this.closest('.shopify-section, dialog');

    target?.addEventListener(StandardEvents.productSelect, this.#handleProductSelect, { signal });
    this.refs.zoomDialogComponent?.addEventListener(ThemeEvents.zoomMediaSelected, this.#handleZoomMediaSelected, {
      signal,
    });
    queueMicrotask(this.#placeDesktopThumbnails);
  }

  #controller = new AbortController();

  /** @type {AbortController | undefined} */
  #thumbnailPlacement;

  updatedCallback() {
    super.updatedCallback();
    queueMicrotask(this.#placeDesktopThumbnails);
  }

  disconnectedCallback() {
    super.disconnectedCallback();

    this.#controller.abort();
    this.#controller = new AbortController();
    this.#thumbnailPlacement?.abort();
  }

  #placeDesktopThumbnails = () => {
    this.#thumbnailPlacement?.abort();
    if (!this.isConnected || this.presentation !== 'carousel' || this.closest('dialog')) return;

    const target = this.closest('.product-information__grid')?.querySelector('.product-details__thumbnails');
    const slideshow = this.slideshow;
    const source = slideshow?.querySelector(':scope > slideshow-controls[thumbnails]:not(.desktop\\:hidden)');
    if (!target || !slideshow || !(source instanceof HTMLElement)) return;

    // Keep the native controls for mobile and reuse their rendered media and order.
    const strip = /** @type {HTMLElement} */ (source.cloneNode(true));
    strip.removeAttribute('ref');
    strip.classList.remove('mobile:hidden');
    strip.setAttribute('pagination-position', 'center');
    strip.setAttribute('scroll-mode', 'horizontal');
    strip.style.setProperty('--thumbnail-width', this.style.getPropertyValue('--thumbnail-width'));
    strip.querySelectorAll('[ref]').forEach((element) => element.removeAttribute('ref'));

    const thumbnails = /** @type {NodeListOf<HTMLButtonElement>} */ (
      strip.querySelectorAll('button.slideshow-controls__thumbnail')
    );
    const scroller = strip.querySelector('.slideshow-controls__thumbnails-container');
    if (!thumbnails.length || !scroller) return;

    this.#thumbnailPlacement = new AbortController();
    const { signal } = this.#thumbnailPlacement;
    for (const [index, button] of thumbnails.entries()) {
      button.type = 'button';
      button.removeAttribute('on:click');
      button.addEventListener('click', (event) => slideshow.select(index, event), { signal });
    }

    const syncSelection = (activeIndex = slideshow.current) => {
      thumbnails.forEach((button, index) => button.setAttribute('aria-selected', String(index === activeIndex)));
      const selected = thumbnails[activeIndex];
      if (selected && strip.getClientRects().length) {
        scrollIntoView(selected, {
          ancestor: scroller,
          inline: 'center',
          behavior: prefersReducedMotion() ? 'instant' : 'smooth',
        });
      }
    };

    target.replaceChildren(strip);
    source.classList.add('desktop:hidden');
    syncSelection();
    slideshow.addEventListener(
      SlideshowSelectEvent.eventName,
      (event) => {
        if (event instanceof SlideshowSelectEvent) syncSelection(event.detail.index);
      },
      { signal }
    );
    signal.addEventListener(
      'abort',
      () => {
        strip.remove();
        source.classList.remove('desktop:hidden');
      },
      { once: true }
    );
  };

  /**
   * Handles a product select event by replacing the current media gallery with a new one.
   *
   * @param {ProductSelectEvent} event - The product select event.
   */
  #handleProductSelect = (event) => {
    if (!(event.target instanceof Element) || event.target.closest('product-card')) return;

    event.promise
      .then(({ detail }) => {
        if (!detail?.html) return;

        const { html } = detail;
        const newMediaGallery = html.querySelector('media-gallery');
        if (!newMediaGallery) return;

        this.replaceWith(newMediaGallery);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') console.warn('[media-gallery] Event promise rejected:', error);
      });
  };

  /**
   * Handles the 'zoom-media:selected' event.
   * @param {ZoomMediaSelectedEvent} event - The zoom-media:selected event.
   */
  #handleZoomMediaSelected = async (event) => {
    this.slideshow?.select(event.detail.index, undefined, { animate: false });
  };

  /**
   * Zooms the media gallery.
   *
   * @param {number} index - The index of the media to zoom.
   * @param {PointerEvent} event - The pointer event.
   */
  zoom(index, event) {
    this.refs.zoomDialogComponent?.open(index, event);
  }

  /**
   * Preloads an image.
   * @param {number} index - The index of the media to preload.
   */
  preloadImage(index) {
    const zoomDialogMedia = this.refs.zoomDialogComponent?.refs.media[index];
    if (!zoomDialogMedia) return;

    this.refs.zoomDialogComponent?.loadHighResolutionImage(zoomDialogMedia);
  }

  get slideshow() {
    return this.refs.slideshow;
  }

  get media() {
    return this.refs.media;
  }

  get presentation() {
    return this.dataset.presentation;
  }
}

if (!customElements.get('media-gallery')) {
  customElements.define('media-gallery', MediaGallery);
}
