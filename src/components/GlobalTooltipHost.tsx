import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ActiveTooltip {
  text: string;
  anchorRect: DOMRect;
  tone?: string;
}

const VIEWPORT_MARGIN = 10;
const OFFSET_PX = 8;
const OPEN_DELAY_MS = 200;
const WARM_DELAY_MS = 35;
const WARM_WINDOW_MS = 450;
const TOOLTIP_ID = 'vitruve-global-tooltip';

/**
 * Global, viewport-clamped, theme-aware UI tooltip host.
 * Attach `data-tooltip="..."` (and optional `data-tooltip-tone="gold|red|green|blue"`)
 * to any element in the app instead of native browser `title="..."`.
 */
export function GlobalTooltipHost() {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: -9999,
    top: -9999,
    ready: false,
  });

  const tipRef = useRef<HTMLDivElement>(null);
  const currentAnchorRef = useRef<HTMLElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const lastClosedAtRef = useRef<number>(0);

  useEffect(() => {
    const clearTimer = () => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
    };

    const detachAria = (el: HTMLElement | null) => {
      if (el && el.getAttribute('aria-describedby') === TOOLTIP_ID) {
        el.removeAttribute('aria-describedby');
      }
    };

    const hideNow = () => {
      clearTimer();
      if (currentAnchorRef.current) {
        detachAria(currentAnchorRef.current);
        currentAnchorRef.current = null;
        lastClosedAtRef.current = Date.now();
      }
      setActive(null);
    };

    const scheduleShow = (el: HTMLElement, immediate: boolean) => {
      const text = el.getAttribute('data-tooltip')?.trim();
      if (!text) {
        hideNow();
        return;
      }
      if (currentAnchorRef.current === el) return;
      clearTimer();
      detachAria(currentAnchorRef.current);
      currentAnchorRef.current = el;
      const tone = el.getAttribute('data-tooltip-tone') ?? undefined;

      const isWarm = Date.now() - lastClosedAtRef.current < WARM_WINDOW_MS;
      const delay = immediate ? 0 : isWarm ? WARM_DELAY_MS : OPEN_DELAY_MS;

      const show = () => {
        if (currentAnchorRef.current !== el || !el.isConnected) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        if (!el.hasAttribute('aria-describedby')) {
          el.setAttribute('aria-describedby', TOOLTIP_ID);
        }
        setCoords({ left: -9999, top: -9999, ready: false });
        setActive({ text, anchorRect: rect, tone });
      };

      if (delay === 0) {
        show();
      } else {
        openTimerRef.current = window.setTimeout(show, delay);
      }
    };

    const findTooltipTarget = (node: EventTarget | null): HTMLElement | null => {
      if (!(node instanceof Element)) return null;
      return node.closest<HTMLElement>('[data-tooltip]');
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = findTooltipTarget(e.target);
      if (!target) {
        if (currentAnchorRef.current) hideNow();
        return;
      }
      scheduleShow(target, false);
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (!currentAnchorRef.current) return;
      const nextTarget = findTooltipTarget(e.relatedTarget);
      if (nextTarget === currentAnchorRef.current) return;
      if (nextTarget) {
        scheduleShow(nextTarget, false);
      } else {
        hideNow();
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = findTooltipTarget(e.target);
      if (target && target.matches(':focus-visible')) {
        scheduleShow(target, true);
      }
    };

    const handleFocusOut = () => hideNow();
    const handlePointerDown = () => hideNow();
    const handleScroll = () => hideNow();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideNow();
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimer();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useLayoutEffect(() => {
    if (!active || !tipRef.current) return;
    const tipRect = tipRef.current.getBoundingClientRect();
    const { anchorRect } = active;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer above the trigger; flip below when near top edge (e.g. header bar)
    let top = anchorRect.top - tipRect.height - OFFSET_PX;
    if (top < VIEWPORT_MARGIN) {
      top = anchorRect.bottom + OFFSET_PX;
    }
    // Clamp vertically inside viewport as a final safety net
    if (top + tipRect.height > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - tipRect.height - VIEWPORT_MARGIN);
    }

    // Center horizontally and clamp cleanly within viewport edges
    const idealLeft = anchorRect.left + anchorRect.width / 2 - tipRect.width / 2;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(idealLeft, vw - tipRect.width - VIEWPORT_MARGIN),
    );

    setCoords({ left: Math.round(left), top: Math.round(top), ready: true });
  }, [active]);

  if (!active || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id={TOOLTIP_ID}
      ref={tipRef}
      role="tooltip"
      data-tone={active.tone ?? 'default'}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        opacity: coords.ready ? 1 : 0,
      }}
      className="vitruve-ui-tooltip pointer-events-none fixed z-[9999] max-w-[236px] whitespace-pre-line rounded-xl px-2.5 py-2 text-[11px] leading-[1.38] transition-opacity duration-120"
    >
      {active.text}
    </div>,
    document.body,
  );
}
