# PKIMM regression harness

These tests pin what the released PKIMM widget does today, so a refactor can be shown not to change it. They add no behaviour of their own. Each gate compares the current output with a committed golden file in `__goldens__/` and fails with a line diff when they differ.

Run them with the rest of the suite (`npm test`) or alone:

```bash
npm test -- src/regression
```

## Gates

| #   | Test file                                            | Goldens                                                                | Protects                                                                                                                                                                                |
| --- | ---------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `outline.dom.test.tsx`                               | `outline.{empty,partial,full}.txt`                                     | Structure of every tab in Self and Full view: headings, landmarks, live regions, controls with accessible name, classes, value and state, visible labels, and counts of card blocks.    |
| 2   | `classInventory.dom.test.tsx`, `compiledCss.test.ts` | `classes.txt`, `tokens.txt`                                            | Every class name that can appear in the DOM (rendered, styled, or literal in source), with the unprefixed ones listed first, and every `--pkimm-*` custom property with its default.    |
| 3   | `compiledCss.test.ts`                                | `css.digests.txt`, `css.primitives.txt`                                | Compiled CSS: a digest per stylesheet, and the full compiled text of the shared primitives in `src/components/ui/`.                                                                     |
| 4   | `storage.test.ts`, `storage.firstRun.dom.test.tsx`   | `storage.idb.txt`, `storage.firstRun.txt`                              | IndexedDB layout and records, the read-back round trip, the state stamp, and the one-time import of `localStorage["pkimm-sa"]` (target database, marker, order, source left untouched). |
| 5   | `exportShare.test.ts`                                | `export.{quick,full}.yaml.txt`, `export.digests.txt`, `share.urls.txt` | The downloaded YAML byte for byte, its file name, export then import, and share links including the compressed `full` param.                                                            |
| 6   | `pdfText.test.tsx`                                   | `pdf.{self,attestation,assessment,detailed}.txt`, `pdf.layout.txt`     | Text layer of each report tier through the real renderer, page counts, and a per-page layout digest (positions rounded to 2 pt).                                                        |
| 7   | `scoringOracle.test.ts`                              | `scoring.txt`                                                          | Overall, per-module and per-category results, raw and floored, checked against the golden table and against a second implementation written in the test.                                |
| 8   | `publicSurface.dom.test.tsx`                         | none                                                                   | The `<self-assessment>` element and the attributes it reads, the empty UMD export, and the requirement card shortcuts (digits, `f`, `n`, `p`, arrows).                                  |
| 9   | `bundleBudget.test.ts`                               | none (a constant in the file)                                          | Size of `dist/self-assessment.js` and its UMD wrapper. Skipped when `dist/` is absent, so run `npm run build` first.                                                                    |

Fixtures come from `src/test-utils/reportFixtures.ts` through `harness.ts`: `empty`, `quick` (category ratings only), `partial` (a few requirement ratings) and `full` (every requirement rated, notes, evidence, workspace, action plans). Ids and timestamps are fixed, and the clock is frozen at `FIXED_NOW`.

## Reading the outline goldens

One line per element that has a role, a class or text of its own: kind, name in quotes, classes, then value and state. Indentation is nesting. To stay small:

- `#3` marks the first subtree of a shape; `= #3 1a2b3c4d` is a later subtree of the same shape, reduced to one line with a hash of its full outline. A change inside any repeated card changes its hash.
- `… ×96 more like it 1a2b3c4d` replaces a run of six or more siblings that differ only in text.
- After the first tab of a view mode, the shell (header, tabs, chart rail) is given as its difference from that first tab.
- The save-status chip is kept as an element without its text, because the text depends on write timing.

## Changing a golden on purpose

1. Make the change.
2. Regenerate: `UPDATE_GOLDENS=1 npm test -- src/regression` (add a file name to limit it to one gate).
3. Read `git diff src/regression/__goldens__` and check that every changed line is one you meant. A hash-only change (`= #3 …`, a CSS digest, a layout digest) tells you where to look, not what changed: compare the source diff for that card, stylesheet or page.
4. Commit the goldens with the change that caused them, and say in the commit message which behaviour changed.

For the bundle budget, edit `BASELINE_BYTES` in `bundleBudget.test.ts` to the new size from a production build.

A golden that changes in a commit meant to be a pure refactor is the harness doing its job: the refactor changed behaviour.

## Not covered

jsdom has no layout, so nothing here checks rendered pixels, sticky offsets, the host page's cascade, focus order, timing (debounces, timers), cross-tab behaviour, or an upgrade and rollback against the published `/v2.0.1/` page. Those need a real browser.
