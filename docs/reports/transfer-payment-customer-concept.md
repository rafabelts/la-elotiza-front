# Transfer payment and customer concept

**Roadmap milestone:** 6  
**Branch:** `feat/transfer-payment-customer-concept`  
**Status:** Implemented for manual review; uncommitted and not integrated.

## Feature and acceptance

A confirmed order can now be paid by cash or transfer. The payment dialog lets the cashier select a method and shows a stable transfer concept, `LE-YYYYMMDD-NNNN`, derived from the dated order folio. The concept is unique within the provisional browser store, can be copied, and can be shared through a prefilled WhatsApp handoff. Previously paid transfers retain their original `LE-UUID` concept on saved tickets. The cashier chooses a recipient and sends the message in WhatsApp; this application never claims delivery. The share flow follows [WhatsApp's documented prefilled-message link without a phone number](https://faq.whatsapp.com/5913398998672934/).

After the cashier verifies the transfer and chooses **Registrar transferencia como pagada**, the mock atomically records one dated transfer sale and closes the order. The closed order remains read-only, and its ticket shows the transfer method and concept. The existing cash path and ticket print action remain available.

| Acceptance criterion | Status |
| --- | --- |
| Transfer concept is unique within the defined browser-store scope | Met in implementation and tests |
| Transfer payment records one sale and closes/locks the order | Met in implementation and tests |
| WhatsApp action opens a prefilled handoff and reports popup/navigation failure honestly | Met in mocked browser-interaction tests; live handoff unverified |
| Ticket identifies transfer method and concept | Met in implementation and tests |

## Architecture and files

`Sale` is a discriminated union of cash and transfer records; `SaleTicket` carries either method's details. Pure rules create the concept and URL-encode the WhatsApp share message. `OrderService.payTransfer` and `useOrderLifecycle().payTransfer` extend the replaceable payment boundary. The browser mock checks concept collisions, rejects stale/cancelled/closed orders, records a timestamp through an injectable clock, and writes one sale plus the closed order in a single `localStorage` update. Operation keys make response-loss retries idempotent. Cash and transfer records coexist in the sale list. No backend endpoint or WhatsApp provider API was invented.

The share state remains local UI state. A direct click opens a blank tab, clears its opener relationship, then navigates to the prefilled WhatsApp URL. Popup or navigation failure shows an alert and leaves the concept available for manual copying. Opening WhatsApp is only a handoff; no sent or delivered acknowledgment is stored.

**Milestone 6 production files modified:**

- `src/features/order/types.ts`, `service.ts`, `mock-service.ts`, `use-order-lifecycle.ts`, `components/order-panel.tsx`
- `src/features/payment/rules.ts`, `components/cash-payment-dialog.tsx`, `components/ticket-dialog.tsx`
- `src/features/catalog/components/catalog-screen.tsx`
- `src/app/globals.css`

**Tests added:** `src/features/payment/transfer-rules.test.ts`, `transfer-service.test.ts`, `components/transfer-dialog.test.tsx`, and `src/app/transfer-flow.test.tsx`. `src/features/order/use-order-lifecycle.test.tsx` was extended for transfer retry behavior, and `src/app/cash-flow.test.tsx` was updated for the neutral payment launch label. Tests cover concept/URL rules, collisions, one-sale locking, failed writes, mixed sale records, idempotency, method switching, copy and WhatsApp failure states, transfer checkout, ticket details, and the cash regression.

## Validation and independent QA

Final `npm run check` passed all required local gates: ESLint, TypeScript, **108 tests across 27 files**, and the Next.js production build. `git diff --check` passed. These match the configured Husky pre-commit and pre-push commands; hooks were not bypassed. GitHub Actions has not run because the branch was not pushed.

**Independent QA verdict:** PASS WITH WARNINGS. No confirmed P0–P3 defect remains. Automated tests verify accessible roles, labels, status/error announcements, and browser API invocation through mocks. Responsive wrapping and reduced-motion styles were reviewed in code. Real WhatsApp handoff, manual viewport/zoom and assistive-technology behavior, and printer output were not verified in a browser. Playwright is not configured.

## Limits and integration readiness

Concept uniqueness is scoped to one browser store. The browser mock cannot provide shared-register uniqueness, cross-tab atomicity, or durable payment records. No bank-specific concept length or character policy is documented. The cashier manually marks a transfer as paid; the application does not verify receipt with a bank. WhatsApp recipient selection and sending happen outside the application, without delivery confirmation.

The branch was created from still-uncommitted milestone 4 and 5 work, so its working tree contains those prerequisites too. A focused Pull Request requires those earlier milestones to be committed or integrated under user authorization before committing this milestone separately. No commit, push, Pull Request, merge, or deployment was performed.
