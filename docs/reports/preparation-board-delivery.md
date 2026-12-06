# Preparation board and delivery

## Feature and acceptance

Milestone 7 of `docs/ROADMAP.md` is implemented on `feat/preparation-board-delivery`. Staff can view confirmed orders in preparation, delivered orders, cancelled orders, or all orders; mark individual comanda lines ready or pending; track line progress; and deliver a paid order. A paid but undelivered order remains on the preparation board. Delivery requires payment, while complete preparation is not required, matching the prototype policy. Delivery cannot be reversed. Cancelled and delivered orders are read-only on the board.

| Acceptance criterion | Status |
| --- | --- |
| Product preparation updates progress and persists in the browser mock | Met; unit, service, hook, and component tests cover it |
| Delivery updates the order and moves it to Entregadas | Met; paid-only rule and list transition tested |
| Cancelled orders are distinguishable from active and delivered orders | Met; separate filter, status, and read-only controls tested |
| Distinct accessible item state, textual progress, and responsive reflow | Implemented and statically reviewed; manual browser and assistive technology checks remain unverified |
| Common local quality gate | Met; all four commands pass |

## Architecture and implementation

The `api_integrator` extended `KitchenOrder` with prepared line IDs and `deliveredAt`, added pure preparation progress/filter rules, and added replaceable preparation and delivery methods to the existing order service. The browser `localStorage` mock enforces confirmed lines, payment before delivery, revision checks, replay-safe request IDs, and no mutation after cancellation or delivery. Older stored orders are normalized to empty preparation progress and no delivery timestamp. Reconfirming an edited comanda resets its preparation marks; paying preserves marks. TanStack Query mutations update and invalidate the shared orders query. No backend endpoint was specified or invented.

The `designer` rebuilt `Órdenes` with the four prototype filters, order cards, line controls, progress, payment and fulfillment labels, edit or ticket access, paid-only delivery, and loading, empty, success, and error feedback. Controls use native buttons with distinct accessible names and pressed states; progress has a native element and text. Cards and actions use responsive grid and wrapping styles.

Milestone-owned production files: `src/app/(pos)/ordenes/page.tsx`, `src/app/globals.css`, `src/features/order/types.ts`, `src/features/order/preparation-rules.ts`, `src/features/order/mock-service.ts`, `src/features/order/service.ts`, and `src/features/order/use-order-lifecycle.ts`. The service and hook files also contain prerequisite milestone 4–6 work already present in this uncommitted workspace.

## Tests and quality checks

The independent `reviewer` added `src/features/order/preparation.test.ts` for progress, toggle and undo, revision and replay protection, reconfirmation reset, payment preservation, partial preparation delivery, cancelled guards, legacy storage, and write failures. They expanded `src/app/orders-page.test.tsx` for filters, empty states, accessible item controls, progress, delivery transition, and failure feedback; expanded `src/features/order/use-order-lifecycle.test.tsx` for retry and cache behavior; and updated `src/app/cash-flow.test.tsx` so the paid-undelivered ticket regression follows the new board filter.

Preliminary `npm run lint` and `npm run typecheck` passed. The preliminary `npm run test:ci` found one obsolete cash-flow expectation for the replaced Cobradas filter; the reviewer corrected that test to check the intended paid-undelivered behavior. After QA, `npm run check` passed: ESLint, TypeScript, **117/117 tests across 28 files**, and the Next.js production build. `git diff --check` passed. `.husky/pre-commit` runs lint and typecheck; `.husky/pre-push` runs the same full `check` script. The local implementation is ready for those hooks. GitHub Actions has not run remotely.

## Independent QA and limitations

QA verdict: **PASS WITH WARNINGS**. The reviewer found no confirmed P0–P3 defects and requested no production corrections. Static and component review covered labels, states, keyboard-operable controls, visible-focus styling, and CSS reflow. Manual viewport, zoom, assistive technology, and browser E2E confirm→prepare→deliver checks remain unverified because a Playwright/browser validation run is not configured. The browser mock is device-local; it cannot provide shared-register persistence or cross-tab atomicity. Real REST contracts remain unspecified.

The branch and working tree also contain uncommitted changes from the earlier confirmation, cash payment, and transfer payment milestones, which are dependencies for this feature. This milestone is ready for manual review and passes local commit/push hooks, but a focused Pull Request requires those prerequisite changes to be integrated or explicitly included. No commit, push, Pull Request, merge, deployment, or remote CI run was performed.
