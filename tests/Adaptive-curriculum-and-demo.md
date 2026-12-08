# Adaptive practice: curriculum and demo evidence

The references below use the printed page numbers in the supplied KSSM Form 4 textbook chapters.

| Source | What the student does | What the game checks |
|---|---|---|
| `Bab5.pdf`, pp. 130–135: recognise a network as a graph; compare directed/undirected graphs | Read the named locations as V and the roads as E. Count the open roads touching a junction and, at higher levels, count incoming and outgoing directions separately. | Correct degree, with both direction counts at levels 2 and 3. The separate Chapter 5 Dispatch Challenge also assesses removing loops and duplicate edges from a simple graph. |
| `Bab5.pdf`, pp. 139–143: identify and draw subgraphs and trees | Select the original open roads inside a given vertex subset. Connect the whole map without a cycle. | The full induced edge set and any valid spanning tree; the minimum-weight spanning tree is a comparison, not a requirement for passing. |
| `Bab5.pdf`, pp. 135–138 and 146–149: weighted networks and network problems | Plan a route, obey one-way arrows and closures, buy the requested fruit and sum the distance in kilometres. | A legal, complete shopping trip. For the distance objective, the shortest feasible trip wins, with cost as the tiebreaker. |
| `Bab10.pdf`, pp. 272–277 and 282: financial planning, implementing a plan and evaluating feasibility | Plan spending on fruit and fuel, calculate total expenses and remaining budget, compare alternative plans. | The exact total and budget balance, plus a feasible least-cost plan when the spending objective is selected. This is an application of financial planning, not the entire personal financial-plan presentation standard. |

The application uses rule-based AI, not an LLM. `Assessment 2 Requirement (Group) (1).pdf`, p. 1, names adaptive learning algorithms and intelligent features as examples for the AI bonus, but implementation alone does not establish the grade.

## Demonstrate the adaptation

1. Open **Adaptive practice: Shopping and routes**. Show the case seed and reason under **Why this case?**. Complete two cases without mistakes to unlock the next level. Level 3 adds a third fruit, a closed shortcut and a tighter budget.
2. On a mastery case, price the longer discount route. Submit it with the distance objective selected. The mentor compares the route in kilometres with a shorter feasible plan. Switch to lowest spending and submit the same valid calculations to show why the longer route can win on cost.
3. Show the report’s trip, alternative routes, budget calculation and coverage tree. In a case with direction mistakes, continue to see the director choose Circular River Hub to reinforce those decisions. The guided shift and its score remain separate.

## Reproduce

- `node --test tests/*.test.mjs`: includes 384 generated cases (128 seeds at each of three levels), repeatability, positive weights, legal complete stock-constrained routes, budget arithmetic, route ties, closure and one-way checks, and adaptation under different error histories. The routing engine enumerates feasible baskets, then applies Dijkstra to each distinct set of required shop visits. The result is compared by distance and total spending. All money is stored in sen.
- `node tests/adaptive-browser.mjs`: completes all three levels in an isolated Chromium profile; checks language switching, Escape and focus, generated baskets, the route-gap hint, a 390 px viewport and the targeted next map. Screenshots: `evidence/10-adaptive-mobile.png` and `evidence/11-adaptive-report.png`.

These are developer checks. No student learning gains, classroom usability results or rubric score have been measured.
