import {degree,degreeSum,direct,generate,induced,inspectTrip,minimumTree,reviewTrip,roadBetween,solve,treeWeight} from '../mjs/adaptive.mjs';
import {marks,markPercent,passed} from '../mjs/score.mjs';

const fruits = {apple:['Apple','Epal'],banana:['Banana','Pisang'],orange:['Orange','Oren'],mango:['Mango','Mangga'],watermelon:['Watermelon','Tembikai']};
const layouts = {grid:['Grid City','Bandar Grid'],river:['Circular River Hub','Hab Sungai Melingkar'],star:['Radial Star Valley','Lembah Bintang'],web:['Spiderweb Outpost','Pos Sarang Labah-labah']};
const stages = ['degree','subgraph','tree','trip'];
const money = cents => `RM ${(cents/100).toFixed(2)}`;
const arrowPath = path => path.join(' → ');
const sameSet = (a,b) => a.length === b.length && b.every(id => a.includes(id));
const pair = (r, traffic = true) => `${r.a}${traffic && r.oneWay ? ' → ' : ' – '}${r.b}`;

export function adaptiveDesk(language, onSfx = null, calculator = null) {
  const sfx = name => onSfx?.(name);
  const dialog = document.createElement('dialog');
  dialog.className = 'adaptive-desk';
  dialog.setAttribute('aria-labelledby','adaptive-title');
  document.body.append(dialog);
  let profile = {level:1,streak:0,focus:'start'}, scenario, options, source, round = 0;
  let stage, chosen, path, buys, objective, numbers, errors, evidence, results, report, attemptReview, feedback;
  const t = (en,bm) => language() === 'en' ? en : bm;
  const label = entries => t(...entries);
  const fruit = id => label(fruits[id]);
  const place = id => {
    if (id === scenario.start) return t('Town depot','Depoh bandar');
    if (id === scenario.end) return t('School','Sekolah');
    if (id === 'A') return t('Apple market','Pasar epal');
    if (id === 'D') return t('Apple orchard','Dusun epal');
    if (id === 'B' && scenario.shops.B) return t('Banana grove','Kebun pisang');
    if (id === 'C' && scenario.shops.C) return t(`${fruit(Object.keys(scenario.shops.C)[0])} stall`,`Gerai ${fruit(Object.keys(scenario.shops.C)[0]).toLowerCase()}`);
    if (id === 'E') return t('Residential house','Rumah kediaman');
    if (id === 'F') return t('Community farm','Ladang komuniti');
    return t('Junction','Simpang');
  };
  const topic = key => ({degree:t('Vertex degree','Darjah bucu'),subgraph:t('Induced subgraph','Subgraf teraruh'),tree:t('Spanning tree','Pokok merentang'),km:t('Distance calculation','Pengiraan jarak'),budget:t('Budget review','Semakan bajet'),optimal:t('Route choice','Pemilihan laluan'),direction:t('Road directions and closures','Arah dan penutupan jalan'),stock:t('Shop stock and order quantities','Stok kedai dan kuantiti pesanan')})[key];
  const stageKeys = () => stage === 3 ? ['km','budget','optimal'] : [stages[stage]];
  const locked = () => stageKeys().some(k => !passed(marks(errors[k] || 0)));
  const button = (id,text,attrs='') => `<button type="button" data-ad="${id}" ${attrs}>${text}</button>`;
  const numerical = (id,text,step='1') => `<label>${text}<input type="number" data-number="${id}" min="0" step="${step}" inputmode="${step==='1'?'numeric':'decimal'}" value="${numbers[id] ?? ''}"></label>`;
  const integer = id => /^\d+$/.test(numbers[id] ?? '') ? Number(numbers[id]) : NaN;
  const cents = id => /^\d+(\.\d{1,2})?$/.test(numbers[id] ?? '') ? Math.round(Number(numbers[id])*100) : NaN;
  const tri = n => ({0:t('Introductory','Asas'),1:t('Intermediate','Pertengahan'),2:t('Mastery','Penguasaan')})[n-1];
  function restartCase() {
    scenario = generate(crypto.getRandomValues(new Uint32Array(1))[0],profile.level,profile.focus);
    options = solve(scenario); round++; stage = 0; evidence = {right:0,wrong:{}}; results = {};
    errors = {}; report = null; objective = 'distance'; resetControls();
  }
  function resetControls() {
    chosen = []; path = [scenario.start]; buys = {}; numbers = {}; feedback = null; attemptReview = null;
  }
  function wrong(key, submitted = true) {
    evidence.wrong[key] = (evidence.wrong[key] || 0) + 1;
    if (submitted) errors[key] = (errors[key] || 0) + 1;
  }
  function reason() {
    if (profile.focus === 'start') return t('First case: read a small network and buy one fruit.','Kes pertama: baca rangkaian kecil dan beli satu jenis buah.');
    if (profile.focus === 'progress') return t('Selected after accurate work on the previous case. Two clean cases unlock the next level.','Dipilih selepas jawapan tepat dalam kes sebelumnya. Dua kes tanpa kesilapan membuka tahap seterusnya.');
    return t(`This case revisits ${topic(profile.focus).toLowerCase()} based on the previous case.`,`Kes ini mengulang ${topic(profile.focus).toLowerCase()} berdasarkan kes sebelumnya.`);
  }
  function mapView() {
    const svgNodes = Object.fromEntries(scenario.vertices.map(v => [v.id,v.xy]));
    const driven = new Set(path.slice(1).map((id,i) => roadBetween(scenario,path[i],id)?.id));
    const tree = report?.tree.ids ?? [];
    const roads = scenario.roads.map(r => {
      const [x,y] = svgNodes[r.a], [u,v] = svgNodes[r.b], mx = (x+u)/2, my = (y+v)/2;
      const selected = stage >= 3 ? driven.has(r.id) : chosen.includes(r.id);
      const offset = (r.id%3 - 1)*12;
      return `<g class="ad-road${selected?' ad-selected':''}${r.closed?' ad-closed':''}">${tree.includes(r.id)?`<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" class="ad-tree"/>`:''}<path d="M${x},${y} L${mx},${my} L${u},${v}" ${r.oneWay && !r.closed ? 'marker-mid="url(#ad-arrow)"':''}/><text x="${mx+offset}" y="${my-9+offset}">${r.closed?'×':r.km+' km'}</text></g>`;
    }).join('');
    const nodes = scenario.vertices.map(({id,xy:[x,y]}) => `<g class="${scenario.shops[id]?'ad-shop':''}"><circle cx="${x}" cy="${y}" r="17"/><text class="ad-vertex" x="${x}" y="${y+5}">${id}</text></g>`).join('');
    return `<figure class="ad-map"><svg viewBox="0 0 630 245" role="img" aria-label="${t('Weighted road network; the vertex and road lists follow','Rangkaian jalan berpemberat; senarai bucu dan tepi di bawah')}"><defs><marker id="ad-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#174f43"/></marker></defs>${roads}${nodes}</svg><figcaption>${t('Letters mark vertices. Arrows are one-way; × is closed. Distances are in km. Map not to scale.','Huruf menandakan bucu. Anak panah menunjukkan jalan sehala; × bermaksud ditutup. Jarak dalam km. Peta tidak mengikut skala.')} ${report?t('Orange: your trip. Blue: minimum coverage tree (directions ignored).','Jingga: laluan anda. Biru: pokok liputan minimum (arah diabaikan).'):''}</figcaption></figure>`;
  }
  function legend() {
    const thm = degreeSum(scenario);
    return `<details class="ad-legend"${stage===0?' open':''}><summary>${t('Vertex set V and weighted edge set E','Set bucu V dan set tepi berpemberat E')}</summary><p>V = {${scenario.vertices.map(v=>`${v.id}: ${place(v.id)}`).join('; ')}}</p><p>E = {${scenario.roads.filter(r=>!r.closed).map(r=>`(${pair(r)}, ${r.km} km)`).join(', ')}}</p><p>Σd(v) = ${thm.sum} = 2 × ${thm.edges} (${t('2 × open edges','2 × bilangan tepi terbuka')})</p>${scenario.roads.some(r=>r.closed)?`<p>${t('Closed (not in E)','Ditutup (tiada dalam E)')}: ${scenario.roads.filter(r=>r.closed).map(r=>`${pair(r)}, ${r.km} km`).join('; ')}</p>`:''}</details>`;
  }
  function tripControls() {
    const trip = inspectTrip(scenario,path,buys), here = path.at(-1);
    const stock = Object.entries(scenario.shops).map(([id,items]) => `<li><b>${id} · ${place(id)}</b><ul>${Object.entries(items).map(([f,item]) => {
      const count = buys[id]?.[f] ?? 0, ok = here === id && count < item.stock && trip.collected[f] < scenario.order[f];
      return `<li>${fruit(f)}: ${item.stock-count} ${t('in stock at','dalam stok pada harga')} ${money(item.price)} ${t('each','seunit')}. ${t('Bought','Dibeli')}: ${count}${here===id?`<div class="choices">${button(`plus-${id}-${f}`,t(`Add ${fruit(f)}`,`Tambah ${fruit(f)}`),ok?'':'disabled')}${button(`minus-${id}-${f}`,t(`Remove ${fruit(f)}`,`Kurangkan ${fruit(f)}`),count?'':'disabled')}</div>`:''}</li>`;
    }).join('')}</ul></li>`).join('');
    return `<fieldset><legend>${t('Choose what to optimise','Pilih sasaran pengoptimuman')}</legend><label><input type="radio" name="adaptive-goal" value="distance" ${objective==='distance'?'checked':''}> ${t('Shortest trip within budget; if tied, spend less.','Laluan terpendek dalam bajet; jika seri, pilih belanja lebih rendah.')}</label><label><input type="radio" name="adaptive-goal" value="cost" ${objective==='cost'?'checked':''}> ${t('Lowest total spend within budget; if tied, travel less.','Jumlah belanja terendah dalam bajet; jika seri, pilih jarak lebih pendek.')}</label></fieldset><div class="ad-trip"><section><h3>${t('Order checklist','Senarai semak pesanan')}</h3><ul>${Object.entries(scenario.order).map(([f,n])=>`<li>${fruit(f)}: <strong>${trip.collected[f]} / ${n}</strong></li>`).join('')}</ul><p><b>${t('Budget','Bajet')}:</b> ${money(scenario.budget)} · ${t('Fuel','Bahan api')}: ${money(scenario.fuel)}/km</p><p>${t('Route','Laluan')}: <b>${arrowPath(path)}</b></p><p>${t('Odometer','Odometer')}: <b data-odometer>${trip.km} km</b></p><p>${t('Fruit spend so far','Belanja buah setakat ini')}: ${money(trip.goods)}</p><div class="choices">${scenario.vertices.filter(v=>v.id!==here).map(v=>button(`node-${v.id}`,`${v.id} · ${place(v.id)}`,here===scenario.end?'disabled':'')).join('')}${button('undo',t('Undo last road','Undur satu jalan'),path.length>1?'':'disabled')}</div></section><section><h3>${t('Shop stock and prices','Stok dan harga kedai')}</h3><ul class="ad-stock">${stock}</ul></section></div><div class="ad-inputs">${numerical('km',t('Your distance calculation (km)','Pengiraan jarak anda (km)'))}${numerical('total',t('Total spending: fruit + fuel (RM)','Jumlah belanja: buah + bahan api (RM)'),'0.01')}${numerical('balance',t('Budget remaining (RM)','Baki bajet (RM)'),'0.01')}</div>`;
  }
  function review() {
    const {actual,shortest,cheapest,tutor,ledger,theorem} = report.trip;
    const next = direct(profile,evidence);
    return `<p>${t('Your selected trip','Laluan pilihan anda')}: <strong>${arrowPath(path)}, ${actual.km} km</strong></p><ul><li>${t('Shortest feasible trip','Laluan sah terpendek')}: ${arrowPath(shortest.path)} · ${shortest.km} km · ${money(shortest.total)}</li><li>${t('Lowest total spending','Jumlah belanja terendah')}: ${arrowPath(cheapest.path)} · ${cheapest.km} km · ${money(cheapest.total)}</li><li>${t('Budget review','Semakan bajet')}: ${money(scenario.budget)} − (${money(actual.goods)} + ${money(actual.fuel)}) = <strong>${money(actual.balance)}</strong></li><li>${t('Bab 10 financial ledger','Lejar kewangan Bab 10')}: ${t('COGS (sold fruit)','KBD (buah terjual)')} ${money(ledger.cogs)} · ${t('Unsold stock (Inventory asset, not COGS)','Stok belum dijual (Aset inventori, bukan KBD)')} ${money(ledger.inventoryAsset)} · ${t('10% emergency reserve','Simpanan kecemasan 10%')} ${money(ledger.emergencyReserve)}</li><li>${t('Bab 5 graph proof','Bukti graf Bab 5')}: Σd(v) = ${theorem.sum} = 2 × ${theorem.edges} · ${t('AI Tutor junction note','Nota simpang Tutor AI')}: ${t(`Inspect ${tutor.pivot} (${place(tutor.pivot)}, d(${tutor.pivot}) = ${tutor.pivotDegree}, in ${tutor.incoming}, out ${tutor.outgoing})`,`Periksa ${tutor.pivot} (${place(tutor.pivot)}, d(${tutor.pivot}) = ${tutor.pivotDegree}, masuk ${tutor.incoming}, keluar ${tutor.outgoing})`)}</li><li>${t('Your spanning tree','Pokok merentang anda')}: ${report.selectedTree.map(id=>pair(scenario.roads[id],false)).join(', ')} · ${report.selectedKm} km</li><li>${t('Minimum coverage tree','Pokok liputan minimum')}: ${report.tree.ids.map(id=>pair(scenario.roads[id],false)).join(', ')} · ${report.tree.km} km</li></ul><p>${t('A route is a journey. A tree connects every vertex and need not be drivable in that order.','Laluan ialah perjalanan. Pokok menghubungkan setiap bucu dan tidak semestinya boleh dilalui mengikut tertib itu.')}</p><h3>${t('Marks by skill','Markah mengikut kemahiran')}</h3><ul>${Object.entries(results).map(([k,n])=>`<li>${topic(k)}: ${n}/1000</li>`).join('')}</ul><p>${t('Next case','Kes seterusnya')}: ${tri(next.level)} · ${next.focus==='progress'?t('Ready to progress','Sedia untuk maju'):topic(next.focus)}</p>${button('new',t('Start next case','Mula kes seterusnya'),'class="primary"')}`;
  }
  let selectedTree = [], selectedKm = 0;
  function render(focus) {
    const heads = [topic('degree'),topic('subgraph'),topic('tree'),t('Plan your shopping trip','Rancang perjalanan membeli-belah'),t('Shopping and network report','Laporan belian dan rangkaian')];
    const prompts = [scenario.level===1?t(`Ignoring traffic direction, how many roads meet at ${scenario.hub}?`,`Abaikan arah trafik. Berapakah bilangan tepi yang bertemu di ${scenario.hub}?`):t(`At ${scenario.hub}, give the undirected degree, in-degree and out-degree. A two-way road counts once in each direction.`,`Di ${scenario.hub}, beri darjah tak terarah, darjah masuk dan darjah keluar. Jalan dua hala dikira sekali bagi setiap arah.`),t(`Select every open road whose two ends are in {${scenario.zone.join(', ')}}. Ignore directions for this induced subgraph.`,`Pilih semua jalan terbuka yang kedua-dua bucunya berada dalam {${scenario.zone.join(', ')}}. Abaikan arah bagi subgraf teraruh ini.`),t(`Connect all ${scenario.vertices.length} vertices using exactly ${scenario.vertices.length-1} open roads, without a cycle. Ignore traffic direction; any spanning tree counts.`,`Hubungkan semua ${scenario.vertices.length} bucu menggunakan tepat ${scenario.vertices.length-1} jalan terbuka tanpa kitaran. Abaikan arah trafik; sebarang pokok merentang diterima.`),t(`Start at ${scenario.start}, buy the exact order, and finish at ${scenario.end}. Include fruit and fuel in the budget. Calculate the distance, total spend and remaining budget before submitting.`,`Bermula di ${scenario.start}, beli kuantiti tepat dan tamat di ${scenario.end}. Masukkan belanja buah serta bahan api dalam bajet. Kira jarak, jumlah belanja dan baki sebelum menghantar.`)];
    const content = stage===4 ? review() : locked() ? `<p class="notice error" role="status">${t('Stage score fell below 60% (600/1000). Repeat this whole stage to continue.','Markah peringkat turun di bawah 60% (600/1000). Ulang keseluruhan peringkat ini untuk meneruskan.')}</p>${button('retry',t('Repeat whole stage','Ulang keseluruhan peringkat'),'class="primary"')}` :
      (stage===0?`<div class="ad-inputs">${numerical('degree',topic('degree'))}${scenario.level>1?numerical('in',t('In-degree','Darjah masuk'))+numerical('out',t('Out-degree','Darjah keluar')):''}</div>`:stage<3?`<p>${t('Roads selected','Jalan dipilih')}: ${chosen.length}</p><div class="choices">${scenario.roads.map(r=>button(`edge-${r.id}`,`${pair(r,false)} · ${r.km} km${r.closed?t(' (closed)',' (ditutup)'):''}`,`aria-pressed="${chosen.includes(r.id)}" ${r.closed?'disabled':''}`)).join('')}</div>`:tripControls())+`<div class="actions">${button('check',t('Check answer','Semak jawapan'),'class="primary"')}</div>`;
    const previous = dialog.activeElement ?? document.activeElement;
    const returnControl = previous?.dataset?.ad;
    const legendOpen = dialog.querySelector('.ad-legend')?.open;
    const keepCalc = Boolean(calculator?.el && dialog.contains(calculator.el));
    if (keepCalc) calculator.el.remove();
    const calcBtn = calculator ? button('calc', '', `class="calc-trigger-btn" aria-controls="stage-calculator" aria-expanded="${Boolean(calculator.isOpen?.())}"`) : '';
    dialog.innerHTML = `<div class="book-head"><strong>${t('Adaptive practice','Latihan adaptif')}</strong><div class="book-tools">${calcBtn}${button('lang',t('Bahasa Melayu','English'))}${button('close',t('Close','Tutup'))}</div></div><div class="book-body"><p class="ad-case">${label(layouts[scenario.layout])} · ${t('Level','Tahap')} ${scenario.level}: ${tri(scenario.level)} · <span>${t('Case','Kes')} ${round}</span></p><h2 id="adaptive-title" tabindex="-1">${heads[stage]}</h2>${stage<4?`<p>${prompts[stage]}</p>`:''}${mapView()}${legend()}${content}${stage<4?`<p class="ad-marks">${stageKeys().map(k=>`${topic(k)}: ${marks(errors[k]||0)}/1000 (${markPercent(marks(errors[k]||0))}%)`).join(' · ')}. ${t('Pass: 600 (60%). Each incorrect submission costs 200 marks.','Lulus: 600 (60%). Setiap jawapan salah menolak 200 markah.')}</p>`:''}<p class="ad-feedback" role="status">${feedback?feedback():''}</p><details><summary>${t('Why this case?','Mengapa kes ini?')}</summary><p>${reason()} ${t('Case seed','Benih kes')}: <code data-ad-seed>${scenario.seed}</code></p></details></div>`;
    if (keepCalc) dialog.append(calculator.el);
    calculator?.refreshLang?.();
    if (!focus && legendOpen!==undefined) dialog.querySelector('.ad-legend').open = legendOpen;
    if (focus) {dialog.querySelector('h2').focus({preventScroll:true});dialog.scrollTop=0;}
    else if (returnControl) (dialog.querySelector(`[data-ad="${returnControl}"]:not(:disabled)`) ?? dialog.querySelector('[data-ad=check], [data-ad=retry]'))?.focus({preventScroll:true});
  }
  function check() {
    const d = degree(scenario,scenario.hub);
    let checks;
    if (stage===0) checks = {degree:integer('degree')===d.total && (scenario.level===1 || integer('in')===d.incoming && integer('out')===d.outgoing)};
    else if (stage===1) checks = {subgraph:sameSet(chosen,induced(scenario,scenario.zone))};
    else if (stage===2) checks = {tree:treeWeight(scenario,chosen)!==null};
    else {
      const trip = inspectTrip(scenario,path,buys);
      if (!trip.complete) {
        wrong('stock',false);
        sfx('error');
        feedback = () => t('Deliver the exact order to the school before checking the calculations. Undo the last road if you reached the school too early.','Hantar pesanan tepat ke sekolah sebelum menyemak pengiraan. Undur satu jalan jika tiba terlalu awal.');
        render(false); return;
      }
      attemptReview = reviewTrip(scenario,path,buys,objective,integer('km'),cents('total'),options);
      checks = {...attemptReview.checks,budget:attemptReview.checks.budget && cents('balance')===trip.balance};
    }
    for (const [key,ok] of Object.entries(checks)) if (!ok) wrong(key);
    if (!Object.values(checks).every(Boolean)) {
      sfx(locked() ? 'shiftFail' : 'error');
      const messages = {
        degree:() => t('Count the open roads that touch the named vertex. Follow the arrow when counting incoming and outgoing roads.','Kira jalan terbuka yang bertemu di bucu tersebut. Ikut anak panah untuk kiraan masuk dan keluar.'),
        subgraph:() => t('Check both ends of each selected road. Keep all open roads whose endpoints are both in the set.','Semak kedua-dua hujung setiap jalan. Kekalkan semua jalan terbuka dengan kedua-dua bucu dalam set.'),
        tree:() => t('Trace from the depot to every vertex. If a group is isolated or a loop remains, change a road.','Jejak dari depoh ke setiap bucu. Jika ada kumpulan terasing atau kitaran, ubah pilihan jalan.'),
        km:() => t('Add the kilometre weights for every hop, including any repeated road.','Tambah pemberat kilometer setiap langkah, termasuk jalan yang diulang.'),
        budget:() => attemptReview.actual.balance<0?t(`This plan exceeds the budget by ${money(-attemptReview.actual.balance)}. Compare fruit prices and fuel together.`,`Pelan melebihi bajet sebanyak ${money(-attemptReview.actual.balance)}. Bandingkan harga buah dan kos bahan api bersama.`):t('Add the item costs and fuel (km × rate), then subtract the total from the budget.','Tambah kos buah dan bahan api (km × kadar), kemudian tolak jumlah daripada bajet.'),
        optimal:() => {
          const {actual,target,shortest,kmGap,tutor}=attemptReview;
          const via = shortest.path.slice(1,-1).join(', ');
          const extraCost = actual.total - target.total;
          const delta = objective === 'cost' && extraCost > 0
            ? t(`Your plan costs ${money(extraCost)} more than a ${target.km} km plan costing ${money(target.total)}.`,`Pelan anda berharga ${money(extraCost)} lebih tinggi daripada pelan ${target.km} km yang berharga ${money(target.total)}.`)
            : kmGap > 0 && objective === 'distance'
              ? t(`Your trip is ${kmGap} km longer than a ${shortest.km} km option via ${via}.`,`Laluan anda ${kmGap} km lebih jauh daripada pilihan ${shortest.km} km melalui ${via}.`)
              : t(`Compare your ${actual.km} km, ${money(actual.total)} trip with a ${target.km} km, ${money(target.total)} option.`,`Bandingkan perjalanan anda (${actual.km} km, ${money(actual.total)}) dengan pilihan ${target.km} km, ${money(target.total)}.`);
          const tutorNote = tutor.fuelSavedKm > 0
            ? t(`Passing through junction ${tutor.pivot} (d(${tutor.pivot}) = ${tutor.pivotDegree}) saves ${tutor.fuelSavedKm} km (${money(tutor.fuelSavedCents)} in fuel).`,`Melalui simpang ${tutor.pivot} (d(${tutor.pivot}) = ${tutor.pivotDegree}) menjimatkan ${tutor.fuelSavedKm} km (${money(tutor.fuelSavedCents)} kos bahan api).`)
            : t(`Inspect junction ${tutor.pivot} (d(${tutor.pivot}) = ${tutor.pivotDegree}) to compare connected shop branches.`,`Periksa simpang ${tutor.pivot} (d(${tutor.pivot}) = ${tutor.pivotDegree}) untuk membandingkan cabang kedai.`);
          return `${delta} ${tutorNote} ${t('Compare the road weights, shop prices and your chosen objective.','Bandingkan pemberat jalan, harga kedai dan sasaran anda.')}`;
        }
      };
      feedback = () => Object.keys(checks).filter(k=>!checks[k]).map(k=>messages[k]()).join(' ');
      render(false); return;
    }
    for (const key of stageKeys()) {results[key]=marks(errors[key]||0);evidence.right++;}
    if (stage===2) {selectedTree=[...chosen];selectedKm=treeWeight(scenario,chosen);}
    if (stage===3) report={trip:attemptReview,tree:minimumTree(scenario),selectedTree,selectedKm};
    stage++;
    sfx(stage===4 ? 'shiftComplete' : stage===3 ? 'success' : 'cashRegister');
    if (stage<4) resetControls();
    else feedback = null;
    render(true);
  }
  dialog.addEventListener('input', event => {const {number}=event.target.dataset;if(number)numbers[number]=event.target.value;});
  dialog.addEventListener('change', event => {if(event.target.name==='adaptive-goal')objective=event.target.value;});
  dialog.addEventListener('cancel', event => {
    if (calculator?.isOpen?.()) {
      event.preventDefault();
      calculator.close({ restoreFocus: true });
    }
  });
  dialog.addEventListener('close', () => {
    calculator?.close?.({ restoreFocus: false, silent: true });
    calculator?.reparentToBody?.();
    source?.focus();
  });
  dialog.addEventListener('click', event => {
    const actionBtn = event.target.closest('[data-ad]');
    const action = actionBtn?.dataset.ad;
    if (!action) return;
    if (action==='calc') { calculator?.toggle?.(actionBtn, dialog); return; }
    if (action==='close') { sfx('modalClose'); return dialog.close(); }
    if (action==='lang') { document.querySelector('#lang')?.click(); return render(false); }
    if (action==='new' && report) {profile=direct(profile,evidence);restartCase();sfx('shopOpen');return render(true);}
    if (action==='retry' && locked()) {for(const k of stageKeys())errors[k]=0;resetControls();sfx('shopOpen');return render(true);}
    if (locked() || stage>3) return;
    if (action==='check') return check();
    feedback=null;
    if (action.startsWith('edge-') && (stage===1 || stage===2)) {
      const id=Number(action.slice(5));
      if (scenario.roads[id]?.closed) { sfx('error'); return; }
      const added=!chosen.includes(id);
      chosen=added?[...chosen,id]:chosen.filter(x=>x!==id);
      sfx(added?'edgeSelect':'edgeDeselect');
    } else if (action.startsWith('node-') && stage===3) {
      const id=action.slice(5),here=path.at(-1);
      if (here===scenario.end) return;
      if (roadBetween(scenario,here,id)) { path.push(id); sfx('routeStep'); }
      else {
        const adjacent=scenario.roads.find(r=>r.a===here&&r.b===id||r.b===here&&r.a===id);
        wrong('direction',false);
        sfx('error');
        feedback=()=>adjacent?.closed?t('That road is closed. Find an open route.','Jalan itu ditutup. Cari laluan terbuka.'):adjacent?t('That is the wrong direction on this one-way road.','Arah ini bertentangan dengan jalan sehala.'):t('No road joins those vertices. Use an adjoining road in E.','Tiada jalan antara bucu tersebut. Gunakan jalan bersebelahan dalam E.');
      }
    } else if (action==='undo' && path.length>1) {
      const removed=path.pop(); if (!path.includes(removed)) delete buys[removed];
      sfx('undo');
    } else if (/^(plus|minus)-/.test(action) && stage===3) {
      const [op,id,f]=action.split('-'), item=scenario.shops[id]?.[f];
      if (id!==path.at(-1) || !item) return;
      const current=buys[id]?.[f]??0, qty=current+(op==='plus'?1:-1);
      if (qty<0 || qty>item.stock || op==='plus' && inspectTrip(scenario,path,buys).collected[f]>=scenario.order[f]) { sfx('error'); return; }
      if (qty) (buys[id]??={})[f]=qty;
      else {delete buys[id][f];if (!Object.keys(buys[id]).length) delete buys[id];}
      sfx(op==='plus'?'pack':'undo');
    }
    render(false);
  });
  return event => {source=event?.currentTarget ?? document.activeElement;if (!scenario)restartCase();sfx('modalOpen');render(false);dialog.showModal();dialog.querySelector('h2').focus({preventScroll:true});};
}
