/** Built-in draggable floating / mobile-tray calculator controller with zero-eval parser. */

import { createCalculatorState } from '../mjs/calculator.mjs?v=1';

export const CALC_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5"/><line x1="8" y1="7" x2="16" y2="7"/><circle cx="8.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="12" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15" r="0.9" fill="currentColor" stroke="none"/><circle cx="12" cy="15" r="0.9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15" r="0.9" fill="currentColor" stroke="none"/><circle cx="8.5" cy="18.2" r="0.9" fill="currentColor" stroke="none"/><line x1="12" y1="18.2" x2="15.5" y2="18.2"/></svg>`;

const KEY_LAYOUT = [
  { key: 'AC', label: 'AC', cls: 'is-clear', action: 'clearAll' },
  { key: 'BACK', label: '⌫', cls: 'is-fn', action: 'backspace' },
  { key: '(', label: '(', cls: 'is-fn', token: '(' },
  { key: ')', label: ')', cls: 'is-fn', token: ')' },
  { key: 'ANS', label: 'ANS', cls: 'is-fn', action: 'ans' },
  { key: 'SIGN', label: '+/−', cls: 'is-fn', action: 'sign' },
  { key: '%', label: '%', cls: 'is-op', token: '%' },
  { key: '/', label: '÷', cls: 'is-op', token: '÷' },
  { key: '7', label: '7', cls: '', token: '7' },
  { key: '8', label: '8', cls: '', token: '8' },
  { key: '9', label: '9', cls: '', token: '9' },
  { key: '*', label: '×', cls: 'is-op', token: '×' },
  { key: '4', label: '4', cls: '', token: '4' },
  { key: '5', label: '5', cls: '', token: '5' },
  { key: '6', label: '6', cls: '', token: '6' },
  { key: '-', label: '−', cls: 'is-op', token: '−' },
  { key: '1', label: '1', cls: '', token: '1' },
  { key: '2', label: '2', cls: '', token: '2' },
  { key: '3', label: '3', cls: '', token: '3' },
  { key: '+', label: '+', cls: 'is-op', token: '+' },
  { key: '0', label: '0', cls: 'is-wide', token: '0' },
  { key: '.', label: '.', cls: '', token: '.' },
  { key: '=', label: '=', cls: 'is-eq', action: 'eq' }
];

function isTextInputFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

export function createCalculatorUi({ language, onSfx = null }) {
  const t = (en, bm) => (language() === 'en' ? en : bm);
  const calc = createCalculatorState();
  let returnFocusEl = null;
  let dragState = null;

  const root = document.createElement('section');
  root.id = 'stage-calculator';
  root.className = 'calc-popover';
  root.setAttribute('role', 'region');
  root.hidden = true;

  root.innerHTML = `
    <div class="calc-head">
      <div class="calc-title-wrap">
        ${CALC_ICON_SVG}
        <strong class="calc-title"></strong>
      </div>
      <div class="calc-head-actions">
        <button type="button" data-calc-action="clear-history" class="calc-clear-hist-btn"></button>
        <button type="button" data-calc-action="close" class="calc-close-btn">✕</button>
      </div>
    </div>
    <div class="calc-body">
      <div class="calc-lcd" aria-live="polite">
        <div class="calc-expr"></div>
        <div class="calc-readout-row">
          <span class="calc-rm-hint"></span>
          <strong class="calc-readout">0</strong>
        </div>
      </div>
      <div class="calc-history" hidden></div>
      <div class="calc-grid">
        ${KEY_LAYOUT.map(item => `
          <button
            type="button"
            class="calc-key ${item.cls}"
            data-calc-key="${item.key}"
            ${item.token ? `data-calc-token="${item.token}"` : ''}
            ${item.action ? `data-calc-action="${item.action}"` : ''}
          >${item.label}</button>
        `).join('')}
      </div>
    </div>
  `;
  document.body.append(root);

  const headEl = root.querySelector('.calc-head');
  const titleEl = root.querySelector('.calc-title');
  const clearHistBtn = root.querySelector('.calc-clear-hist-btn');
  const closeBtn = root.querySelector('.calc-close-btn');
  const lcdEl = root.querySelector('.calc-lcd');
  const exprEl = root.querySelector('.calc-expr');
  const rmHintEl = root.querySelector('.calc-rm-hint');
  const readoutEl = root.querySelector('.calc-readout');
  const historyEl = root.querySelector('.calc-history');

  function syncTriggerButtons() {
    const expanded = String(!root.hidden);
    const label = t('Calculator', 'Kalkulator');
    const aria = expanded === 'true'
      ? t('Close calculator (Esc)', 'Tutup kalkulator (Esc)')
      : t('Open calculator', 'Buka kalkulator');
    document.querySelectorAll('.calc-trigger-btn').forEach(btn => {
      btn.setAttribute('aria-expanded', expanded);
      btn.setAttribute('aria-label', aria);
      btn.innerHTML = `${CALC_ICON_SVG}<span>${label}</span>`;
    });
  }

  function errorLabel(code) {
    if (code === 'DIV_ZERO') return t('Cannot divide by 0', 'Tidak boleh bahagi 0');
    if (code === 'OVERFLOW') return t('Overflow', 'Limpahan');
    return t('Error', 'Ralat');
  }

  function render() {
    const snap = calc.snapshot();
    const title = t('Calculator', 'Kalkulator');
    root.setAttribute('aria-label', title);
    titleEl.textContent = title;
    clearHistBtn.textContent = t('Clear', 'Kosongkan');
    clearHistBtn.setAttribute('aria-label', t('Clear calculation history', 'Kosongkan sejarah kiraan'));
    clearHistBtn.hidden = snap.history.length === 0;
    closeBtn.setAttribute('aria-label', t('Close calculator (Esc)', 'Tutup kalkulator (Esc)'));

    exprEl.textContent = snap.expression || '\u00a0';
    lcdEl.classList.toggle('has-error', Boolean(snap.error));
    if (snap.error) {
      readoutEl.textContent = errorLabel(snap.error);
      rmHintEl.textContent = '';
    } else {
      readoutEl.textContent = snap.preview || snap.result || '0';
      rmHintEl.textContent = snap.rmHint || '';
    }

    if (snap.history.length > 0) {
      historyEl.hidden = false;
      historyEl.setAttribute('aria-label', t('Calculation history', 'Sejarah kiraan'));
      historyEl.innerHTML = snap.history.map((item, idx) => `
        <button type="button" class="calc-hist-item" data-calc-hist="${idx}" aria-label="${t(`Use result ${item.display}`, `Guna keputusan ${item.display}`)}">
          <span>${item.expr} =</span>
          <strong>${item.display}</strong>
        </button>
      `).join('');
    } else {
      historyEl.hidden = true;
      historyEl.innerHTML = '';
    }

    root.querySelector('[data-calc-key="BACK"]')?.setAttribute('aria-label', t('Backspace', 'Padam satu'));
    root.querySelector('[data-calc-key="AC"]')?.setAttribute('aria-label', t('Clear all', 'Kosongkan semua'));
    root.querySelector('[data-calc-key="SIGN"]')?.setAttribute('aria-label', t('Toggle sign', 'Tukar tanda +/-'));
    root.querySelector('[data-calc-key="="]')?.setAttribute('aria-label', t('Equals', 'Sama dengan'));
    syncTriggerButtons();
  }

  function clampPosition() {
    if (!root.style.left || !root.style.top) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(8, vw - rect.width - 8);
    const maxTop = Math.max(8, vh - rect.height - 8);
    const left = Math.max(8, Math.min(maxLeft, parseFloat(root.style.left) || 20));
    const top = Math.max(8, Math.min(maxTop, parseFloat(root.style.top) || 20));
    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
    root.style.bottom = 'auto';
    root.style.right = 'auto';
  }

  function open(triggerEl = null, hostEl = null) {
    returnFocusEl = triggerEl ?? document.activeElement;
    const targetHost = hostEl || document.querySelector('.adaptive-desk[open]') || document.body;
    if (root.parentElement !== targetHost) {
      targetHost.append(root);
    }
    root.hidden = false;
    onSfx?.('click');
    render();
    requestAnimationFrame(() => clampPosition());
  }

  function close({ restoreFocus = true, silent = false } = {}) {
    if (root.hidden) return;
    root.hidden = true;
    dragState = null;
    if (!silent) onSfx?.('click');
    syncTriggerButtons();
    if (restoreFocus && returnFocusEl && document.body.contains(returnFocusEl)) {
      returnFocusEl.focus({ preventScroll: true });
    }
    returnFocusEl = null;
  }

  function toggle(triggerEl = null, hostEl = null) {
    if (root.hidden) open(triggerEl, hostEl);
    else close({ restoreFocus: true });
  }

  function reparentToBody() {
    if (root.parentElement !== document.body) {
      document.body.append(root);
    }
  }

  function resetShift() {
    calc.resetShift();
    render();
  }

  // Click handling for keypad, history items, clear history, and close
  root.addEventListener('click', event => {
    const histBtn = event.target.closest('[data-calc-hist]');
    if (histBtn) {
      calc.useHistory(Number(histBtn.dataset.calcHist));
      onSfx?.('click');
      render();
      return;
    }

    const tokenBtn = event.target.closest('[data-calc-token]');
    if (tokenBtn) {
      calc.append(tokenBtn.dataset.calcToken);
      onSfx?.('click');
      render();
      return;
    }

    const actBtn = event.target.closest('[data-calc-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.calcAction;
    if (action === 'close') {
      close({ restoreFocus: true });
      return;
    }
    if (action === 'clear-history') {
      calc.clearHistory();
      onSfx?.('undo');
    } else if (action === 'clearAll') {
      calc.clearAll();
      onSfx?.('undo');
    } else if (action === 'backspace') {
      calc.backspace();
      onSfx?.('undo');
    } else if (action === 'ans') {
      calc.insertAns();
      onSfx?.('click');
    } else if (action === 'sign') {
      calc.toggleSign();
      onSfx?.('click');
    } else if (action === 'eq') {
      const res = calc.evaluate();
      onSfx?.(res.ok ? 'cashRegister' : 'error');
    }
    render();
  });

  // Desktop pointer dragging on calculator header (disabled automatically below 960px in CSS)
  headEl.addEventListener('pointerdown', event => {
    if (window.innerWidth <= 960) return;
    if (event.target.closest('button')) return;
    const rect = root.getBoundingClientRect();
    dragState = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    headEl.setPointerCapture?.(event.pointerId);
  });

  headEl.addEventListener('pointermove', event => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = root.getBoundingClientRect();
    const nextLeft = Math.max(8, Math.min(vw - rect.width - 8, event.clientX - dragState.offsetX));
    const nextTop = Math.max(8, Math.min(vh - rect.height - 8, event.clientY - dragState.offsetY));
    root.style.left = `${nextLeft}px`;
    root.style.top = `${nextTop}px`;
    root.style.bottom = 'auto';
    root.style.right = 'auto';
  });

  const endDrag = event => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    dragState = null;
  };
  headEl.addEventListener('pointerup', endDrag);
  headEl.addEventListener('pointercancel', endDrag);

  // Physical keyboard support ONLY when calculator is open (Escape closes it anytime; digits never hijack text inputs)
  window.addEventListener('keydown', event => {
    if (root.hidden) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const k = event.key;
    if (k === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
      return;
    }

    if (isTextInputFocused()) return;

    if (/^[0-9]$/.test(k) || k === '.' || k === '(' || k === ')' || k === '%') {
      event.preventDefault();
      calc.append(k);
      onSfx?.('click');
      render();
    } else if (k === '+' || k === '-' || k === '*' || k === '/') {
      event.preventDefault();
      const map = { '+': '+', '-': '−', '*': '×', '/': '÷' };
      calc.append(map[k]);
      onSfx?.('click');
      render();
    } else if (k === 'Enter' || k === '=') {
      event.preventDefault();
      const res = calc.evaluate();
      onSfx?.(res.ok ? 'cashRegister' : 'error');
      render();
    } else if (k === 'Backspace') {
      event.preventDefault();
      calc.backspace();
      onSfx?.('undo');
      render();
    } else if (k === 'Delete') {
      event.preventDefault();
      calc.clearAll();
      onSfx?.('undo');
      render();
    }
  }, true);

  window.addEventListener('resize', () => {
    if (!root.hidden && window.innerWidth > 960) clampPosition();
  });

  render();

  return {
    el: root,
    open,
    close,
    toggle,
    reparentToBody,
    resetShift,
    refreshLang: render,
    isOpen: () => !root.hidden,
    state: () => ({ open: !root.hidden, ...calc.snapshot() }),
    triggerIconSvg: CALC_ICON_SVG
  };
}
