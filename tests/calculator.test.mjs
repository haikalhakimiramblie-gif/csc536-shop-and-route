import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_HISTORY,
  cleanNumber,
  formatCalcNumber,
  formatRmHint,
  evaluateExpression,
  createCalculatorState
} from '../mjs/calculator.mjs';

test('basic arithmetic, precedence, parentheses, and unicode operators work safely', () => {
  assert.equal(evaluateExpression('2 + 3 * 4').value, 14);
  assert.equal(evaluateExpression('(2 + 3) * 4').value, 20);
  assert.equal(evaluateExpression('(3 + 1) * 2.5').value, 10);
  assert.equal(evaluateExpression('18 / 3 - 2').value, 4);
  assert.equal(evaluateExpression('6 × 7 ÷ 2 − 5').value, 16);
  assert.equal(evaluateExpression('2(3 + 4)').value, 14);
  assert.equal(evaluateExpression('(2 + 1)(4 + 1)').value, 15);
  assert.equal(evaluateExpression('-5 + 12').value, 7);
  assert.equal(evaluateExpression('-(3 + 2) * 4').value, -20);
});

test('intuitive percentage math supports Form 4 shop & ledger calculations', () => {
  assert.equal(evaluateExpression('40 * 10%').value, 4);
  assert.equal(evaluateExpression('370 * 10%').value, 37);
  assert.equal(evaluateExpression('100 + 10%').value, 110);
  assert.equal(evaluateExpression('100 - 10%').value, 90);
  assert.equal(evaluateExpression('50%').value, 0.5);
  assert.equal(evaluateExpression('(40 + 60) * 10%').value, 10);
  assert.equal(evaluateExpression('25% + 25%').value, 0.5);
  assert.equal(evaluateExpression('100 + 10% * 2').value, 100.2);
  assert.equal(evaluateExpression('(100 + 10%) * 2').value, 220);
});

test('floating-point precision cleanup avoids IEEE-754 noise and formats RM hints cleanly', () => {
  const sum = evaluateExpression('0.1 + 0.2');
  assert.equal(sum.ok, true);
  assert.equal(sum.value, 0.3);
  assert.equal(sum.display, '0.3');
  assert.equal(sum.rmHint, 'RM 0.30');

  const mul = evaluateExpression('19.99 * 3');
  assert.equal(mul.value, 59.97);
  assert.equal(mul.display, '59.97');

  const div = evaluateExpression('10 / 3');
  assert.equal(div.value, 3.333333);
  assert.equal(div.display, '3.333333');

  assert.equal(cleanNumber(-0), 0);
  assert.equal(formatCalcNumber(4.000000), '4');
  assert.equal(formatRmHint(4), 'RM 4.00');
  assert.equal(formatRmHint(-5.5), '-RM 5.50');
  assert.equal(formatRmHint(NaN), '');
});

test('invalid input and division by zero return clean errors without throwing', () => {
  assert.deepEqual(evaluateExpression('10 / 0'), { ok: false, code: 'DIV_ZERO' });
  assert.deepEqual(evaluateExpression('5 / (3 - 3)'), { ok: false, code: 'DIV_ZERO' });
  assert.equal(evaluateExpression('5 + * 2').code, 'SYNTAX');
  assert.equal(evaluateExpression('(2 + 3').code, 'SYNTAX');
  assert.equal(evaluateExpression('1.2.3').code, 'SYNTAX');
  assert.equal(evaluateExpression('alert(1)').code, 'SYNTAX');
  assert.equal(evaluateExpression('process.exit()').code, 'SYNTAX');
  assert.equal(evaluateExpression('').code, 'SYNTAX');
});

test('ANS reuse, chaining, sign toggle, backspace, and 5-item history tape work accurately', () => {
  assert.equal(MAX_HISTORY, 5);
  const calc = createCalculatorState();

  // First evaluation: 40 * 10% = 4
  for (const tok of ['4', '0', '*', '1', '0', '%']) calc.append(tok);
  assert.equal(calc.snapshot().preview, '4');
  const r1 = calc.evaluate();
  assert.equal(r1.ok, true);
  assert.equal(calc.snapshot().result, '4');
  assert.equal(calc.snapshot().rmHint, 'RM 4.00');
  assert.equal(calc.snapshot().lastAns, 4);
  assert.equal(calc.snapshot().hasAns, true);

  // Operator right after '=' chains from previous result: 4 + 6 = 10
  calc.append('+');
  calc.append('6');
  calc.evaluate();
  assert.equal(calc.snapshot().result, '10');

  // Digit right after '=' starts a fresh expression: 25
  calc.append('2');
  calc.append('5');
  assert.equal(calc.snapshot().expression, '25');
  calc.toggleSign();
  assert.equal(calc.snapshot().expression, '-25');
  calc.toggleSign();
  assert.equal(calc.snapshot().expression, '25');

  // Expression with ANS: 25 + ANS (10) = 35
  calc.append('+');
  calc.insertAns();
  calc.evaluate();
  assert.equal(calc.snapshot().result, '35');

  // Multi-term sign toggle: 10 + 5 -> 10 + (-5) -> 10 + 5
  calc.clearAll();
  calc.append('1'); calc.append('0'); calc.append('+'); calc.append('5');
  calc.toggleSign();
  assert.equal(calc.snapshot().expression, '10+(-5)');
  assert.equal(calc.evaluate().value, 5);

  // Fill past MAX_HISTORY = 5 and check capping + useHistory
  calc.append('1'); calc.evaluate();
  calc.append('2'); calc.evaluate();
  calc.append('3'); calc.evaluate();
  const snap = calc.snapshot();
  assert.equal(snap.history.length, 5);
  assert.equal(snap.history[0].display, '3');

  calc.clearAll();
  calc.useHistory(1); // inserts '2'
  assert.equal(calc.snapshot().expression, '2');
  calc.backspace();
  assert.equal(calc.snapshot().expression, '');

  calc.clearHistory();
  assert.equal(calc.snapshot().history.length, 0);

  calc.append('9');
  calc.evaluate();
  calc.resetShift();
  assert.equal(calc.snapshot().history.length, 0);
  assert.equal(calc.snapshot().expression, '');
  assert.equal(calc.snapshot().result, '0');
});
