import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TOUR_STEPS } from './tourSteps';
import { getTourStatus, setTourStatus } from './tourStorage';
import './WebsiteTour.css';

import BtnShapes from '../Common/BtnShapes';
const MOBILE_QUERY = '(max-width: 1024px)';
const TOTAL = TOUR_STEPS.length;

function delay(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isMobileTour() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function stepSelector(step) {
  if (isMobileTour() && step.mobileSelector) return step.mobileSelector;
  return step.selector;
}

function waitForElement(selector, timeout) {
  return new Promise((resolve) => {
    const start = performance.now();
    const tick = () => {
      const el = document.querySelector(selector);
      if (el) {
        resolve(el);
        return;
      }
      if (performance.now() - start >= timeout) {
        resolve(null);
        return;
      }
      window.requestAnimationFrame(tick);
    };
    tick();
  });
}

function sameBox(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return ['top', 'left', 'width', 'height'].every((key) => {
    const av = a[key];
    const bv = b[key];
    if (av == null && bv == null) return true;
    return Math.abs(av - bv) < 1;
  });
}

function readSpotlight(el, step, popHeight) {
  if (!el) return null;
  const pad = 8;
  const rect = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let top = Math.max(8, rect.top - pad);
  const left = Math.max(8, rect.left - pad);
  const right = Math.min(vw - 8, rect.right + pad);
  let bottom = Math.min(vh - 8, rect.bottom + pad);

  if (right - left < 20 || bottom - top < 20) return null;

  const reserved = popHeight + 22;
  let preferAbove = false;
  if (bottom > vh - reserved && bottom - top > 180) {
    if (step.preserveBottom) {
      const nextTop = 8 + reserved;
      if (bottom - nextTop > 120) {
        top = Math.max(top, nextTop);
        preferAbove = true;
      }
    } else {
      const capped = vh - reserved;
      if (capped - top > 120) bottom = capped;
    }
  }

  const height = bottom - top;
  const width = right - left;
  if (width < 20 || height < 20) return null;
  return { top, left, width, height, preferAbove };
}

function placePopover(spot, popW, popH, preferAbove) {
  const pad = 16;
  const gap = 14;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const clamp = (pos) => ({
    top: Math.min(Math.max(pad, pos.top), Math.max(pad, vh - popH - pad)),
    left: Math.min(Math.max(pad, pos.left), Math.max(pad, vw - popW - pad)),
  });

  if (!spot) {
    return clamp({
      top: vh - popH - pad,
      left: (vw - popW) / 2,
    });
  }

  const below = [
    { top: spot.top + spot.height + gap, left: spot.left },
    { top: spot.top + spot.height + gap, left: spot.left + spot.width - popW },
  ];
  const above = [
    { top: spot.top - gap - popH, left: spot.left },
    { top: spot.top - gap - popH, left: spot.left + spot.width - popW },
  ];
  const side = [
    { top: spot.top, left: spot.left + spot.width + gap },
    { top: spot.top, left: spot.left - gap - popW },
  ];
  const order = preferAbove ? [...above, ...below, ...side] : [...below, ...above, ...side];

  const fits = (pos) =>
    pos.top >= pad &&
    pos.left >= pad &&
    pos.top + popH <= vh - pad &&
    pos.left + popW <= vw - pad;

  const match = order.find(fits);
  return clamp(match || order[0]);
}

function boxesOverlap(pop, spot, popW, popH) {
  if (!pop || !spot) return false;
  const right = pop.left + popW;
  const bottom = pop.top + popH;
  return !(
    bottom <= spot.top ||
    pop.top >= spot.top + spot.height ||
    right <= spot.left ||
    pop.left >= spot.left + spot.width
  );
}

function headerOffset() {
  const header = document.querySelector('.kaizen-navbar-wrapper');
  return header ? header.getBoundingClientRect().height : 0;
}

async function scrollTargetIntoView(el) {
  const reduced = prefersReducedMotion();
  const behavior = reduced ? 'auto' : 'smooth';
  const drawer = el.closest('.kaizen-drawer-body');

  if (drawer) {
    const er = el.getBoundingClientRect();
    const dr = drawer.getBoundingClientRect();
    if (er.top < dr.top + 8 || er.bottom > dr.bottom - 8) {
      el.scrollIntoView({ block: 'center', behavior });
      return true;
    }
    return false;
  }

  if (el.closest('.kaizen-navbar')) return false;

  const desiredTop = () => Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerOffset() - 16);
  const aligned = () => {
    const top = el.getBoundingClientRect().top;
    const offset = headerOffset();
    return top >= offset && top <= offset + 48;
  };

  if (aligned()) return false;

  window.scrollTo({ top: desiredTop(), behavior });
  const started = performance.now();
  while (performance.now() - started < 1800) {
    if (aligned()) return true;
    await delay(90);
  }

  window.scrollTo({ top: desiredTop(), behavior: 'auto' });
  return true;
}

export default function WebsiteTour() {
  const navigate = useNavigate();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [showInvite, setShowInvite] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [spot, setSpot] = useState(null);
  const [popStyle, setPopStyle] = useState(null);

  const popRef = useRef(null);
  const runRef = useRef(0);
  const stepRef = useRef(0);
  const targetRef = useRef(null);
  const spotRef = useRef(null);
  const popStyleRef = useRef(null);
  const doneTimerRef = useRef(0);
  const activeRef = useRef(false);

  useEffect(() => {
    stepRef.current = stepIndex;
  }, [stepIndex]);

  useEffect(() => {
    if (active) {
      document.body.dataset.kzTour = 'on';
    } else {
      delete document.body.dataset.kzTour;
    }
    return () => {
      delete document.body.dataset.kzTour;
    };
  }, [active]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!getTourStatus()) setShowInvite(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const measure = useCallback(() => {
    if (!activeRef.current) return;
    const step = TOUR_STEPS[stepRef.current];
    if (!step) return;

    let el = targetRef.current;
    if (!el || !el.isConnected) {
      el = document.querySelector(stepSelector(step));
      targetRef.current = el;
    }

    const popH = popRef.current?.offsetHeight || 290;
    const popW = popRef.current?.offsetWidth || Math.min(372, window.innerWidth - 32);
    let nextSpot = readSpotlight(el, step, popH);
    let nextPop = placePopover(nextSpot, popW, popH, Boolean(nextSpot?.preferAbove));

    if (nextSpot && boxesOverlap(nextPop, nextSpot, popW, popH)) {
      if (nextPop.top >= nextSpot.top) {
        const nextHeight = nextPop.top - 14 - nextSpot.top;
        if (nextHeight > 100) nextSpot = { ...nextSpot, height: nextHeight };
      } else {
        const nextTop = nextPop.top + popH + 14;
        const nextHeight = nextSpot.top + nextSpot.height - nextTop;
        if (nextHeight > 100) nextSpot = { ...nextSpot, top: nextTop, height: nextHeight };
      }
    }

    if (!sameBox(spotRef.current, nextSpot)) {
      spotRef.current = nextSpot;
      setSpot(nextSpot);
    }
    if (!sameBox(popStyleRef.current, nextPop)) {
      popStyleRef.current = nextPop;
      setPopStyle(nextPop);
    }
  }, []);

  const closeDrawer = () => {
    window.dispatchEvent(new CustomEvent('kz-tour-drawer', { detail: { open: false } }));
  };

  const endTour = useCallback((status) => {
    runRef.current += 1;
    window.__kzTourHoldScroll = false;
    delete document.body.dataset.kzTour;
    closeDrawer();
    if (status) setTourStatus(status);
    targetRef.current = null;
    spotRef.current = null;
    popStyleRef.current = null;
    activeRef.current = false;
    setActive(false);
    setSpot(null);
    setPopStyle(null);
  }, []);

  const startTour = useCallback(() => {
    window.clearTimeout(doneTimerRef.current);
    setShowInvite(false);
    setShowDone(false);
    setTourStatus('dismissed');
    targetRef.current = null;
    spotRef.current = null;
    popStyleRef.current = null;
    setSpot(null);
    setPopStyle(null);
    setStepIndex(0);
    setActive(true);
  }, []);

  const finishTour = useCallback(() => {
    endTour('completed');
    setShowDone(true);
    window.clearTimeout(doneTimerRef.current);
    doneTimerRef.current = window.setTimeout(() => setShowDone(false), 4200);
  }, [endTour]);

  useEffect(() => {
    const onStart = () => startTour();
    window.addEventListener('kz-tour-start', onStart);
    return () => window.removeEventListener('kz-tour-start', onStart);
  }, [startTour]);

  useEffect(() => {
    if (!active) return undefined;

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        endTour('skipped');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, endTour]);

  useEffect(() => {
    if (!active) return undefined;

    const runId = ++runRef.current;
    const step = TOUR_STEPS[stepIndex];
    const mobile = isMobileTour();
    const openDrawer = Boolean(mobile && step.openDrawer);
    const drawerWasOpen = Boolean(document.querySelector('.kaizen-side-drawer.is-open'));
    targetRef.current = null;
    document.body.dataset.kzTour = 'on';

    window.dispatchEvent(new CustomEvent('kz-tour-drawer', { detail: { open: openDrawer } }));

    if (step.path && window.location.pathname !== step.path) {
      window.__kzTourHoldScroll = true;
      navigate(step.path);
    }

    let cancelled = false;
    let observer = null;

    const prepare = async () => {
      if (openDrawer || drawerWasOpen) {
        await delay(prefersReducedMotion() ? 40 : 420);
      }
      if (cancelled || runRef.current !== runId) return;

      const el = await waitForElement(stepSelector(step), 4000);
      if (cancelled || runRef.current !== runId) return;

      targetRef.current = el;
      if (el && typeof ResizeObserver !== 'undefined') {
        observer?.disconnect();
        observer = new ResizeObserver(onViewport);
        observer.observe(el);
      }
      let moved = false;
      if (el) {
        let node = el.parentElement;
        while (node) {
          if (node.tagName === 'DETAILS') node.open = true;
          node = node.parentElement;
        }
        moved = await scrollTargetIntoView(el);
      }

      if (cancelled || runRef.current !== runId) return;
      if (!moved) await delay(40);
      if (cancelled || runRef.current !== runId) return;

      window.__kzTourHoldScroll = false;
      measure();
      window.requestAnimationFrame(measure);
    };

    prepare();

    let frame = 0;
    const onViewport = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    window.addEventListener('resize', onViewport);
    window.addEventListener('scroll', onViewport, true);

    const media = window.matchMedia(MOBILE_QUERY);
    const onMedia = () => {
      if (runRef.current !== runId) return;
      const nextMobile = media.matches;
      const shouldOpen = Boolean(nextMobile && step.openDrawer);
      window.dispatchEvent(new CustomEvent('kz-tour-drawer', { detail: { open: shouldOpen } }));
      window.setTimeout(() => {
        if (cancelled || runRef.current !== runId) return;
        targetRef.current = document.querySelector(stepSelector(step));
        measure();
      }, shouldOpen ? 420 : 40);
    };
    media.addEventListener('change', onMedia);

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.__kzTourHoldScroll = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onViewport);
      window.removeEventListener('scroll', onViewport, true);
      media.removeEventListener('change', onMedia);
    };
  }, [active, stepIndex, navigate, measure]);

  useEffect(() => () => window.clearTimeout(doneTimerRef.current), []);

  const step = TOUR_STEPS[stepIndex];
  const isLast = stepIndex === TOTAL - 1;
  const progress = ((stepIndex + 1) / TOTAL) * 100;

  const dismissInvite = () => {
    setTourStatus('dismissed');
    setShowInvite(false);
  };

  return (
    <>
      {showInvite && !active && (
        <aside className="kz-tour-invite" aria-label="Website tour invitation">
          <div className="kz-tour-accent" aria-hidden="true" />
          <button
            type="button"
            className="kz-tour-invite-close"
            onClick={dismissInvite}
            aria-label="Dismiss tour invitation"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
          <p className="kz-tour-kicker">First visit</p>
          <h2 className="kz-tour-invite-title">Explore KaizenCon</h2>
          <p className="kz-tour-invite-body">
            Take a short tour of the programme, faculty, KAI, venue, and how to contact the team.
          </p>
          <div className="kz-tour-invite-actions">
            <button type="button" className="kz-tour-btn kz-tour-btn-next kz-btn-fx" onClick={startTour}>
              <BtnShapes />
              Start tour
            </button>
            <button type="button" className="kz-tour-invite-later" onClick={dismissInvite}>
              Not now
            </button>
          </div>
        </aside>
      )}

      {active && step && (
        <div className="kz-tour-root">
          {spot ? (
            <>
              <div className="kz-tour-shade" style={{ top: 0, left: 0, width: '100%', height: spot.top }} />
              <div
                className="kz-tour-shade"
                style={{ top: spot.top + spot.height, left: 0, width: '100%', bottom: 0 }}
              />
              <div
                className="kz-tour-shade"
                style={{ top: spot.top, left: 0, width: spot.left, height: spot.height }}
              />
              <div
                className="kz-tour-shade"
                style={{
                  top: spot.top,
                  left: spot.left + spot.width,
                  right: 0,
                  height: spot.height,
                }}
              />
              <div
                className="kz-tour-ring"
                style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
              />
            </>
          ) : (
            <div className="kz-tour-shade kz-tour-shade-full" />
          )}

          <div
            ref={popRef}
            className="kz-tour-popover"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kz-tour-title"
            aria-describedby="kz-tour-body"
            style={{
              top: popStyle?.top ?? 16,
              left: popStyle?.left ?? 16,
              visibility: popStyle ? 'visible' : 'hidden',
            }}
          >
            <div className="kz-tour-accent" aria-hidden="true" />
            <button
              type="button"
              className="kz-tour-close"
              onClick={() => endTour('skipped')}
              aria-label="Close tour"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <p className="kz-tour-kicker">Website tour</p>
            <h2 id="kz-tour-title" className="kz-tour-title">{step.title}</h2>
            <p id="kz-tour-body" className="kz-tour-body">{step.body}</p>
            <div
              className="kz-tour-progress"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={TOTAL}
              aria-valuenow={stepIndex + 1}
              aria-label={`Step ${stepIndex + 1} of ${TOTAL}`}
            >
              <span className="kz-tour-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <div className="kz-tour-meta">
              <span className="kz-tour-step">Step {stepIndex + 1} of {TOTAL}</span>
              <button type="button" className="kz-tour-skip" onClick={() => endTour('skipped')}>
                Skip tour
              </button>
            </div>
            <div className="kz-tour-actions">
              <button
                type="button"
                className="kz-tour-btn kz-tour-btn-prev kz-btn-fx kz-btn-fx--plum"
                onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
                disabled={stepIndex === 0}
              >
                <BtnShapes />
                Previous
              </button>
              <button
                type="button"
                className="kz-tour-btn kz-tour-btn-next kz-btn-fx"
                onClick={() => {
                  if (isLast) finishTour();
                  else setStepIndex((index) => index + 1);
                }}
              >
                <BtnShapes />
                {isLast ? 'Finish tour' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDone && (
        <div className="kz-tour-toast" role="status">
          <span className="kz-tour-toast-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <span>You&apos;re all set! Explore KaizenCon.</span>
        </div>
      )}
    </>
  );
}
