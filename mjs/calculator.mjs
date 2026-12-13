/** Safe zero-dependency math expression evaluator and calculator state controller (no eval/Function). */

export const MAX_HISTORY = 5;
const MAX_ABS_VALUE = 1e12;
const OP_CHARS = new Set(['+', '-', '*', '/', '×', '÷', '−']);

/**
 * Normalize IEEE-754 floating-point noise up to 6 decimal places and eliminate -0.
 * @param {number} value
 * @returns {number}
 */
export function cleanNumber(value) {
  if (!Number.isFinite(value)) return NaN;
  const rounded = Number(value.toPrecision(12));
  const fixed = Math.round(rounded * 1e6) / 1e6;
  return Object.is(fixed, -0) || fixed === 0 ? 0 : fixed;
}

/**
 * Format a numeric value cleanly for display without trailing decimal zeros.
 * @param {number} value
 * @returns {string}
 */
export function formatCalcNumber(value) {
  const clean = cleanNumber(value);
  if (!Number.isFinite(clean)) return '';
  if (Number.isInteger(clean)) return String(clean);
  return clean.toFixed(6).replace(/\.?0+$/, '');
}

/**
 * Format a compact Malaysian Ringgit hint for shop/ledger amounts.
 * @param {number} value
 * @returns {string}
 */
export function formatRmHint(value) {
  const clean = cleanNumber(value);
  if (!Number.isFinite(clean) || Math.abs(clean) >= 1e9) return '';
  const sign = clean < 0 ? '-' : '';
  return `${sign}RM ${Math.abs(clean).toFixed(2)}`;
}

function normalizeOperators(raw) {
  return String(raw ?? '')
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .replaceAll('−', '-')
    .replace(/\s+/g, '');
}

function tokenize(source) {
  const tokens = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let end = i;
      let dots = 0;
      while (end < source.length) {
        const c = source[end];
        if (c >= '0' && c <= '9') {
          end++;
        } else if (c === '.') {
          dots++;
          if (dots > 1) return { ok: false, code: 'SYNTAX' };
          end++;
        } else {
          break;
        }
      }
      const numStr = source.slice(i, end);
      if (numStr === '.') return { ok: false, code: 'SYNTAX' };
      const numVal = Number(numStr);
      if (!Number.isFinite(numVal)) return { ok: false, code: 'SYNTAX' };
      tokens.push({ type: 'num', value: numVal });
      i = end;
      continue;
    }

    if (source.slice(i, i + 3).toUpperCase() === 'ANS') {
      tokens.push({ type: 'ans' });
      i += 3;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '(' || ch === ')') {
      tokens.push({ type: ch });
      i++;
      continue;
    }

    return { ok: false, code: 'SYNTAX' };
  }

  // Insert implicit multiplication where mathematically unambiguous:
  // <num | ans | ) | %> followed by <( | ans>, or <) | %> followed by <num>
  const withImplicit = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    const prev = withImplicit[withImplicit.length - 1];
    if (prev) {
      const prevValueLike = prev.type === 'num' || prev.type === 'ans' || prev.type === ')' || prev.type === '%';
      const curStartsGroup = cur.type === '(' || cur.type === 'ans';
      const prevPostfix = prev.type === ')' || prev.type === '%';
      const curIsNumber = cur.type === 'num';
      if ((prevValueLike && curStartsGroup) || (prevPostfix && curIsNumber)) {
        withImplicit.push({ type: '*' });
      }
    }
    withImplicit.push(cur);
  }

  return { ok: true, tokens: withImplicit };
}

/**
 * Safely evaluate a mathematical expression via recursive descent (no eval / new Function).
 * Supports +, -, *, /, parentheses, unary signs, ANS, and Form 4 shop percentage math.
 * @param {string} expr
 * @param {{ ans?: number }} [options]
 * @returns {{ ok: true, value: number, display: string, rmHint: string } | { ok: false, code: 'DIV_ZERO' | 'SYNTAX' | 'OVERFLOW' }}
 */
export function evaluateExpression(expr, { ans = 0 } = {}) {
  const source = normalizeOperators(expr);
  if (!source) return { ok: false, code: 'SYNTAX' };

  const lex = tokenize(source);
  if (!lex.ok) return lex;
  const tokens = lex.tokens;
  let pos = 0;

  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++] || null;

  function parseExpr() {
    let left = parseTerm();
    if (!left.ok) return left;

    while (peek() && (peek().type === '+' || peek().type === '-')) {
      const op = consume().type;
      const right = parseTerm();
      if (!right.ok) return right;

      let nextVal;
      if (right.isPercent && !left.isPercent) {
        nextVal = op === '+' ? left.val + (left.val * right.val) : left.val - (left.val * right.val);
      } else {
        nextVal = op === '+' ? left.val + right.val : left.val - right.val;
      }
      if (!Number.isFinite(nextVal) || Math.abs(nextVal) > MAX_ABS_VALUE) {
        return { ok: false, code: 'OVERFLOW' };
      }
      left = { ok: true, val: nextVal, isPercent: false };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    if (!left.ok) return left;

    while (peek() && (peek().type === '*' || peek().type === '/')) {
      const op = consume().type;
      const right = parseUnary();
      if (!right.ok) return right;

      if (op === '/' && Math.abs(right.val) < 1e-12) {
        return { ok: false, code: 'DIV_ZERO' };
      }
      const nextVal = op === '*' ? left.val * right.val : left.val / right.val;
      if (!Number.isFinite(nextVal) || Math.abs(nextVal) > MAX_ABS_VALUE) {
        return { ok: false, code: 'OVERFLOW' };
      }
      left = { ok: true, val: nextVal, isPercent: false };
    }
    return left;
  }

  function parseUnary() {
    if (peek() && (peek().type === '+' || peek().type === '-')) {
      const op = consume().type;
      const inner = parseUnary();
      if (!inner.ok) return inner;
      return { ok: true, val: op === '-' ? -inner.val : inner.val, isPercent: inner.isPercent };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let node = parsePrimary();
    if (!node.ok) return node;
    while (peek() && peek().type === '%') {
      consume();
      node = { ok: true, val: node.val / 100, isPercent: true };
    }
    return node;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return { ok: false, code: 'SYNTAX' };

    if (tok.type === 'num') {
      consume();
      return { ok: true, val: tok.value, isPercent: false };
    }
    if (tok.type === 'ans') {
      consume();
      const safeAns = Number.isFinite(Number(ans)) ? Number(ans) : 0;
      return { ok: true, val: safeAns, isPercent: false };
    }
    if (tok.type === '(') {
      consume();
      const inner = parseExpr();
      if (!inner.ok) return inner;
      if (!peek() || peek().type !== ')') return { ok: false, code: 'SYNTAX' };
      consume();
      return { ok: true, val: inner.val, isPercent: false };
    }
    return { ok: false, code: 'SYNTAX' };
  }

  const parsed = parseExpr();
  if (!parsed.ok) return parsed;
  if (pos !== tokens.length) return { ok: false, code: 'SYNTAX' };

  const cleaned = cleanNumber(parsed.val);
  if (!Number.isFinite(cleaned) || Math.abs(cleaned) > MAX_ABS_VALUE) {
    return { ok: false, code: 'OVERFLOW' };
  }
  return {
    ok: true,
    value: cleaned,
    display: formatCalcNumber(cleaned),
    rmHint: formatRmHint(cleaned)
  };
}

/**
 * Create a mutable, framework-free calculator session state controller.
 */
export function createCalculatorState() {
  let expression = '';
  let result = '0';
  let preview = '';
  let error = null;
  let lastAns = 0;
  let hasAns = false;
  let justEvaluated = false;
  let history = [];

  function syncPreview() {
    error = null;
    if (!expression) {
      preview = '';
      return;
    }
    const evaluated = evaluateExpression(expression, { ans: lastAns });
    if (evaluated.ok) {
      preview = evaluated.display;
    } else {
      preview = '';
    }
  }

  function append(rawToken) {
    const token = String(rawToken ?? '');
    if (!token) return snapshot();

    const isOp = OP_CHARS.has(token) || token === '%';
    if (justEvaluated) {
      if (isOp && error === null) {
        expression = (hasAns ? formatCalcNumber(lastAns) : result) + token;
      } else {
        expression = '';
        if (error) result = '0';
      }
      justEvaluated = false;
    }

    // Prevent double decimal dots inside the active number segment
    if (token === '.') {
      const segMatch = expression.match(/([0-9.]+)$/);
      if (segMatch && segMatch[1].includes('.')) return snapshot();
      if (!segMatch) expression += '0';
    }

    // Replace consecutive trailing binary operator (except when typing minus after * or / or ()
    if (OP_CHARS.has(token) && expression.length > 0) {
      const last = expression.at(-1);
      if (OP_CHARS.has(last)) {
        if (token === '-' && (last === '*' || last === '/' || last === '×' || last === '÷')) {
          expression += token;
        } else {
          expression = expression.slice(0, -1) + token;
        }
        syncPreview();
        return snapshot();
      }
    }

    expression += token;
    syncPreview();
    return snapshot();
  }

  function insertAns() {
    if (justEvaluated) {
      expression = '';
      justEvaluated = false;
    }
    if (expression.toUpperCase().endsWith('ANS')) return snapshot();
    expression += 'ANS';
    syncPreview();
    return snapshot();
  }

  function toggleSign() {
    if (justEvaluated && !error) {
      const next = cleanNumber(-(hasAns ? lastAns : Number(result)));
      expression = formatCalcNumber(next);
      result = expression;
      justEvaluated = false;
      syncPreview();
      return snapshot();
    }
    if (!expression) {
      expression = '-';
      syncPreview();
      return snapshot();
    }
    if (/^\(-([0-9.]+)\)$/.test(expression)) {
      expression = expression.slice(2, -1);
    } else if (/^-([0-9.]+)$/.test(expression)) {
      expression = expression.slice(1);
    } else if (expression === '-') {
      expression = '';
    } else if (/\(-([0-9.]+)\)$/.test(expression)) {
      expression = expression.replace(/\(-([0-9.]+)\)$/, '$1');
    } else if (/^([0-9.]+)$/.test(expression)) {
      expression = '-' + expression;
    } else if (/([+\-*/×÷−(])([0-9.]+)$/.test(expression)) {
      expression = expression.replace(/([+\-*/×÷−(])([0-9.]+)$/, '$1(-$2)');
    }
    syncPreview();
    return snapshot();
  }

  function backspace() {
    if (justEvaluated) {
      justEvaluated = false;
    }
    if (expression.toUpperCase().endsWith('ANS')) {
      expression = expression.slice(0, -3);
    } else if (expression.length > 0) {
      expression = expression.slice(0, -1);
    }
    syncPreview();
    return snapshot();
  }

  function clearEntry() {
    expression = '';
    preview = '';
    error = null;
    justEvaluated = false;
    return snapshot();
  }

  function clearAll() {
    expression = '';
    result = '0';
    preview = '';
    error = null;
    justEvaluated = false;
    return snapshot();
  }

  function clearHistory() {
    history = [];
    return snapshot();
  }

  function resetShift() {
    clearAll();
    clearHistory();
    lastAns = 0;
    hasAns = false;
    return snapshot();
  }

  function evaluate() {
    const source = expression || (hasAns ? formatCalcNumber(lastAns) : '');
    if (!source) {
      error = null;
      return { ok: true, value: 0, display: '0', rmHint: 'RM 0.00' };
    }
    const evaluated = evaluateExpression(source, { ans: lastAns });
    if (!evaluated.ok) {
      error = evaluated.code;
      preview = '';
      justEvaluated = true;
      return evaluated;
    }
    lastAns = evaluated.value;
    hasAns = true;
    result = evaluated.display;
    preview = '';
    error = null;
    justEvaluated = true;
    const item = { expr: source, value: evaluated.value, display: evaluated.display, rmHint: evaluated.rmHint };
    if (!history.length || history[0].expr !== item.expr || history[0].display !== item.display) {
      history = [item, ...history].slice(0, MAX_HISTORY);
    }
    return evaluated;
  }

  function useHistory(index) {
    const entry = history[index];
    if (!entry) return snapshot();
    if (justEvaluated) {
      expression = '';
      justEvaluated = false;
    }
    const valStr = entry.value < 0 && expression ? `(${entry.display})` : entry.display;
    expression += valStr;
    syncPreview();
    return snapshot();
  }

  function snapshot() {
    const numericVal = error
      ? NaN
      : preview
        ? Number(preview)
        : (justEvaluated || expression === '')
          ? Number(result)
          : NaN;
    return {
      expression,
      result,
      preview,
      error,
      lastAns,
      hasAns,
      justEvaluated,
      rmHint: Number.isFinite(numericVal) ? formatRmHint(numericVal) : '',
      history: history.map(item => ({ ...item }))
    };
  }

  return {
    append,
    backspace,
    clearEntry,
    clearAll,
    clearHistory,
    resetShift,
    toggleSign,
    insertAns,
    evaluate,
    useHistory,
    snapshot
  };
}
