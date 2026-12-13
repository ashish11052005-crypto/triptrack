# Project memory

## Product intent & audience

- Driver management application with role-based access (admin, driver).
- Admins manage drivers and related operations; drivers have a separate driver-facing experience.
- First registered user was promoted to admin; all subsequent public signups become drivers by default.
- Admin can add drivers from the "Drivers" page, which auto-creates driver accounts.

## Brand personality & voice

- Tone is direct, helpful, and production-minded.
- Communication favors concise instructions and clear next steps.

## Visual design & UX direction

- Stack: Vite + React (JSX), Tailwind CSS, Lucide React icons, `@/` path alias (`src/`).
- Build production-worthy, non-generic UIs; avoid cookie-cutter layouts.
- Key screens inferred: Signup/Login, Admin Dashboard, Drivers management page, driver-facing views.
- Role-based routing: admin lands on Admin Dashboard after login; drivers land on driver view.
- Users may need to sign out and back in (or reload) for role changes to take effect.

## Decisions, constraints & rationale

- Only the first account could use the admin promotion key; subsequent admin promotions are manual.
- Public signup page always creates driver-role accounts, not admins.
- No extra UI theme or icon packages beyond what the template provides unless explicitly requested.
- Import project modules via `@/` alias, not deep relative paths.

## Open questions & assumptions

- Database and auth implementation details not yet confirmed.
- Full set of admin capabilities beyond driver management is unspecified.
- Driver-side features and workflows beyond login are not yet detailed.
- No explicit branding, color palette, or typography direction given yet beyond "beautiful, production-worthy."