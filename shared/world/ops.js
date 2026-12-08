// Enforcement operations. Some policies send the enacting player into a hands-on
// operation; the result (0–1) sets how well the policy works:
//   forcedLaborBan  -> customs document check: misses let banned goods leak in
//   audit           -> beneficial-ownership trace: a clean trace maps to the mine
//   dueDiligence    -> beneficial-ownership trace: a clean trace maps a tier at once
// Computer-run countries are assumed to run a competent but imperfect operation.

export const OPS = {
  forcedLaborBan: 'customs',
  audit: 'ownership',
  dueDiligence: 'ownership',
};

export const OP_LABEL = {
  customs: 'Customs document check',
  ownership: 'Beneficial-ownership trace',
};

export const AI_OP = 0.65;
export const MISSED_OP = 0.25; // a player who enacted the policy but never ran the operation
export const DEFAULT_OP = 0.65; // actions applied without an operation result (e.g. tests, previews)

export const opKind = (type) => OPS[type] ?? null;

export function opQuality(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : DEFAULT_OP;
}
