import { findScrollContainer } from "./dom.ts";

const TAP_STEP_PX = 90;
const HALF_PAGE_RATIO = 0.5;
export const MAX_SCROLL_COUNT = 50;
export const MAX_COUNTED_SCROLL_PX = 6000;

// Critically damped spring angular frequencies (rad/s): higher = snappier, zero overshoot.
const SPRING_OMEGA_TAP = 24;
const SPRING_OMEGA_PAGE = 13.5;
const SPRING_OMEGA_EDGE = 13.8;

// Continuous hold-to-glide parameters: bypasses OS key-repeat delay & stutter.
const HOLD_ACTIVATION_MS = 115;
const CRUISE_SPEED_Y = 1250; // px/s
const CRUISE_SPEED_X = 950; // px/s
const CRUISE_ACCEL_TAU = 0.085; // s
const COAST_DECAY_TAU = 0.068; // s

const STOP_POS_EPS = 0.25;
const STOP_VEL_EPS = 8; // px/s

interface HoldState {
  key: string;
  dirX: number;
  dirY: number;
  startedAt: number;
  cruising: boolean;
}

let activeTarget: Element | Window | null = null;
let remX = 0;
let remY = 0;
let velX = 0;
let velY = 0;
let carryX = 0;
let carryY = 0;
let springOmega = SPRING_OMEGA_TAP;
let hold: HoldState | null = null;
let rafId = 0;
let lastTime = 0;
let interruptListenersBound = false;

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getScrollBounds(target: Element | Window): {
  x: number;
  y: number;
  maxX: number;
  maxY: number;
} {
  if (target === window) {
    const root = document.scrollingElement || document.documentElement;
    return {
      x: window.scrollX,
      y: window.scrollY,
      maxX: Math.max(0, root.scrollWidth - root.clientWidth),
      maxY: Math.max(0, root.scrollHeight - root.clientHeight),
    };
  }
  const el = target as Element;
  return {
    x: el.scrollLeft,
    y: el.scrollTop,
    maxX: Math.max(0, el.scrollWidth - el.clientWidth),
    maxY: Math.max(0, el.scrollHeight - el.clientHeight),
  };
}

function getViewportHeight(target: Element | Window): number {
  if (target === window) {
    return window.innerHeight;
  }
  return (target as Element).clientHeight || window.innerHeight;
}

function onInterrupt(): void {
  cancelScrollAnimation();
}

function onKeyUp(event: KeyboardEvent): void {
  if (hold && event.key.toLowerCase() === hold.key) {
    releaseHold();
  }
}

function bindRuntimeListeners(): void {
  if (interruptListenersBound) return;
  interruptListenersBound = true;
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onInterrupt);
  window.addEventListener("wheel", onInterrupt, { passive: true });
  window.addEventListener("mousedown", onInterrupt, { passive: true });
  window.addEventListener("touchstart", onInterrupt, { passive: true });
}

function unbindRuntimeListeners(): void {
  if (!interruptListenersBound) return;
  interruptListenersBound = false;
  window.removeEventListener("keyup", onKeyUp, true);
  window.removeEventListener("blur", onInterrupt);
  window.removeEventListener("wheel", onInterrupt);
  window.removeEventListener("mousedown", onInterrupt);
  window.removeEventListener("touchstart", onInterrupt);
}

function releaseHold(): void {
  if (!hold) return;
  const wasCruising = hold.cruising;
  hold = null;
  if (wasCruising) {
    // Convert remaining cruise inertia into a short, soft landing distance.
    remX = 0;
    remY = 0;
  }
}

export function cancelScrollAnimation(): void {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  activeTarget = null;
  remX = 0;
  remY = 0;
  velX = 0;
  velY = 0;
  carryX = 0;
  carryY = 0;
  hold = null;
  lastTime = 0;
  unbindRuntimeListeners();
}

/**
 * Exact closed-form step of a critically damped spring:
 *   u'' + 2*w*u' + w^2*u = 0, where u = -remaining.
 * Refresh-rate independent and guaranteed zero overshoot.
 */
export function stepCriticallyDampedSpring(
  remaining: number,
  velocity: number,
  omega: number,
  dt: number,
): [delta: number, nextRemaining: number, nextVelocity: number] {
  if (remaining === 0 && velocity === 0) {
    return [0, 0, 0];
  }

  const u0 = -remaining;
  const c1 = u0;
  const c2 = velocity + omega * u0;
  const exp = Math.exp(-omega * dt);

  const u1 = (c1 + c2 * dt) * exp;
  const v1 = (c2 - omega * (c1 + c2 * dt)) * exp;

  const delta = u1 - u0;
  const nextRem = -u1;

  if (Math.abs(nextRem) < STOP_POS_EPS && Math.abs(v1) < STOP_VEL_EPS) {
    return [remaining, 0, 0];
  }
  return [delta, nextRem, v1];
}

function stepVelocityCoast(
  velocity: number,
  dt: number,
): [delta: number, nextVelocity: number] {
  if (velocity === 0) return [0, 0];
  const decay = Math.exp(-dt / COAST_DECAY_TAU);
  const nextVel = velocity * decay;
  // Exact integral of v0 * exp(-t / tau) over [0, dt]
  const delta = velocity * COAST_DECAY_TAU * (1 - decay);
  if (Math.abs(nextVel) < STOP_VEL_EPS) {
    return [delta, 0];
  }
  return [delta, nextVel];
}

function quantizeForDpr(raw: number): [applied: number, remainder: number] {
  const dpr = window.devicePixelRatio || 1;
  const scaled = raw * dpr;
  const truncated = Math.trunc(scaled);
  const applied = truncated / dpr;
  return [applied, raw - applied];
}

function tick(now: number): void {
  if (!activeTarget) {
    cancelScrollAnimation();
    return;
  }

  const dtMs = lastTime > 0 ? Math.min(Math.max(now - lastTime, 1), 40) : 16.67;
  const dt = dtMs / 1000;
  lastTime = now;

  let dx = 0;
  let dy = 0;

  if (hold && now - hold.startedAt >= HOLD_ACTIVATION_MS) {
    hold.cruising = true;
    remX = 0;
    remY = 0;

    const targetVx = hold.dirX * CRUISE_SPEED_X;
    const targetVy = hold.dirY * CRUISE_SPEED_Y;
    const blend = 1 - Math.exp(-dt / CRUISE_ACCEL_TAU);

    const nextVx = velX + (targetVx - velX) * blend;
    const nextVy = velY + (targetVy - velY) * blend;

    // Trapezoidal integration for smooth frame-to-frame displacement
    dx = (velX + nextVx) * 0.5 * dt;
    dy = (velY + nextVy) * 0.5 * dt;
    velX = nextVx;
    velY = nextVy;
  } else {
    if (remX !== 0) {
      [dx, remX, velX] = stepCriticallyDampedSpring(remX, velX, springOmega, dt);
    } else if (velX !== 0) {
      [dx, velX] = stepVelocityCoast(velX, dt);
    }

    if (remY !== 0) {
      [dy, remY, velY] = stepCriticallyDampedSpring(remY, velY, springOmega, dt);
    } else if (velY !== 0) {
      [dy, velY] = stepVelocityCoast(velY, dt);
    }
  }

  const bounds = getScrollBounds(activeTarget);

  // Stop cleanly at container boundaries without fighting scroll limits.
  if ((dx < 0 && bounds.x <= 0) || (dx > 0 && bounds.x >= bounds.maxX)) {
    dx = 0;
    remX = 0;
    velX = 0;
    carryX = 0;
  }
  if ((dy < 0 && bounds.y <= 0) || (dy > 0 && bounds.y >= bounds.maxY)) {
    dy = 0;
    remY = 0;
    velY = 0;
    carryY = 0;
  }

  const [applyX, nextCarryX] = quantizeForDpr(dx + carryX);
  const [applyY, nextCarryY] = quantizeForDpr(dy + carryY);
  carryX = nextCarryX;
  carryY = nextCarryY;

  if (applyX !== 0 || applyY !== 0) {
    activeTarget.scrollBy({ left: applyX, top: applyY, behavior: "instant" });
  }

  const keepGoing =
    hold !== null ||
    remX !== 0 ||
    remY !== 0 ||
    velX !== 0 ||
    velY !== 0;

  if (keepGoing) {
    rafId = requestAnimationFrame(tick);
  } else {
    cancelScrollAnimation();
  }
}

function ensureRunning(): void {
  bindRuntimeListeners();
  if (rafId === 0) {
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }
}

function startDirectionalScroll(
  key: string,
  dirX: number,
  dirY: number,
  repeat: boolean,
): void {
  // While holding a directional key, our continuous cruise loop drives motion smoothly;
  // ignore OS key-repeat events so they never inject 33ms stutter impulses.
  if (repeat && hold && hold.key === key) {
    return;
  }

  const stepX = dirX * TAP_STEP_PX;
  const stepY = dirY * TAP_STEP_PX;
  const target =
    activeTarget && hold?.key === key
      ? activeTarget
      : findScrollContainer(stepX, stepY);

  if (prefersReducedMotion()) {
    cancelScrollAnimation();
    target.scrollBy({ left: stepX, top: stepY, behavior: "instant" });
    return;
  }

  if (activeTarget !== target) {
    cancelScrollAnimation();
    activeTarget = target;
  }

  // If reversing direction mid-glide, reset opposing backlog immediately for crisp control.
  if (dirX !== 0 && remX * dirX < 0) {
    remX = 0;
    velX = 0;
    carryX = 0;
  }
  if (dirY !== 0 && remY * dirY < 0) {
    remY = 0;
    velY = 0;
    carryY = 0;
  }

  springOmega = SPRING_OMEGA_TAP;
  remX += stepX;
  remY += stepY;

  hold = {
    key,
    dirX,
    dirY,
    startedAt: performance.now(),
    cruising: false,
  };

  ensureRunning();
}

function queueImpulseScroll(
  dx: number,
  dy: number,
  omega: number,
  maxBacklogOverride?: number,
): void {
  const target = findScrollContainer(dx, dy);

  if (prefersReducedMotion()) {
    cancelScrollAnimation();
    target.scrollBy({ left: dx, top: dy, behavior: "instant" });
    return;
  }

  if (activeTarget !== target) {
    cancelScrollAnimation();
    activeTarget = target;
  }

  hold = null;
  springOmega = omega;

  if (dy !== 0 && remY * dy < 0) {
    remY = 0;
    velY = 0;
    carryY = 0;
  }

  const maxBacklogY =
    maxBacklogOverride ?? Math.max(getViewportHeight(target) * 1.6, 900);
  remX += dx;
  remY = clamp(remY + dy, -maxBacklogY, maxBacklogY);

  ensureRunning();
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function computeCountedDistance(
  unitPx: number,
  count = 1,
  maxPx = MAX_COUNTED_SCROLL_PX,
): number {
  const safeCount = clamp(Math.floor(count) || 1, 1, MAX_SCROLL_COUNT);
  return Math.min(Math.round(unitPx * safeCount), maxPx);
}

export function scrollDown(repeat = false, count = 1): void {
  if (count > 1) {
    queueImpulseScroll(
      0,
      computeCountedDistance(TAP_STEP_PX, count),
      SPRING_OMEGA_TAP,
      MAX_COUNTED_SCROLL_PX,
    );
    return;
  }
  startDirectionalScroll("j", 0, 1, repeat);
}

export function scrollUp(repeat = false, count = 1): void {
  if (count > 1) {
    queueImpulseScroll(
      0,
      -computeCountedDistance(TAP_STEP_PX, count),
      SPRING_OMEGA_TAP,
      MAX_COUNTED_SCROLL_PX,
    );
    return;
  }
  startDirectionalScroll("k", 0, -1, repeat);
}

export function scrollLeft(repeat = false): void {
  startDirectionalScroll("h", -1, 0, repeat);
}

export function scrollRight(repeat = false): void {
  startDirectionalScroll("l", 1, 0, repeat);
}

export function scrollHalfDown(count = 1): void {
  const target = findScrollContainer(0, 1);
  const unit = Math.round(getViewportHeight(target) * HALF_PAGE_RATIO);
  const dist = computeCountedDistance(unit, count);
  queueImpulseScroll(
    0,
    dist,
    SPRING_OMEGA_PAGE,
    count > 1 ? MAX_COUNTED_SCROLL_PX : undefined,
  );
}

export function scrollHalfUp(count = 1): void {
  const target = findScrollContainer(0, -1);
  const unit = Math.round(getViewportHeight(target) * HALF_PAGE_RATIO);
  const dist = computeCountedDistance(unit, count);
  queueImpulseScroll(
    0,
    -dist,
    SPRING_OMEGA_PAGE,
    count > 1 ? MAX_COUNTED_SCROLL_PX : undefined,
  );
}

function scrollToVerticalEdge(toBottom: boolean): void {
  const target = findScrollContainer(0, toBottom ? 1 : -1, true);
  const bounds = getScrollBounds(target);
  const dist = toBottom ? bounds.maxY - bounds.y : bounds.y;
  if (dist <= 0) return;

  if (prefersReducedMotion()) {
    cancelScrollAnimation();
    target.scrollTo({ top: toBottom ? bounds.maxY : 0, behavior: "instant" });
    return;
  }

  const vh = getViewportHeight(target);
  const maxFullSmoothDist = Math.max(vh * 6, 3600);
  const dir = toBottom ? 1 : -1;

  cancelScrollAnimation();
  activeTarget = target;
  springOmega = SPRING_OMEGA_EDGE;

  if (dist > maxFullSmoothDist) {
    // On ultra-long pages, fast-forward near the edge and glide the final 3 viewports
    // with cushioned critically-damped deceleration (zero overshoot since initial k < omega).
    const landingDist = Math.min(dist, Math.round(Math.max(vh * 3, 1800)));
    const startTop = toBottom ? bounds.maxY - landingDist : landingDist;
    target.scrollTo({ top: startTop, behavior: "instant" });
    remY = dir * landingDist;
    velY = dir * landingDist * 3.2;
  } else {
    remY = dir * dist;
  }

  ensureRunning();
}

export function scrollToTop(): void {
  scrollToVerticalEdge(false);
}

export function scrollToBottom(): void {
  scrollToVerticalEdge(true);
}
