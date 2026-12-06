# Manager team administration

## Feature and acceptance

Milestone 9 of `docs/ROADMAP.md` is implemented on `feat/manager-team-administration`. In the development mock, an `encargado` can list staff, add a person with name, four-digit PIN and role, and revoke access. A `cajero` cannot reach the team route or invoke team actions directly. Removed staff cannot sign in, and their active mock sessions are invalidated. The prototype's case-insensitive duplicate-name, self-removal and last-manager safeguards are implemented as provisional demo rules; final production policy remains to be confirmed.

| Acceptance criterion | Status |
| --- | --- |
| Manager adds eligible staff and revokes access | Met in the development mock and tests |
| Removed staff cannot sign in or continue an active session | Met in mock integration tests |
| Cashier cannot administer the team through navigation or direct mutation calls | Met in route and server-action tests |
| Invalid name, PIN and role receive clear feedback | Met in validation and component tests |
| Local quality gate and independent QA | Met; PASS WITH WARNINGS |

## Architecture and implementation

The `api_integrator` added typed team contracts, pure input validation, a replaceable service boundary, server actions and a TanStack Query hook. Every list and mutation service entry checks the current session's manager role; the existing server route guard remains. The server-only, development-only mock stores staff in process memory, checks duplicate names at insertion, and protects self and last-manager access at removal. Revocation removes all matching session tokens. Team list and mutation results omit PINs. No backend endpoint was specified or invented, and the existing mock login remains unavailable in production.

The `designer` replaced the `Equipo` placeholder with the prototype's responsive staff list and add-person form. It includes native role radio inputs, masked PIN entry, field-associated errors, a current-user marker, keyboard-operable removal confirmation, focus recovery, and loading, empty, success and error feedback.

Milestone-owned production files: `src/app/(pos)/equipo/page.tsx`, `src/app/globals.css`, `src/features/session/mock-service.ts`, `src/features/session/session-store.ts`, and `src/features/team/{types,validation,errors,service,actions,use-team-administration}.ts`, plus `src/features/team/components/team-screen.tsx`.

## Tests and validation

The independent `reviewer` added 13 tests in `src/features/team/validation.test.ts`, `src/features/team/service.test.ts`, `src/features/team/use-team-administration.test.tsx`, and `src/features/team/components/team-screen.test.tsx`. They cover field validation, duplicate and concurrent additions, direct cashier action denial, authorized creation and revocation, rejected sign-in and revoked active sessions, production-disabled mock behavior, query cache updates, form and radio behavior, confirmation, focus, and loading/empty/error states.

Preliminary `npm run lint`, `npm run typecheck`, and `npm run test:ci` passed with the prior 128 tests. After QA, `npm run check` passed all required commands: ESLint, TypeScript, **141/141 tests across 35 files**, and the Next.js production build. `git diff --check` passed. `.husky/pre-commit` runs lint and typecheck, and `.husky/pre-push` runs `npm run check`; the local implementation is ready for these hooks. GitHub Actions has not run remotely.

## QA verdict, limitations, and integration readiness

Independent QA verdict: **PASS WITH WARNINGS**. No confirmed P0–P3 defects or production corrections remain. Static and component review covered labels, error association, role state, confirmation keyboard behavior and responsive reflow. Manual browser viewport, zoom, assistive technology and E2E both-role journeys remain unverified. The process-local development mock is not durable or suitable for production PIN security, session authorization across instances, or revocation across servers. Production use requires a backend identity and staff contract.

The branch was created while earlier confirmation, payment, preparation and cash-close milestones remained uncommitted in the working tree. The feature passes local checks and is ready for manual review. A focused Pull Request requires those prerequisite changes to be integrated or explicitly included. No commit, push, Pull Request, merge, deployment, or remote CI run was performed.
