# Shop-and-Route | Kedai runcit & logistik rangkaian

**Windows:** double-click **Start Game.cmd**. It opens the game in the default browser and serves this folder only, on the local machine. Keep the terminal open while playing. Requires Python 3 and a modern WebGL 2 browser (Chrome or Edge recommended). No npm install, build, account, or Internet connection needed. Do not open index.html directly.

**Manual start:** from this folder run `python serve.py`. For a fixed classroom demonstration URL use `python serve.py --port 8536`, then visit `http://127.0.0.1:8536/`.

### Main menu and illustrated field guide
Choose Enter shop to begin. Main menu / Resume shift returns you to the same in-memory shift. How to play opens a six-station illustrated guide in the selected language. Use Close or Escape to leave it. The delivery map workshop can be opened from the menu, guide or map.

### Play one shift
1. Choose a measurable savings goal with a deadline.
2. Pack the customer's fruit and seal the order.
3. Select vertices from **S** (shop) to **H** (house). A one-way road can only be used in its indicated direction. Undo to try another route before dispatch. The van follows the route you submit, even if another route would be cheaper.
4. On the same map, plan multi-drop coverage: connect all five locations with four existing roads and no cycle. Ignore traffic direction when designing this undirected coverage network. Use the workshop to inspect degree and build delivery subgraphs.
5. Read the ledger, calculate actual net cash flow and transfer 10% of total income to emergency savings. The results slip distinguishes profit, cash flow and cash left after savings. Two unsold stock units remain inventory, not cost of goods sold.

The game starts in Bahasa Melayu; **EN/BM** switches language without restarting. Drag to orbit, scroll/pinch to zoom, double-click to reset the view. Map choices also have keyboard-operable panel buttons. After results, open the next shift to change fruit, quantity and fuel rate. Register or log in from the main menu to autosave your shop shift locally. Reopen using Start Game.cmd (127.0.0.1:18536) in the same browser, log in and choose Resume shift. Separate practice challenges are not saved. Guest progress is temporary. Clearing browser site data deletes profiles and saves. No account data is uploaded.

### Adaptive practice: Shopping and routes
From the main menu, choose **Latihan adaptif: Belian dan laluan** (English: **Adaptive practice: Shopping and routes**). This mode uses a generated 2D route map and leaves the guided 3D shift and its saved score unchanged.

1. Read the generated vertex and edge sets. Work out the junction’s degree, select an induced subgraph and build a spanning tree.
2. Choose whether to prioritise distance or spending. Select a vertex to travel there, buy fruit from the shop at that vertex, then deliver the exact order to the school. The budget covers both fruit and fuel. Use Undo to remove the last hop; purchases from a stop disappear if that stop is no longer on your route.
3. Submit the distance, total spending and budget remaining. The report compares your trip with both best feasible plans and shows the minimum-weight coverage tree separately.

The offline director starts with one fruit. Two clean cases move you up a level, to a two-fruit order and then a three-fruit order with one-way roads and a closure. Repeated errors can move you down a level. **Why this case?** shows what the director chose to revisit and the map seed. Closing or switching languages keeps the case in the current tab; reloading starts a new practice session. No learner data is sent anywhere.

### Learning and scoring
- After login, the top bar shows your nickname and total score. It adds the marks for each completed stage, keeps them across shifts, and saves them with your local profile. Practice challenges do not contribute to the shift total. Restart resets the shift, fund and score.
- **Bab 5:** compare a weighted directed route; build a connected, cycle-free tree on five vertices.
- **Bab 10:** select a savings target, distinguish cash flow from profit and allocate emergency savings.
- Each assessed stage starts with 1,000 available marks. A wrong submission deducts 200. Complete the task with at least 600 to pass. Below 600, review the targeted hint and restart that stage only. The retry resets its available marks, not the cumulative correct/incorrect counts. Ledger cash flow and savings are assessed separately. First-attempt checks are diagnostic, not the pass gate.

### Models & source
`assets/manifest.json` identifies the seven runtime exports, their source paths and SHA-256 hashes. These represent the shop, separate item library, van, shop manager, hijab manager and two customers. Animated exports are used where available. The hijab manager is a static model. Archived revisions and duplicate rest-pose exports are not extra characters. `tools/prepare_assets.py` can re-copy the selected exports from the original project layout; it is **not** required to play. Three.js and GLTFLoader are vendored in `vendor/` for offline use.

`rules.mjs` contains the graph, shift economy and marking threshold; `main.js` runs the bilingual task panel; `world.js`, `shop.js` and `town.js` render the two playable spaces. Game prices and distances are teaching scenarios, not real-world market data. Profiles work locally. No cloud leaderboard or external AI service is required.

### Run checks
- `node --test tests/*.test.mjs` — guided and adaptive rules, route and budget optimisation, mastery cutoff, and seeded-map validation.
- `node tests/adaptive-browser.mjs` — play through all adaptive levels in isolated Chromium, switch BM/EN, check route feedback and next-case selection, and capture mobile/report evidence. Set `PYTHON=python3` if needed or `SHOP_ROUTE_URL=http://127.0.0.1:18536/` to use an already running local server.
- `node tests/browser-smoke.mjs` — clean Chromium profile, real local HTTP server, WebGL model loading, full playable shift and mobile layout. Requires Node 22+, Python 3 and Chrome/Edge on Windows (else set `CHROME_PATH`). Writes evidence to `tests/evidence/`. This is a developer smoke test, not a student usability study.
