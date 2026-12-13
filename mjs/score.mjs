export const PASS_MARKS = 600;
export const PASS_PERCENT = 60;
export const MAX_STAGE_MARKS = 1000;
export const STAGE_KEYS = ['goal', 'order', 'route', 'graphAudit', 'subgraph', 'tree', 'cash', 'save'];
export const SHIFT_CHECK_KEYS = STAGE_KEYS;
export const MAX_SHIFT_MARKS = STAGE_KEYS.length * MAX_STAGE_MARKS;
const LEGACY_5 = ['goal', 'route', 'tree', 'cash', 'save'];

export const marks = (mistakes = 0) => Math.max(0, MAX_STAGE_MARKS - 200 * mistakes);
export const passed = score => Number.isFinite(Number(score)) && Number(score) >= PASS_MARKS;
export const markPercent = score => Math.round((Math.max(0, Math.min(MAX_STAGE_MARKS, Number(score) || 0)) / MAX_STAGE_MARKS) * 100);
export const passedPercent = pct => Number(pct) >= PASS_PERCENT;

/**
 * Compute first-attempt mastery across all canonical 8 shift stages (or explicit override).
 * @param {Record<string, boolean> | undefined} pointsMap
 * @param {string[] | number} [checkKeys]
 */
export function shiftMastery(pointsMap, checkKeys = SHIFT_CHECK_KEYS) {
  const keys = Array.isArray(checkKeys)
    ? checkKeys
    : (checkKeys === 5 ? LEGACY_5 : SHIFT_CHECK_KEYS.slice(0, Math.max(0, Number(checkKeys) || 0)));
  const passedChecks = keys.filter(k => Boolean(pointsMap?.[k])).length;
  const totalChecks = keys.length;
  const percent = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;
  return { passedChecks, totalChecks, percent, passed: passedPercent(percent) };
}

/**
 * Sum finalized marks across all 8 canonical stages (missing/unpassed stages contribute 0).
 * @param {Record<string, number> | undefined} stageMarks
 * @returns {number}
 */
export function shiftScore(stageMarks) {
  return STAGE_KEYS.reduce((total, key) => {
    const value = stageMarks?.[key];
    return total + (passed(value) ? Number(value) : 0);
  }, 0);
}

/**
 * Evaluate full shift outcome: requires BOTH >= 60% first-attempt mastery AND every stage >= 600.
 * @param {{ stageMarks?: Record<string, number>, points?: Record<string, boolean> }} state
 */
export function evaluateShift({ stageMarks, points } = {}) {
  const mastery = shiftMastery(points);
  const allStagesPassed = STAGE_KEYS.every(key => passed(stageMarks?.[key]));
  const shiftTotal = shiftScore(stageMarks);
  const shiftPercent = Math.round((shiftTotal / MAX_SHIFT_MARKS) * 100);
  const shiftPassed = mastery.passed && allStagesPassed;
  return {
    mastery,
    allStagesPassed,
    shiftTotal,
    maxShiftMarks: MAX_SHIFT_MARKS,
    shiftPercent,
    shiftPassed
  };
}

/**
 * Determine whether current mid-shift first-attempt records can still reach >= 60% mastery.
 * With 8 checks, at most 3 checks can miss (5/8 = 63% pass; 4/8 = 50% fail).
 * @param {Record<string, boolean> | undefined} pointsMap
 * @param {string[]} [checkKeys]
 * @returns {boolean}
 */
export function canStillPassShift(pointsMap, checkKeys = SHIFT_CHECK_KEYS) {
  const total = checkKeys.length;
  if (total === 0) return false;
  const confirmedFails = checkKeys.filter(k => pointsMap?.[k] === false).length;
  const maxPossiblePasses = total - confirmedFails;
  return passedPercent(Math.round((maxPossiblePasses / total) * 100));
}

/**
 * Reset marks and error count cleanly for a full-stage repeat while preserving first-attempt review state.
 * @param {object} state
 * @param {string} key
 */
export function applyStageRetry(state, key) {
  if (!state || !STAGE_KEYS.includes(key)) return state;
  state.stageErrors ??= {};
  state.stageMarks ??= {};
  state.points ??= {};
  state.miss ??= {};
  state.stageErrors[key] = 0;
  state.stageMarks[key] = MAX_STAGE_MARKS;
  delete state.points[key];
  state.miss[key] = true;
  if (key === 'cash') state.book = 0;
  else if (key === 'save') state.book = 1;
  return state;
}

/**
 * Compute live cumulative player score: carriedScore + completed stage marks in current shift.
 * Failed shifts completed to phase === 'result' never bank failed-shift marks.
 */
export function earnedScore({ phase, book, stageMarks, carriedScore = 0, shiftPassed, points } = {}) {
  if (phase === 'result') {
    if (shiftPassed === false) return carriedScore;
    if (points && typeof points === 'object' && !evaluateShift({ stageMarks, points }).shiftPassed) {
      return carriedScore;
    }
    return carriedScore + shiftScore(stageMarks);
  }
  const current = phase === 'ledger' ? (book ? 'save' : 'cash') : phase;
  const completed = Math.max(0, STAGE_KEYS.indexOf(current));
  return STAGE_KEYS.slice(0, completed).reduce((total, key) => {
    const value = stageMarks?.[key];
    return total + (passed(value) ? Number(value) : 0);
  }, carriedScore);
}

export function submit(log, key, correct) {
  const count = log[key] ??= { right: 0, wrong: 0 };
  count[correct ? 'right' : 'wrong']++;
}

export function summary(log) {
  let right = 0, wrong = 0;
  const review = [];
  for (const [key, v] of Object.entries(log)) {
    right += v.right;
    wrong += v.wrong;
    if (v.wrong) review.push(key);
  }
  review.sort((a, b) => log[b].wrong - log[a].wrong);
  return {
    right,
    wrong,
    accuracy: right + wrong ? Math.round(100 * right / (right + wrong)) : null,
    review
  };
}

export function scoreStrip(log, t) {
  const { right, wrong, accuracy } = summary(log);
  return `<div class="attempt-score" aria-live="polite" data-right="${right}" data-wrong="${wrong}"><span>${t('Correct', 'Betul')} <b>${right}</b></span><span>${t('Incorrect', 'Salah')} <b>${wrong}</b></span><span>${t('Accuracy', 'Ketepatan')} <b>${accuracy === null ? '–' : accuracy + '%'}</b></span></div>`;
}
