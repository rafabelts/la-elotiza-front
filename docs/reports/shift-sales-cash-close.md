# Shift sales and cash close

## Feature and acceptance

Milestone 8 of `docs/ROADMAP.md` is implemented on `feat/shift-sales-cash-close`. A cashier can enter the opening fund, review completed sales and payment subtotals, count cash, see expected cash and variance, save a close, and request printing of its saved record. The written cashier requirement governs access; the prototype's encargado wording is not used as a restriction. The prototype's $500 fund and seeded sales were examples and were not installed as defaults.

| Acceptance criterion | Status |
| --- | --- |
| Completed sales for the current shift, excluding cancelled orders | Met; sale ledger and shift boundary tested |
| Cash plus transfer subtotals reconcile to total | Met; pure rules and mixed-ledger tests |
| Expected cash includes opening fund once; variance is counted minus expected | Met; zero, positive, and negative variance tested |
| Empty shift and invalid counted amount | Met; form, rules, and service tests |
| Close saves a printable record without silent data loss | Met for the browser mock; print-dialog request and retry tested, physical printing unverified |
| Local quality gate and independent QA | Met; PASS WITH WARNINGS |

## Architecture and implementation

The `api_integrator` added typed `ShiftSnapshot`, `ShiftTotals`, transfer detail, and immutable `ShiftCloseRecord` contracts; pure reconciliation and amount rules; a replaceable shift service; a browser `localStorage` mock; and a TanStack Query hook. No REST endpoint was specified or invented. The initial shift includes existing ledger sales not captured in a prior close. Each later shift excludes sale IDs saved in previous closes. The cashier records the opening fund once per open shift, including zero. The close service checks count validity, shift revision, and the previewed sales signature, then persists a sale and transfer snapshot before returning the record. Request IDs support safe replay; corrupted stored records and failed writes surface errors. The latest saved close remains available for reprinting after reload.

The `designer` replaced the `Corte` placeholder with metric cards, a transfer detail table, opening-fund and counted-cash forms, variance summary, loading/empty/success/error states, and a printable close view. The table has scoped headers and focusable horizontal overflow; labels and associated errors describe amount inputs. Responsive grid, wrapping, tabular numerals, visible-focus styling, and print CSS follow the design system. `window.print()` is invoked only after a close record is saved. The UI says a print dialog was requested and allows reprint if the invocation fails; the browser cannot verify that paper was printed or that a user accepted the dialog.

Milestone-owned production files: `src/app/(pos)/corte/page.tsx`, `src/app/globals.css`, `src/features/shift/types.ts`, `src/features/shift/rules.ts`, `src/features/shift/service.ts`, `src/features/shift/mock-service.ts`, and `src/features/shift/use-shift-close.ts`.

## Automated tests and validation

The independent `reviewer` added `src/features/shift/rules.test.ts` (fund inclusion, subtotals, variance, invalid and overflow amounts), `src/features/shift/service.test.ts` (mixed cash and transfer sales, cancelled exclusion, shift boundaries, stale preview, replay and duplicate close, storage failures and corruption), and `src/app/cash-close.test.tsx` (empty and count states, accessible transfer table, saved print behavior, print failure and reprint, load error). Eleven tests were added.

Preliminary `npm run lint`, `npm run typecheck`, and `npm run test:ci` passed with the prior 117 tests. After QA, `npm run check` passed all required commands: ESLint, TypeScript, **128/128 tests across 31 files**, and the Next.js production build. `git diff --check` passed. `.husky/pre-commit` runs lint and typecheck; `.husky/pre-push` runs `npm run check`, so the local implementation is ready for those hooks. GitHub Actions has not run remotely.

## QA verdict, limitations, and integration readiness

Independent QA verdict: **PASS WITH WARNINGS**. The reviewer found no confirmed P0–P3 defects and requested no production corrections. Static and component review covered labels, error association, table headers, focusable overflow, print CSS, and responsive reflow. Manual viewport, zoom, assistive technology, end-to-end browser flow, actual printer result, and remote CI remain unverified. Browser storage is device-local and cannot guarantee cross-tab atomicity, shared-register durability, or production authorization; a backend contract and printer capability decision are still required for production use.

This branch was created while the previous confirmation, payment, transfer, and preparation milestones remained uncommitted in the working tree. The local quality gates pass and the feature is ready for manual review. A focused Pull Request requires those prerequisite changes to be integrated or explicitly included. No commit, push, Pull Request, merge, deployment, or remote CI run was performed.

## Follow-up: saved close history and print layout

The shift snapshot now exposes every saved close on this device, newest first, while retaining `lastClose` for compatibility. The `Corte` screen previews the three most recent records, with a right-aligned **Ver todos** link to `/corte/historial`. The history route lists every saved cut with individual details and print actions. The cash-count panel appears first at full content width, followed by the three summary cards in a row on wide screens. The transfer table appears only when transfers exist.

Printing uses a dedicated print-only receipt outside the expandable history details. Selecting a close mounts that specific receipt before calling the browser print dialog, so a collapsed detail does not leave the print view empty. Automated tests cover two successive closes, selecting an older record, and receipt availability at print invocation. Physical printer output and browser PDF preview still require manual verification. History remains local to this browser's provisional store; it does not synchronize across devices.
