/** UI renderer and standalone quick-play dialog for Bab 5 Graph Theory mini-games. */

import { marks, passed, markPercent, submit, scoreStrip } from '../mjs/score.mjs?v=5';
import {
  DIFFICULTIES,
  generateDegreeAuditCase,
  gradeDegreeAudit,
  generateSubgraphCase,
  gradeSubgraphCase
} from '../mjs/graph-games.mjs?v=1';

function tr(lang, en, bm) {
  return lang === 'en' ? en : bm;
}

export function difficultyLabel(diff, lang = 'bm') {
  if (diff === 'hard') return tr(lang, 'Hard', 'Sukar');
  if (diff === 'medium') return tr(lang, 'Medium', 'Sederhana');
  return tr(lang, 'Easy', 'Mudah');
}

export function fieldPrompt(key, hub, lang = 'bm') {
  const map = {
    nV: tr(lang, 'Vertices n(V)', 'Bilangan bucu n(V)'),
    nE: tr(lang, 'Edges n(E)', 'Bilangan tepi n(E)'),
    activeE: tr(lang, 'Active open edges', 'Tepi aktif dibuka'),
    hubDegree: tr(lang, `Degree d(${hub})`, `Darjah d(${hub})`),
    inDeg: tr(lang, `In-degree d_in(${hub})`, `Darjah masuk d_in(${hub})`),
    outDeg: tr(lang, `Out-degree d_out(${hub})`, `Darjah keluar d_out(${hub})`),
    degreeSum: tr(lang, 'Sum of degrees Σd(v)', 'Jumlah darjah Σd(v)')
  };
  return map[key] || key;
}

/**
 * Render an interactive SVG graph for either Game 1 (Degree Audit) or Game 2 (Subgraph / Min-Tree).
 */
export function renderGraphGameSvg({
  puzzle,
  selectedIds = [],
  lang = 'bm',
  interactive = false,
  edgeAttrPrefix = 'gg-edge',
  useDataAct = false,
  showWeights = true
}) {
  const px = x => Math.round((38 + ((x + 5.3) / 11.2) * 384) * 10) / 10;
  const py = z => Math.round((28 + ((z + 3.1) / 6.3) * 164) * 10) / 10;
  const selected = new Set((selectedIds || []).map(Number));
  const zone = new Set(puzzle.zone || []);
  const markerId = `gg-arrow-${puzzle.game}-${puzzle.difficulty}`;

  const edgesSvg = puzzle.edges
    .map((e, i) => {
      const isSelected = selected.has(i);
      const isClosed = Boolean(e.closed);
      const isLoop = e.a === e.b;
      const isParallel = e.faulty === 'parallel';
      const inZone = zone.size > 0 && zone.has(e.a) && zone.has(e.b);
      const classes = [
        'gg-edge',
        isSelected ? 'is-selected' : '',
        isClosed ? 'is-closed' : '',
        e.faulty ? 'is-faulty' : '',
        inZone ? 'is-zone' : ''
      ].filter(Boolean).join(' ');

      const attrStr = interactive
        ? (useDataAct
            ? `data-sg-svg-edge="${i}" role="button" tabindex="0"`
            : `data-gg-edge="${i}" role="button" tabindex="0"`)
        : '';

      if (isLoop) {
        const [cx0, cz0] = puzzle.nodes[e.a];
        const cx = px(cx0);
        const cy = py(cz0);
        const up = cy < 110;
        const dy = up ? -44 : 44;
        const labelY = up ? cy - 38 : cy + 40;
        const d = `M ${cx - 8} ${cy + (up ? -13 : 13)} C ${cx - 28} ${cy + dy}, ${cx + 28} ${cy + dy}, ${cx + 8} ${cy + (up ? -13 : 13)}`;
        return `<g class="${classes}" ${attrStr}><path class="gg-edge-hit" d="${d}"/><path class="gg-road" d="${d}"/><rect class="gg-pill" x="${cx - 21}" y="${labelY - 10}" width="42" height="18" rx="6"/><text class="gg-km" x="${cx}" y="${labelY + 3}">${tr(lang, 'loop', 'gelung')}</text></g>`;
      }

      const [ax, az] = puzzle.nodes[e.a];
      const [bx, bz] = puzzle.nodes[e.b];
      const x1 = px(ax), y1 = py(az), x2 = px(bx), y2 = py(bz);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
      let nx = -dy / L, ny = dx / L;
      if (ny > 0) { nx = -nx; ny = -ny; }

      let pathD = `M ${x1} ${y1} L ${mx} ${my} L ${x2} ${y2}`;
      let kx = Math.round(mx + 14 * nx);
      let ky = Math.round(my + 14 * ny);

      if (isParallel) {
        const cpx = Math.round(mx - 42 * nx);
        const cpy = Math.round(my - 42 * ny);
        pathD = `M ${x1} ${y1} Q ${cpx} ${cpy} ${x2} ${y2}`;
        kx = Math.round(mx - 28 * nx);
        ky = Math.round(my - 28 * ny);
      }

      const pillText = isClosed
        ? '×'
        : isParallel
          ? tr(lang, 'dup', 'berbilang')
          : showWeights
            ? `${e.km} km`
            : `${e.a}–${e.b}`;
      const pillW = isParallel ? 58 : showWeights ? 40 : 38;
      const arrowAttr = e.oneWay && !isClosed ? `marker-mid="url(#${markerId})"` : '';

      return `<g class="${classes}" ${attrStr}><path class="gg-edge-hit" d="${pathD}"/><path class="gg-road" d="${pathD}" ${arrowAttr}/><rect class="gg-pill" x="${kx - pillW / 2}" y="${ky - 9}" width="${pillW}" height="18" rx="6"/><text class="gg-km" x="${kx}" y="${ky + 4}">${pillText}</text></g>`;
    })
    .join('');

  const nodesSvg = puzzle.vertices
    .map(id => {
      const [x, z] = puzzle.nodes[id];
      const cx = px(x);
      const cy = py(z);
      const isHub = puzzle.hub === id;
      const isZone = zone.has(id);
      const cls = ['gg-node', isHub ? 'is-hub' : '', isZone ? 'is-zone' : ''].filter(Boolean).join(' ');
      return `<g class="${cls}"><circle cx="${cx}" cy="${cy}" r="15"/><text x="${cx}" y="${cy + 5}">${id}</text></g>`;
    })
    .join('');

  return `<figure class="graph-svg-card"><svg viewBox="0 -16 460 244" role="img" aria-label="${tr(lang, 'Bab 5 graph network diagram', 'Rajah rangkaian teori graf Bab 5')}"><defs><marker id="${markerId}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--map-arrow-fill)" stroke="var(--map-arrow-stroke)" stroke-width="1"/></marker></defs>${edgesSvg}${nodesSvg}</svg></figure>`;
}

/**
 * Create the standalone Main Menu / In-Shift Quick-Play dialog for Game 1 and Game 2.
 */
export function createGraphGamesDesk({ getLang = () => 'bm', onSfx = null } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'graph-game-dialog';
  dlg.setAttribute('aria-labelledby', 'gg-dialog-title');
  document.body.append(dlg);

  let gameKind = 'degreeAudit';
  let difficulty = 'easy';
  let seed = 101;
  let puzzle = generateDegreeAuditCase({ seed, difficulty });
  let values = {};
  let selectedIds = [];
  let result = null;
  let wrong = 0;
  let accepted = false;
  let attempts = {};

  const sfx = name => onSfx?.(name);
  const t = (en, bm) => (getLang() === 'en' ? en : bm);

  function buildCase(nextGame = gameKind, nextDiff = difficulty, nextSeed = seed) {
    gameKind = nextGame;
    difficulty = DIFFICULTIES.includes(nextDiff) ? nextDiff : 'easy';
    seed = nextSeed;
    puzzle = gameKind === 'degreeAudit'
      ? generateDegreeAuditCase({ seed, difficulty })
      : generateSubgraphCase({ seed, difficulty });
    values = {};
    selectedIds = [];
    result = null;
    wrong = 0;
    accepted = false;
  }

  function nextDiffName() {
    const idx = DIFFICULTIES.indexOf(difficulty);
    return idx >= 0 && idx < DIFFICULTIES.length - 1 ? DIFFICULTIES[idx + 1] : null;
  }

  function render() {
    const lang = getLang() === 'en' ? 'en' : 'bm';
    const stageMark = marks(wrong);
    const belowPass = !passed(stageMark);
    const title = gameKind === 'degreeAudit'
      ? t('Game 1: Vertex & Degree Audit', 'Permainan 1: Audit Bucu & Darjah')
      : t('Game 2: Subgraph & Min-Tree', 'Permainan 2: Subgraf & Pokok Minimum');

    const diffButtons = DIFFICULTIES.map(d =>
      `<button type="button" data-gg-diff="${d}" aria-pressed="${difficulty === d}">${difficultyLabel(d, lang)}</button>`
    ).join('');

    let promptText = '';
    let bodyControls = '';
    const showWeights = gameKind === 'subgraph' && difficulty === 'hard';
    const svgHtml = renderGraphGameSvg({
      puzzle,
      selectedIds,
      lang,
      interactive: gameKind === 'subgraph' && !accepted && !belowPass,
      useDataAct: false,
      showWeights
    });

    if (gameKind === 'degreeAudit') {
      promptText = difficulty === 'easy'
        ? t(`Undirected graph: count n(V), n(E), the degree of highlighted hub ${puzzle.hub}, and Σd(v).`, `Graf tak terarah: kira n(V), n(E), darjah hab ${puzzle.hub} yang diserlahkan, dan Σd(v).`)
        : difficulty === 'medium'
          ? t(`Directed one-way permits: count n(E), in-degree and out-degree at hub ${puzzle.hub} (two-way adds 1 to each), and Σd(v) = 2|E|.`, `Permit sehala: kira n(E), darjah masuk dan darjah keluar di hab ${puzzle.hub} (dua hala tambah 1 setiap satu), dan Σd(v) = 2|E|.`)
          : t(`Roadworks closure (×): exclude the closed road! Count remaining active edges, d_in and d_out at hub ${puzzle.hub}, and Σd(v) = 2 × active edges.`, `Kerja jalan ditutup (×): kecualikan jalan bertanda ×! Kira tepi aktif, d_in dan d_out di hab ${puzzle.hub}, serta Σd(v) = 2 × tepi aktif.`);

      const inputs = puzzle.fieldOrder.map(k => {
        const val = Number.isFinite(values[k]) ? values[k] : '';
        const fieldCls = result
          ? (result.fields[k] ? 'audit-field field-ok' : 'audit-field field-err')
          : 'audit-field';
        return `<label class="${fieldCls}"><span>${fieldPrompt(k, puzzle.hub, lang)}</span><input type="number" min="0" step="1" inputmode="numeric" data-gg-ans="${k}" value="${val}" ${accepted || belowPass ? 'disabled' : ''}></label>`;
      }).join('');
      bodyControls = `<div class="audit-inputs">${inputs}</div>`;
    } else {
      promptText = difficulty === 'easy'
        ? t(`Induced Subgraph: click the roads or buttons whose endpoints both belong to zone {${puzzle.zone.join(', ')}}.`, `Subgraf Teraruh: klik jalan atau butang yang kedua-dua hujungnya berada dalam zon {${puzzle.zone.join(', ')}}.`)
        : difficulty === 'medium'
          ? t('Simple Graph Repair: select the 2 faulty records (1 self-loop and 1 duplicate parallel edge) to REMOVE so the graph is simple.', 'Baiki Graf Mudah: pilih 2 rekod rosak (1 gelung dan 1 tepi berbilang) untuk DIBUANG supaya graf menjadi graf mudah.')
          : t(`Minimum Spanning Tree: pick ${puzzle.vertices.length - 1} cycle-free roads connecting all 6 vertices with minimum total km.`, `Pokok Rentangan Minimum: pilih ${puzzle.vertices.length - 1} jalan tanpa kitaran yang menghubungkan kesemua 6 bucu dengan jumlah km minimum.`);

      const kmSum = selectedIds.reduce((acc, idx) => acc + (Number(puzzle.edges[idx]?.km) || 0), 0);
      const summaryLine = difficulty === 'hard'
        ? `<p><b>${t('Selected','Dipilih')}:</b> ${selectedIds.length} / ${puzzle.vertices.length - 1} · <b>${kmSum} km</b></p>`
        : `<p><b>${t('Selected edges','Tepi dipilih')}:</b> ${selectedIds.length}</p>`;

      const edgeButtons = puzzle.edges.map((e, i) => {
        const arrow = e.oneWay ? '→' : '–';
        const tag = e.a === e.b
          ? `${e.a}–${e.b} (${t('loop', 'gelung')})`
          : e.faulty === 'parallel'
            ? `${e.a}${arrow}${e.b} (${t('dup', 'berbilang')})`
            : difficulty === 'hard'
              ? `${e.a}${arrow}${e.b} · ${e.km} km`
              : `${e.a}${arrow}${e.b}`;
        const pressed = selectedIds.includes(i);
        return `<button type="button" data-gg-edge="${i}" aria-pressed="${pressed}" ${accepted || belowPass ? 'disabled' : ''}>${i + 1}. ${tag}</button>`;
      }).join('');
      bodyControls = `${summaryLine}<div class="edge-toggle-grid">${edgeButtons}</div>`;
    }

    const statusHtml = result
      ? `<p class="notice ${result.ok ? 'success' : 'error'}" role="status">${result.explanation[lang]}</p>`
      : '';
    const nextDiff = nextDiffName();
    const actionButtons = belowPass
      ? `<button type="button" class="primary" data-gg-act="retry">${t('Repeat stage', 'Ulang peringkat')}</button>`
      : accepted
        ? `<button type="button" data-gg-act="new">${t('New case', 'Kes baharu')}</button>${nextDiff ? `<button type="button" class="primary" data-gg-act="next-diff">${t(`Next: ${difficultyLabel(nextDiff, 'en')}`, `Seterusnya: ${difficultyLabel(nextDiff, 'bm')}`)}</button>` : ''}`
        : `<button type="button" class="primary" data-gg-act="check">${t('Check answer', 'Semak jawapan')}</button><button type="button" data-gg-act="new">${t('New case', 'Kes baharu')}</button>`;

    dlg.innerHTML = `<div class="book-head"><b id="gg-dialog-title">${title}</b><button type="button" data-gg-act="close">${t('Close', 'Tutup')}</button></div><section class="book-body"><div class="difficulty-bar" role="group" aria-label="${t('Difficulty', 'Tahap kesukaran')}">${diffButtons}</div><p>${promptText}</p>${svgHtml}${belowPass ? `<p class="notice error" role="status">${t('Stage marks dropped below 60% (600/1000). Repeat to continue.', 'Markah turun di bawah 60% (600/1000). Ulang untuk meneruskan.')}</p>` : bodyControls}${statusHtml}<p class="score-note">${t('Stage marks', 'Markah peringkat')}: ${stageMark}/1000 (${markPercent(stageMark)}%) · ${t('Pass', 'Lulus')}: 600</p>${scoreStrip(attempts, t)}<div class="gg-actions">${actionButtons}</div></section>`;
  }

  dlg.addEventListener('input', e => {
    const key = e.target?.dataset?.ggAns;
    if (!key) return;
    values[key] = e.target.value === '' ? null : Number(e.target.value);
  });

  dlg.addEventListener('click', e => {
    const diffBtn = e.target.closest('[data-gg-diff]');
    if (diffBtn) {
      sfx('click');
      buildCase(gameKind, diffBtn.dataset.ggDiff, seed + 13);
      render();
      return;
    }

    const edgeEl = e.target.closest('[data-gg-edge]');
    if (edgeEl && !accepted && passed(marks(wrong))) {
      const idx = Number(edgeEl.dataset.ggEdge);
      const adding = !selectedIds.includes(idx);
      selectedIds = adding ? [...selectedIds, idx] : selectedIds.filter(x => x !== idx);
      sfx(adding ? 'edgeSelect' : 'edgeDeselect');
      result = null;
      render();
      return;
    }

    const act = e.target.closest('[data-gg-act]')?.dataset.ggAct;
    if (!act) return;
    if (act === 'close') {
      sfx('modalClose');
      dlg.close();
      return;
    }
    if (act === 'retry') {
      sfx('shopOpen');
      buildCase(gameKind, difficulty, seed);
      render();
      return;
    }
    if (act === 'new') {
      sfx('shopOpen');
      buildCase(gameKind, difficulty, seed + 29);
      render();
      return;
    }
    if (act === 'next-diff') {
      const next = nextDiffName();
      if (next) {
        sfx('shopOpen');
        buildCase(gameKind, next, seed + 31);
        render();
      }
      return;
    }
    if (act === 'check') {
      result = gameKind === 'degreeAudit'
        ? gradeDegreeAudit(puzzle, values)
        : gradeSubgraphCase(puzzle, selectedIds);
      submit(attempts, `${gameKind}:${difficulty}`, result.ok);
      if (result.ok) {
        accepted = true;
        sfx('success');
      } else {
        wrong++;
        sfx(passed(marks(wrong)) ? 'error' : 'shiftFail');
      }
      render();
    }
  });

  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const edgeEl = e.target.closest?.('.gg-edge[data-gg-edge]');
    if (!edgeEl) return;
    e.preventDefault();
    edgeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

  return {
    open(kind = 'degreeAudit', diff = 'easy') {
      sfx('modalOpen');
      buildCase(kind, diff, (seed || 100) + 1);
      render();
      dlg.showModal();
      dlg.scrollTop = 0;
    },
    refresh() {
      if (dlg.open) render();
    },
    close() {
      if (dlg.open) dlg.close();
    },
    state() {
      return { open: dlg.open, gameKind, difficulty, puzzle, selectedIds, accepted, wrong };
    }
  };
}
