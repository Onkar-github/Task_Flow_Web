# AI Task Flow web

React, TypeScript, Vite, Material UI, and TanStack Query frontend for the sibling Task Flow backend. The public landing page includes sign-in, registration, and a sample board. Signed-in users can manage workspaces, use Kanban and shared notes, and view activity, notifications, analytics, and AI suggestions according to their role.

## Start locally

Start the backend with its migrations applied and an allowed frontend origin of `http://localhost:5173`. Then run these from this directory.

```powershell
npm ci
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies API, Socket.IO, and Hocuspocus traffic to `http://localhost:5000`. Set `TASK_FLOW_BACKEND` to use a different local backend address. Configure production hosting to forward `/api`, `/socket.io`, and `/collaboration` (including WebSocket upgrades) to the backend, or set `VITE_API_ORIGIN` before building and configure backend cookie and origin settings to match that deployment.

## Build and browser tests

```powershell
npm run build
npm test
```

Browser tests use Chrome, the sibling backend dependencies and its generated Prisma client. They read the backend `.env` for the test PostgreSQL server. Set `DATABASE_URL` in the shell to select another local test server. The runner requires database creation privileges and applies migrations to a randomly named disposable database, then removes it. The backend runs in stub AI mode during browser tests. Screenshots and failure traces are saved under `test-results/`.

See the [frontend brief](../docs/FRONTEND_PLAN.md), [requirements](../docs/PRD.md), and [architecture](../docs/ARCHITECTURE.md).
