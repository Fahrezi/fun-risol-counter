# risol-counter — Project Memory

Food-order counter for "Dagangan Luthfi" (fried snack stall). Indonesian UI. Two roles:

- **Buyer** (`/`): read-only-ish view of menu, stock, leaderboard, order history per customer, QR/GoPay payment info.
- **Owner** (`/owner/*`): password-gated order taking, order management, stock, dashboard.

## Active stack (what actually ships)

| Part | Tech | Deploy |
|---|---|---|
| `worker/` | Hono on Cloudflare Workers + D1 (SQLite) | `wrangler deploy` → `risol-counter-api` |
| `frontend/` | Vue 3 + Vite 8 + TypeScript, Tailwind v4, TanStack Vue Query, vue-router, PWA | Cloudflare Pages project `risol-counter` |

Root `npm run dev` runs worker (`wrangler dev`, port 8787) and frontend together. Vite proxies `/api` → `http://localhost:8787` and strips `/api`.

`backend/` is a **legacy NestJS prototype** (JSON file store, port 4001). Not used by the frontend, not deployed, missing stock/status/auth-session features. Do not add features there; change `worker/` instead.

## Commands

```bash
npm run dev                  # worker + frontend concurrently
npm run deploy               # migrate remote D1, deploy worker, deploy frontend
cd worker && npm run db:migrate:local   # apply D1 migrations locally
cd worker && npm run type-check
cd frontend && npm run type-check && npm run build
```

CI: `.github/workflows/deploy.yml` deploys worker then frontend on push to `main`. Needs secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, var `VITE_API_BASE`.

## Data model (`worker/migrations/`)

- `foods(id, name, price, icon)` — seeded: risol-mayo 5000, risol-sayur 4000, pisang-coklat 4500, ketan-serundeng 6000.
- `customers(id, name)` — unique case-insensitive name (`lower(name)`).
- `orders(id, list_name, total, created_at, status, payment_method)` — `status` = `pending` | `settled`; payment method required when settled.
- `order_items(order_id, food_id, name, price, qty)` — name/price snapshotted at order time.
- `food_stock(food_id PK, qty, stock_date)` — one row per food, current-day stock.
- `stock_history(...)` — archived end-of-day stock rows.
- `settings(id=1, secret_hash)` — SHA-256 of owner password. No plaintext secret in code.
- `sessions(token, created_at, expires_at)` + `login_attempts(ip, attempts, locked_until)`.
- `app_meta(key, value)` — operational markers; currently `stock_day` for rollover.

## Domain rules

- **Timezone**: all "today" logic uses Jakarta time (`UTC+7`, helpers `todayJakarta` / `dateJakarta` in `worker/src/index.ts`).
- **Stock rollover**: `rolloverStock()` checks `app_meta.stock_day` (plus a warm-isolate cache), so it only does work once per Jakarta day. Rows from previous days with qty > 0 are copied to `stock_history`, stock resets to 0 with today's date. A free daily Cron Trigger (`0 17 * * *` UTC = 00:00 Jakarta) also runs it; lazy checks remain as fallback.
- **Orders**: only orders created today (Jakarta date) can be edited or stock-restored on delete. Creating/editing validates stock and adjusts `food_stock` in the same `db.batch()`.
- **Buyer summary**: `GET /buyer/summary` returns per-customer pending/all-time/today/week totals + current stock in one response. Cached `public, max-age=0` in browser (always revalidates) and `caches.default` edge cache 30s (per `Origin`), purged best-effort on mutations. `useBuyerSummaryQuery` sets `staleTime: 0` + refetch on mount/focus so SPA navigation cannot pin stale totals. Buyer home must use this, not `/orders`.
- **Auth**: `POST /auth/verify` compares SHA-256 hash, 5 attempts then 1-hour lockout per IP. Session cookie `mmdg_session`, 7-day TTL, `SameSite=None; Secure`, stored in D1. `httpOnly: false` intentionally — frontend checks cookie presence when offline (`frontend/src/lib/auth.ts`).
- **Offline outbox**: food + customer writes go through `localStorage` key `mmdg_outbox`, optimistic cache update, replayed sequentially by `flushOutbox()` on load / `online` / page hide. 4xx responses drop the op; network/5xx keep it. Orders, stock, status changes are online-only.

## Frontend structure

- `src/router/index.ts` — routes; `meta.requiresOwner` guarded by `isLoggedIn()`, `meta.bare` hides app chrome. Owner login URL is deliberately obscure: `/yang-punya-login-disini`.
- `src/lib/api.ts` — fetch wrapper + shared types. `credentials: 'include'`.
- `src/lib/queries.ts` — TanStack query keys, hooks and mutations. Outbox lives here. `useBuyerSummaryQuery` feeds BuyerView; `useCustomerOrdersQuery` lazily loads one customer's pending history.
- `src/main.ts` — QueryClient defaults intentionally aggressive: `staleTime: Infinity`, all refetch flags off (D1 free-tier read limit). Do not re-enable background refetching; invalidate explicitly instead.
- `BuyerView` uses `/buyer/summary` and only fetches `/orders?customer=...&status=pending` when a history modal opens. Keep it that way; loading all orders for the buyer page is the original D1 read blowup.
- `src/App.vue` — header (logout, menu, pending-sync badge), offline banner, logout blocked while outbox non-empty.
- Views: `BuyerView` (home), `PackagePlannerView` (buyer package planner at `/paket`, planner-only), `OrderView` (owner order taking), `OrderStatusView` (settlement/export), `HistoryView`, `DashboardView` (menu CRUD), `StockView`, `CustomerNewView`, `OwnerGateView`, `ForbiddenView`.
- `PackagePlannerView` toggles up to 4 distinct menu items into a kardus and shows total price + Manis/Gurih/Mengenyangkan levels. Selection is independent of stock (`qty` is display-only), the picker lives in a draggable bottom sheet (3 columns, 2 rows collapsed, max 50vh), and stats are averaged per package. No order or stock writes.
- Components: `FoodIcon.vue`, `CustomerAvatar.vue`.
- Version comes from `__APP_VERSION__` (`frontend/package.json` version) shown in footer. Bump version when releasing.

## Style conventions

- Neo-brutalist theme: cream background, thick black borders, hard offset shadows, yellow accent. Reusable classes in `src/assets/main.css` (`.panel`, `.btn-primary`, `.modal-*`, `.input-*`). Prefer adding Tailwind utility classes in templates over new CSS unless the pattern repeats.
- Vue `<script setup lang="ts">` only; Indonesian labels.
- Worker: single-file Hono app in `worker/src/index.ts`, raw D1 prepared statements, no ORM.
- No test suite currently; worker has `type-check`, frontend uses `vue-tsc`.

## Gotchas

- `/foods` and `/customers` set `Cache-Control: private, max-age=300`; API calls that must bypass use `cache: 'reload'` (see `api.getFoods({ bypassHttpCache })`).
- Creating a customer with an existing name returns the existing row (no duplicate error).
- Deleting a food cascades: its `food_stock` row is deleted too.
- Frontend deploy = `wrangler pages deploy dist --project-name=risol-counter`; worker DB migrations must run before worker deploy.
- `order_items` needs `ix_order_items_order_id`. Without it the `GET /orders` correlated JSON subquery scans the whole item table per order (observed 7.6M rows read).
- `/orders`, `/stock`, `/stock/history`, and auth routes send `Cache-Control: no-store`. Do not add public caching there; only `/buyer/summary` is cacheable.
