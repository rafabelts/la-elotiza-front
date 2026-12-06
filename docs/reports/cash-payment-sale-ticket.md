# Cash payment and sale ticket

**Roadmap milestone:** 5  
**Branch:** `feat/cash-payment-sale-ticket`  
**Status:** Implemented for manual review; uncommitted and not integrated.

## Feature and acceptance

A confirmed order with no pending edits can be paid in cash. The payment dialog shows the sale total, accepts an exact peso amount with up to two decimal places, rejects underpayment, and announces the calculated change. Confirming payment records one dated cash sale, closes the order, and displays a ticket with the customer, products, customizations, notes, total, method, received amount, and change. Closed orders reject later confirmation, cancellation, and payment mutations, render read-only, and keep their tickets accessible from `Órdenes` or a direct order URL.

The ticket's **Imprimir ticket** action calls the browser's `window.print()` from a user click. Print CSS isolates the ticket for the print view. If opening the print dialog throws, the UI reports the error and permits a print-only retry; the recorded sale is not repeated. The UI reports only that printing was requested, never that paper was printed.

| Acceptance criterion | Status |
| --- | --- |
| Valid cash payment records one sale with total, method, and timestamp | Met in implementation and tests |
| Change uses exact cents; underpayment is rejected | Met in implementation and tests |
| Closed order is immutable | Met in service guards and read-only UI tests |
| Ticket includes required sale details and invokes browser print | Met in implementation and automated tests; real print preview/output unverified |
| Duplicate payment and storage/print failure recovery | Met in implementation and tests |

## Architecture and files

`CashSale` and `SaleTicket` are provisional typed contracts. Pure payment rules parse decimal text into integer cents, calculate change, and derive a ticket from the persisted closed order. The underpayment policy is to reject received cash below the confirmed total. The replaceable `OrderService` exposes cash payment and sale listing without inventing a backend endpoint. Its browser mock writes the closed order and one sale in the same versioned `localStorage` operation, records the timestamp through an injectable clock, and uses an operation key for idempotent retries. Existing milestone 4 records without a sale are normalized on read. TanStack Query updates and invalidates the order list after payment.

**Milestone 5 production files modified:**

- `src/features/order/types.ts`, `service.ts`, `mock-service.ts`, `use-order-lifecycle.ts`, `components/order-panel.tsx`
- `src/features/catalog/components/catalog-screen.tsx`
- `src/app/(pos)/ordenes/page.tsx`, `src/app/globals.css`

**Production files added:**

- `src/features/payment/rules.ts`
- `src/features/payment/components/cash-payment-dialog.tsx`, `ticket-dialog.tsx`

**Tests added:** `src/features/payment/rules.test.ts`, `service.test.ts`, `components/payment-dialogs.test.tsx`, and `src/app/cash-flow.test.tsx`. `src/features/order/use-order-lifecycle.test.tsx` was extended. Tests cover money boundaries, dated and atomic sale storage, stale and closed guards, idempotent retry, failed writes, legacy records, ticket contents, print failure/retry, and the integrated confirm → cash → closed → ticket journey.

## Validation and independent QA

Final `npm run check` passed all required local gates: ESLint, TypeScript, **94 tests across 23 files**, and the Next.js production build. `git diff --check` passed. These satisfy the configured local pre-commit and pre-push commands; hooks were not bypassed. GitHub Actions has not run because no branch was pushed.

**Independent QA verdict:** PASS WITH WARNINGS. The reviewer found no confirmed blocking defect. Semantic labels, error announcements, dialog behavior, responsive CSS, and print CSS were reviewed. Browser print preview or printer output, actual Next client navigation and keyboard focus, and narrow viewport/zoom behavior were not manually verified. Playwright is not configured.

## Limits and integration readiness

The mock stores sales in one browser's `localStorage`. It cannot provide shared-register durability or atomic writes across tabs; production payment persistence needs a backend contract. Browser print invocation does not confirm that printing succeeded, and long-ticket pagination and printer hardware remain unverified. Transfer payment and WhatsApp belong to milestone 6. Cash drawer operation, preparation, delivery, and cash close were not added.

The branch was created from the still-uncommitted milestone 4 working tree, so it currently contains both milestones' changes. Before a focused Pull Request, the prerequisite milestone 4 work must be committed or integrated under user authorization, then milestone 5 can be reviewed and committed separately. No commit, push, Pull Request, merge, or deployment was performed.
