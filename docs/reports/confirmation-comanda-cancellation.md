# Confirmation, comanda, and cancellation

**Roadmap milestone:** 4  
**Branch:** `feat/confirmation-comanda-cancellation`  
**Status:** Implemented and ready for manual review; not committed or integrated.

## Feature and acceptance

An eligible draft can be confirmed into a kitchen comanda with a UUID-based internal order ID and a date-scoped numeric folio. See the [provisional folio policy](../order-folio-policy.md). The comanda captures customer, quantities, product customizations, notes, total, and revision. Confirmed orders appear once in the initial `Órdenes` preparation list and can be reopened for editing. Edits show a pending reconfirmation state; confirming them replaces the comanda under the same ID and folio. The last confirmed comanda remains distinguishable while edits are pending.

Cancellation requires an explicit dialog. Cancelling either an unconfirmed draft or a confirmed unpaid order stores a cancelled record; a draft receives its folio at cancellation. Cancelled orders cannot be reconfirmed, appear under `Canceladas`/`Todas`, and are excluded from the preparation filter. The stored status is available for later sales and cash-close logic. No payment, preparation completion, or delivery behavior was added.

| Acceptance criterion | Status |
| --- | --- |
| Valid confirmation creates a uniquely identified comanda and one preparation entry | Met in implementation and tests |
| Edited confirmed order needs reconfirmation and retains identity | Met in implementation and tests |
| Draft and confirmed unpaid cancellation persist as cancelled and cannot proceed to payment | Met in implementation and tests; payment UI is a later milestone |
| Duplicate confirmation and failed save recovery | Met in implementation and tests |

## Architecture and files

`KitchenOrder` and `Comanda` are provisional typed contracts. Pure lifecycle rules validate confirmation and detect edits. A replaceable `OrderService` separates UI from the browser mock. The mock stores orders and operation results in versioned `localStorage`; folios are unique within the local register, requests carry idempotency keys, and revisions reject stale updates. TanStack Query owns the order list, mutations, and invalidation. The draft remains local until confirmation; reopening a saved order hydrates its draft before editing is enabled. No backend endpoint was specified or invented.

**Production files modified:**

- `src/features/order/types.ts`, `use-draft-order.ts`, `components/order-panel.tsx`
- `src/features/catalog/components/catalog-screen.tsx`
- `src/app/(pos)/ordenes/page.tsx`, `src/app/globals.css`

**Production files added:**

- `src/features/order/lifecycle-rules.ts`, `service.ts`, `mock-service.ts`, `use-order-lifecycle.ts`
- `src/features/order/components/comanda-dialog.tsx`, `cancel-order-dialog.tsx`

The order panel, comanda preview, cancellation dialog, and initial orders list use the existing design tokens and native dialog focus handling. Statuses have text labels, errors are announced, and the layout includes narrow-screen and reduced-motion styles.

## Tests and validation

**Tests added:** `src/features/order/lifecycle.test.ts` (rules, unique IDs, revisions, cancellation, storage failures), `src/features/order/use-order-lifecycle.test.tsx` (duplicate mutation and retry), and `src/app/orders-page.test.tsx` (listing, reopening, error state). `src/app/page.test.tsx` was updated for the newly enabled confirmation flow and now covers confirm, comanda, edit, reconfirm, cancellation, and failure feedback.

After implementation and QA corrections, `npm run check` passed: ESLint, TypeScript, **80 tests across 19 files**, and the production build. `git diff --check` passed. These are the required local Husky pre-commit and pre-push checks. GitHub Actions has not run because nothing was pushed.

**Independent QA verdict:** PASS WITH WARNINGS. No confirmed blocking defect remains. The reviewer inspected accessibility and responsive CSS, tested direct order reopening in jsdom, and verified lifecycle failure paths. Browser-level Next navigation, keyboard focus, narrow viewport/zoom behavior, and print preview were not verified. Playwright is not configured; a local browser inspection attempt could not connect to the browser access host.

## Limits and integration readiness

The browser-only mock is provisional: it cannot provide shared-register consistency, cross-tab atomic writes, or durable business records. Real authentication and backend order persistence remain separate integration decisions. Comanda printing was not implemented because the printer behavior is unresolved in the roadmap. Cancelled records are available to downstream accounting, but payment and cash-close exclusion logic belongs to later milestones.

The branch is ready for manual review and, after explicit authorization, a commit and Pull Request targeting `main`. Remote CI and branch protection must pass before any merge. No commit, push, Pull Request, merge, or deployment was performed.
