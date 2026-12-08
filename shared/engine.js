// Heads of Supply: core leader-profile engine (odds, meters, Monte Carlo).
// Pure functions shared by the server (authoritative game), the browser client
// (display helpers) and the Monte Carlo CLI. No DOM or Node APIs in here.

export const LETTERS = ['A', 'B', 'C', 'D'];
export const CONFIDENCES = [40, 55, 70, 85]; // percent
export const MODIFIER_SCALE = 1.6;
export const MIN_WEIGHT = 0.02;

export const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export function initialMeters(leader) {
  return Object.fromEntries(leader.meters.map((m) => [m.id, m.start]));
}

/**
 * Adjusted odds for a scenario given the current meters.
 *   w' = max(0.02, w + Σ coef × (meter − 50) / 50 × w × 1.6), then normalised.
 */
export function adjustedOdds(scenario, meters) {
  const weights = scenario.options.map((opt) => {
    let w = opt.weight;
    for (const [meter, coef] of Object.entries(opt.mods || {})) {
      const value = meters[meter] ?? 50;
      w += coef * ((value - 50) / 50) * opt.weight * MODIFIER_SCALE;
    }
    return Math.max(MIN_WEIGHT, w);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

export function applyEffects(meters, effects = {}) {
  const next = { ...meters };
  for (const [meter, delta] of Object.entries(effects)) {
    if (meter in next) next[meter] = clamp(next[meter] + delta);
  }
  return next;
}

export function drawOutcome(odds, rng = Math.random) {
  let r = rng();
  for (let i = 0; i < odds.length; i++) {
    r -= odds[i];
    if (r < 0) return i;
  }
  return odds.length - 1;
}

/** Forecast vector: chosen confidence on the pick, remainder split evenly. */
export function forecastVector(choice, confidencePct, n = 4) {
  const p = confidencePct / 100;
  const rest = (1 - p) / (n - 1);
  return Array.from({ length: n }, (_, i) => (i === choice ? p : rest));
}

export function brier(forecast, outcome) {
  return forecast.reduce((s, f, i) => s + (f - (i === outcome ? 1 : 0)) ** 2, 0);
}

/** Points for one scenario: 100 × (1 − Brier / 2). Range ≈ 18.5–98.5 for valid picks. */
export function scoreForecast(choice, confidencePct, outcome, n = 4) {
  if (choice == null || confidencePct == null) return 0; // no submission
  return 100 * (1 - brier(forecastVector(choice, confidencePct, n), outcome) / 2);
}

/** Points for an arbitrary probability vector (used for the room's crowd forecast). */
export function scoreVector(forecast, outcome) {
  return 100 * (1 - brier(forecast, outcome) / 2);
}

/** Grade thresholds scale with the number of rounds (720 / 600 out of 1,000 for ten). */
export function grade(total, rounds) {
  const max = rounds * 100;
  if (total >= 0.72 * max) return 'Senior analyst';
  if (total >= 0.6 * max) return 'Analyst';
  return 'Trainee';
}

export function isHot(meterDef, value) {
  return meterDef.hotAbove != null && value > meterDef.hotAbove;
}

export function isPlayable(leader) {
  return leader.status === 'ready' && leader.meters.length > 0 && leader.scenarios.length > 0;
}

/** Seedable PRNG (mulberry32) for reproducible Monte Carlo runs and tests. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
