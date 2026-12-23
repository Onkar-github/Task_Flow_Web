# Agent instructions — Task Flow Web

Instructions for future AI coding agents working in this frontend repository.

## Read first

Before implementing anything:

1. [`README.md`](./README.md) — purpose, planned stack, placeholders
2. [`../docs/PRD.md`](../docs/PRD.md) — product scope and accepted product rules
3. [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) — system design
4. [`../docs/DECISIONS.md`](../docs/DECISIONS.md) — ADRs and decision status

This repository is frontend-only. Do not invent a backend here. Do not claim the app runs until a real toolchain exists.

## Ask before major architecture changes

Do not switch away from React, Vite, TypeScript, Material UI, TanStack Query, dnd-kit, or cookie-based session consumption without an explicit human decision. Do not introduce a new state library, GraphQL client, or CSS framework without approval; update an ADR when an architectural change is accepted.

Shared notes must use **TipTap** for the editor UI and **Yjs** for concurrent document state, with **Socket.IO** as the planned collaboration transport. Do not replace this model with last-write-wins document replacement without explicit human approval and a new ADR.

Do not implement board-level permission overrides in the MVP without explicit human approval and a new ADR. Workspace role applies to every board in that workspace.

Zustand is allowed only where client-side shared UI state is useful. Server data belongs in TanStack Query.

## Product rules that must remain consistent

- The **workspace is the authorization boundary**. The user's workspace role applies to all boards in that workspace; do not model independent board roles or overrides in the MVP.
- Task status is derived from the task's Kanban column. Do not maintain a second, independently editable status value that could contradict the column.
- Role-aware UI should hide or disable actions the current role cannot perform:
  - **Owner:** full workspace control; can grant/revoke Admin roles and permanently delete boards.
  - **Admin:** can manage Members and Viewers and archive/restore boards, but cannot grant/revoke Admin roles, affect the Owner, or permanently delete boards.
  - **Member:** can create/edit/move/reorder tasks and edit shared notes, but cannot manage membership/roles or manage boards.
  - **Viewer:** read-only.
- UI permission guards are for usability only. The backend remains the source of truth and must enforce every permission.
- Private notes, AI model training, and voice features are out of scope for v1.

## Shared notes and real-time collaboration

- Use TipTap as the rich-text editor and Yjs as the collaborative document model.
- Use Socket.IO as the planned transport only through the collaboration protocol agreed with the backend; do not assume a provider or wire protocol that has not been selected.
- Handle initial synchronization, reconnect/recovery, pending local edits, and clear saving/error states. Do not imply an edit is durably saved until the backend confirms the persistence path.
- Do not treat a Socket.IO broadcast as durable persistence. The backend persists Yjs updates and/or snapshots in PostgreSQL.
- Do not invent a last-write-wins fallback for concurrent edits.

## Prefer small, reviewable changes

- One concern per change (for example, a form, a board-column component, or a query hook).
- Do not scaffold the entire product in one pass unless asked.
- Do not rewrite unrelated files.
- Keep API request/response types aligned with the backend contract and validate untrusted response data where appropriate.

## Tests

When implementing behavior, add or update tests:
- Permission-aware UI states for Owner, Admin, Member, and Viewer.
- Viewer mutation controls are hidden or disabled; Admin cannot see controls to grant/revoke Admin roles or permanently delete boards.
- Forms and API boundaries validate data.
- Shared notes cover concurrent edits, reconnect/loading/error states, and backend persistence failures using mocked APIs or collaboration adapters.
- Do not disable or weaken tests or validation to get a green run.

## Secrets and security

- Never hardcode API keys, session secrets, or credentials.
- Never add a Gemini (or other model) API key to Vite env files exposed to the browser.
- Call only the first-party backend for AI, authentication, and application data.
- Treat all user input as untrusted. Keep Zod (or equivalent) validation at form and API-response boundaries.
- Do not store session tokens in `localStorage`; session consumption uses server-managed HttpOnly cookies unless a new ADR explicitly replaces that decision.
- Never treat client-supplied workspace or board identifiers as proof of access.

## Scope and dependencies

- Do not install dependencies or generate `package.json` unless the user asked for that step.
- Do not add features outside the requested scope or outside the PRD MVP.
- Do not initialize Git in the parent `AI_Task_Flow/` folder.
- Do not modify the backend repository unless the task says to.
- Do not claim the app, tests, or deployment work unless actually verified.

## Design decisions

Document important architectural trade-offs in `../docs/DECISIONS.md` or request human approval when a decision changes the agreed architecture. Keep implementation details consistent with the shared PRD and architecture docs.
