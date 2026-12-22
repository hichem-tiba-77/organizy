# Frontend (Next.js)

@AGENTS.md

- Next.js 16: route-level auth lives in `src/proxy.ts` (the old `middleware.ts` name is deprecated). Cache Components is off (`next.config.ts`).
- API: only through `src/lib/api` (openapi-fetch + generated `schema.d.ts`). After any backend schema change run `npm run gen:api` (it asks the backend code via uv; no server needed).
- Dev against a throwaway backend: set `BACKEND_URL` (default `http://127.0.0.1:8000`) before `npm run dev`.
- Offline reading (decision 40): `public/sw.js` stores pages and assets (never `/api`; registered in production builds only, so test it on the sandbox, not `npm run dev`), `src/lib/persist.ts` saves the query cache to IndexedDB, `src/lib/connection.ts` decides online/offline by asking `/health`. A new main screen or default filter goes in `components/shell/use-offline-copy.ts` too.
- Offline changes (decision 41): writes listed in `WAITS` (`src/lib/outbox.ts`) are stored, then sent in order. A new write that may wait needs: a line in `WAITS`, a `newId()` if it creates something, and a `queued` callback in `unwrap(call, queued)` that updates the cached views (`features/tasks/offline.ts`). Anything else fails offline with "This needs a connection": disable its button with `useOnline()`. Change only the page's query (panels, filters) with `useSamePage()`, not the router.
- Live preview: `/dev/preview` (phone frames). `/design` (tokens and components) and the per-frame `?theme=` switch arrive with the design system (Phase 2 step 2). Both pages are dev-only.
- Checks before committing: `npm run lint && npm run typecheck && npm test && npm run format:check`.
- After `npx shadcn add`, change `import { cn } from "cn"` to `@/lib/utils` in the new files: that `cn` knows the custom type-scale classes (otherwise `text-body` silently drops a `text-*` colour).
