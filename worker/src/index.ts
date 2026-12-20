import { Hono } from 'hono';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

interface Bindings {
  DB: D1Database;
}

interface FoodRow {
  id: string;
  name: string;
  price: number;
  icon: string;
}

interface CustomerRow {
  id: string;
  name: string;
}

interface OrderRow {
  id: string;
  list_name: string;
  total: number;
  created_at: string;
  status: string;
  payment_method: string | null;
  items_json: string | null;
}

interface OrderItemJson {
  foodId: string;
  name: string;
  price: number;
  qty: number;
}

interface FoodStockRow {
  id: string;
  name: string;
  price: number;
  icon: string;
  qty: number;
  stock_date: string;
}

interface StockHistoryRow {
  id: number;
  food_id: string;
  food_name: string;
  qty: number;
  stock_date: string;
  archived_at: string;
}

interface BuyerTotalsRow {
  name: string;
  all_time: number;
  pending: number;
  today: number;
  week: number;
}

interface LeaderboardSettingRow {
  name: string;
  hidden: number;
}

interface BadgeRow {
  id: string;
  label: string;
  icon: string;
  description: string;
}

const app = new Hono<{ Bindings: Bindings }>();

app.use(
  '*',
  cors({
    origin: (origin) => origin,
    credentials: true,
  }),
);

const SESSION_COOKIE = 'mmdg_session';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_SECONDS = 3600;
const SUMMARY_CACHE_SECONDS = 30;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- stock helpers ---

function todayJakarta(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function dateJakarta(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function jakartaWeekRange(): { start: string; end: string } {
  const jakartaNow = new Date(Date.now() + 7 * 3600 * 1000);
  const day = jakartaNow.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const start = new Date(jakartaNow);
  start.setUTCDate(start.getUTCDate() + diff);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function jakartaDayBounds(from: string, to: string): { startIso: string; endIso: string } {
  return {
    startIso: new Date(`${from}T00:00:00+07:00`).toISOString(),
    endIso: new Date(`${to}T23:59:59.999+07:00`).toISOString(),
  };
}

function summaryCacheKey(c: Context<{ Bindings: Bindings }>): Request {
  const url = new URL('/buyer/summary', c.req.url);
  url.searchParams.set('__origin', c.req.header('Origin') ?? 'no-origin');
  return new Request(url.toString(), { method: 'GET' });
}

function purgeBuyerSummary(c: Context<{ Bindings: Bindings }>) {
  c.executionCtx.waitUntil(caches.default.delete(summaryCacheKey(c)).catch(() => undefined));
}

let cachedRolloverDay: string | null = null;

async function rolloverStock(db: D1Database, force = false): Promise<string> {
  const today = todayJakarta();
  if (!force && cachedRolloverDay === today) return today;

  if (!force) {
    const marker = await db
      .prepare("SELECT value FROM app_meta WHERE key = 'stock_day'")
      .first<{ value: string }>();
    if (marker?.value === today) {
      cachedRolloverDay = today;
      return today;
    }
  }

  await db.batch([
    db.prepare(
      `INSERT INTO stock_history (food_id, food_name, qty, stock_date, archived_at)
       SELECT fs.food_id, f.name, fs.qty, fs.stock_date, ?
       FROM food_stock fs JOIN foods f ON f.id = fs.food_id
       WHERE fs.stock_date <> ? AND fs.qty > 0`,
    ).bind(new Date().toISOString(), today),
    db
      .prepare('UPDATE food_stock SET qty = 0, stock_date = ? WHERE stock_date <> ?')
      .bind(today, today),
    db
      .prepare(
        `INSERT INTO app_meta (key, value) VALUES ('stock_day', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .bind(today),
  ]);
  cachedRolloverDay = today;
  return today;
}

async function readStockRows(db: D1Database, today: string) {
  const { results } = await db
    .prepare(
      `SELECT f.id, f.name, f.price, f.icon,
         COALESCE(fs.qty, 0) AS qty,
         COALESCE(fs.stock_date, ?) AS stock_date
       FROM foods f LEFT JOIN food_stock fs ON fs.food_id = f.id
       ORDER BY f.rowid ASC`,
    )
    .bind(today)
    .all<FoodStockRow>();

  return results.map((r) => ({
    id: r.id,
    name: r.name,
    price: r.price,
    icon: r.icon,
    qty: r.qty,
    stockDate: r.stock_date,
  }));
}

// --- auth ---

app.post('/auth/verify', async (c) => {
  c.header('Cache-Control', 'no-store');
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const now = new Date();

  const attemptRow = await c.env.DB.prepare(
    'SELECT attempts, locked_until FROM login_attempts WHERE ip = ?',
  )
    .bind(ip)
    .first<{ attempts: number; locked_until: string | null }>();

  if (attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() > now.getTime()) {
    return c.json({ ok: false, lockedUntil: attemptRow.locked_until });
  }

  const body = await c.req.json<{ value?: string }>().catch(() => ({}) as { value?: string });
  const row = await c.env.DB.prepare('SELECT secret_hash FROM settings WHERE id = 1').first<{
    secret_hash: string;
  }>();
  const inputHash = await sha256Hex(body.value ?? '');
  const ok = !!row && row.secret_hash === inputHash;

  if (!ok) {
    const attempts = (attemptRow?.attempts ?? 0) + 1;
    const lockedOut = attempts >= MAX_LOGIN_ATTEMPTS;
    const lockedUntil = lockedOut
      ? new Date(now.getTime() + LOGIN_LOCKOUT_SECONDS * 1000).toISOString()
      : null;

    await c.env.DB.prepare(
      `INSERT INTO login_attempts (ip, attempts, locked_until) VALUES (?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`,
    )
      .bind(ip, lockedOut ? 0 : attempts, lockedUntil)
      .run();

    return c.json({
      ok: false,
      attemptsLeft: lockedOut ? 0 : MAX_LOGIN_ATTEMPTS - attempts,
      lockedUntil,
    });
  }

  if (attemptRow) {
    await c.env.DB.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
  }

  const token = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  await c.env.DB.prepare('INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)')
    .bind(token, now.toISOString(), expiresAt.toISOString())
    .run();

  setCookie(c, SESSION_COOKIE, token, {
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    httpOnly: false,
    secure: true,
    sameSite: 'None',
  });

  return c.json({ ok: true });
});

app.get('/auth/me', async (c) => {
  c.header('Cache-Control', 'no-store');
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ ok: false });

  const row = await c.env.DB.prepare('SELECT expires_at FROM sessions WHERE token = ?')
    .bind(token)
    .first<{ expires_at: string }>();
  const ok = !!row && new Date(row.expires_at).getTime() > Date.now();
  return c.json({ ok });
});

app.post('/auth/logout', async (c) => {
  c.header('Cache-Control', 'no-store');
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// --- customers ---

app.get('/customers', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name FROM customers ORDER BY rowid ASC',
  ).all<CustomerRow>();
  c.header('Cache-Control', 'private, max-age=300');
  return c.json(results);
});

app.post('/customers', async (c) => {
  const body = await c.req.json<{ name: string }>();
  const trimmed = body.name.trim();

  const existing = await c.env.DB.prepare(
    'SELECT id, name FROM customers WHERE lower(name) = lower(?)',
  )
    .bind(trimmed)
    .first<CustomerRow>();
  if (existing) return c.json(existing);

  const customer: CustomerRow = { id: crypto.randomUUID(), name: trimmed };
  await c.env.DB.prepare('INSERT INTO customers (id, name) VALUES (?, ?)')
    .bind(customer.id, customer.name)
    .run();
  purgeBuyerSummary(c);
  return c.json(customer);
});

// --- foods ---

app.get('/foods', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, price, icon FROM foods ORDER BY rowid ASC',
  ).all<FoodRow>();
  c.header('Cache-Control', 'private, max-age=300');
  return c.json(results);
});

app.post('/foods', async (c) => {
  const body = await c.req.json<{ name: string; price: number; icon?: string }>();
  const food: FoodRow = {
    id: crypto.randomUUID(),
    name: body.name,
    price: body.price,
    icon: body.icon ?? 'generic',
  };
  await c.env.DB.prepare('INSERT INTO foods (id, name, price, icon) VALUES (?, ?, ?, ?)')
    .bind(food.id, food.name, food.price, food.icon)
    .run();
  purgeBuyerSummary(c);
  return c.json(food);
});

app.patch('/foods/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ name?: string; price?: number; icon?: string }>();

  const existing = await c.env.DB.prepare('SELECT id, name, price, icon FROM foods WHERE id = ?')
    .bind(id)
    .first<FoodRow>();
  if (!existing) return c.json({ message: 'Food not found' }, 404);

  const updated: FoodRow = {
    id: existing.id,
    name: body.name ?? existing.name,
    price: body.price ?? existing.price,
    icon: body.icon ?? existing.icon,
  };
  await c.env.DB.prepare('UPDATE foods SET name = ?, price = ?, icon = ? WHERE id = ?')
    .bind(updated.name, updated.price, updated.icon, updated.id)
    .run();
  purgeBuyerSummary(c);
  return c.json(updated);
});

app.delete('/foods/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM food_stock WHERE food_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM foods WHERE id = ?').bind(id),
  ]);
  purgeBuyerSummary(c);
  return c.json({ ok: true });
});

// --- stock ---

app.get('/stock', async (c) => {
  const today = await rolloverStock(c.env.DB);
  c.header('Cache-Control', 'no-store');
  return c.json(await readStockRows(c.env.DB, today));
});

app.put('/stock/:foodId', async (c) => {
  const foodId = c.req.param('foodId');
  const today = await rolloverStock(c.env.DB);
  const body = await c.req.json<{ qty?: number }>();

  const food = await c.env.DB.prepare('SELECT id FROM foods WHERE id = ?').bind(foodId).first();
  if (!food) return c.json({ message: `Unknown food ${foodId}` }, 400);
  if (typeof body.qty !== 'number' || body.qty < 0) {
    return c.json({ message: 'qty must be a number >= 0' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO food_stock (food_id, qty, stock_date) VALUES (?, ?, ?)
     ON CONFLICT(food_id) DO UPDATE SET qty = excluded.qty, stock_date = excluded.stock_date`,
  )
    .bind(foodId, body.qty, today)
    .run();

  purgeBuyerSummary(c);
  return c.json({ foodId, qty: body.qty, stockDate: today });
});

app.get('/stock/history', async (c) => {
  await rolloverStock(c.env.DB);
  c.header('Cache-Control', 'no-store');
  const { results } = await c.env.DB.prepare(
    'SELECT id, food_id, food_name, qty, stock_date, archived_at FROM stock_history ORDER BY id DESC LIMIT 50',
  ).all<StockHistoryRow>();
  return c.json(
    results.map((r) => ({
      id: r.id,
      foodId: r.food_id,
      foodName: r.food_name,
      qty: r.qty,
      stockDate: r.stock_date,
      archivedAt: r.archived_at,
    })),
  );
});

// --- badges ---

async function readBadges(db: D1Database): Promise<BadgeRow[]> {
  const { results } = await db
    .prepare('SELECT id, label, icon, description FROM badges ORDER BY rowid ASC')
    .all<BadgeRow>();
  return results;
}

async function readBadgesByName(db: D1Database): Promise<Map<string, string[]>> {
  const { results } = await db
    .prepare('SELECT customer_name, badge_id FROM customer_badges')
    .all<{ customer_name: string; badge_id: string }>();
  const byName = new Map<string, string[]>();
  for (const row of results) {
    const list = byName.get(row.customer_name) ?? [];
    list.push(row.badge_id);
    byName.set(row.customer_name, list);
  }
  return byName;
}

app.get('/badges', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json(await readBadges(c.env.DB));
});

app.post('/badges', async (c) => {
  const body = await c.req.json<{ label?: string; icon?: string; description?: string }>();
  const label = body.label?.trim();
  const icon = body.icon?.trim();
  if (!label) return c.json({ message: 'label required' }, 400);
  if (!icon) return c.json({ message: 'icon required' }, 400);

  const badge: BadgeRow = {
    id: crypto.randomUUID(),
    label,
    icon,
    description: body.description?.trim() ?? '',
  };
  await c.env.DB.prepare(
    'INSERT INTO badges (id, label, icon, description, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(badge.id, badge.label, badge.icon, badge.description, new Date().toISOString())
    .run();
  purgeBuyerSummary(c);
  return c.json(badge);
});

app.delete('/badges/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM customer_badges WHERE badge_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM badges WHERE id = ?').bind(id),
  ]);
  purgeBuyerSummary(c);
  return c.json({ ok: true });
});

app.post('/customer-badges', async (c) => {
  const body = await c.req.json<{ name?: string; badgeIds?: string[] }>();
  const name = body.name?.trim();
  if (!name) return c.json({ message: 'name required' }, 400);

  const known = new Set((await readBadges(c.env.DB)).map((b) => b.id));
  const badgeIds = [...new Set(body.badgeIds ?? [])].filter(
    (id) => typeof id === 'string' && known.has(id),
  );

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM customer_badges WHERE customer_name = ?').bind(name),
    ...badgeIds.map((badgeId) =>
      c.env.DB.prepare('INSERT INTO customer_badges (customer_name, badge_id) VALUES (?, ?)').bind(
        name,
        badgeId,
      ),
    ),
  ]);
  purgeBuyerSummary(c);
  return c.json({ name, badgeIds });
});

// --- leaderboard settings ---

app.get('/leaderboard/settings', async (c) => {
  c.header('Cache-Control', 'no-store');
  const [namesResult, badgesByName] = await Promise.all([
    c.env.DB.prepare(
      `SELECT n.name AS name, COALESCE(ls.hidden, 0) AS hidden
       FROM (
         SELECT name FROM customers
         UNION
         SELECT list_name FROM orders
       ) n
       LEFT JOIN leaderboard_settings ls ON ls.name = n.name
       ORDER BY n.name COLLATE NOCASE ASC`,
    ).all<LeaderboardSettingRow>(),
    readBadgesByName(c.env.DB),
  ]);

  return c.json(
    namesResult.results.map((r) => ({
      name: r.name,
      hidden: r.hidden !== 0,
      badgeIds: badgesByName.get(r.name) ?? [],
    })),
  );
});

app.post('/leaderboard/settings', async (c) => {
  const body = await c.req.json<{ name?: string; hidden?: boolean }>();
  const name = body.name?.trim();
  if (!name) return c.json({ message: 'name required' }, 400);

  const hidden = body.hidden ? 1 : 0;
  await c.env.DB.prepare(
    `INSERT INTO leaderboard_settings (name, hidden) VALUES (?, ?)
     ON CONFLICT(name) DO UPDATE SET hidden = excluded.hidden`,
  )
    .bind(name, hidden)
    .run();
  purgeBuyerSummary(c);

  const badgesByName = await readBadgesByName(c.env.DB);
  return c.json({ name, hidden: hidden !== 0, badgeIds: badgesByName.get(name) ?? [] });
});


// --- buyer summary ---

app.get('/buyer/summary', async (c) => {
  const cache = caches.default;
  const key = summaryCacheKey(c);

  try {
    const cached = await cache.match(key);
    if (cached) {
      const res = new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: cached.headers,
      });
      res.headers.set('X-Cache', 'HIT');
      return res;
    }
  } catch {
    // Cache API unavailable; serve from origin.
  }

  const today = await rolloverStock(c.env.DB);
  const { start, end } = jakartaWeekRange();

  const { results } = await c.env.DB.prepare(
    `SELECT
       o.list_name AS name,
       SUM(o.total) AS all_time,
       SUM(CASE WHEN o.status = 'pending' THEN o.total ELSE 0 END) AS pending,
       SUM(CASE WHEN date(o.created_at, '+7 hours') = ? THEN o.total ELSE 0 END) AS today,
       SUM(CASE WHEN date(o.created_at, '+7 hours') BETWEEN ? AND ? THEN o.total ELSE 0 END) AS week
     FROM orders o
     LEFT JOIN leaderboard_settings ls ON ls.name = o.list_name
     WHERE COALESCE(ls.hidden, 0) = 0
     GROUP BY o.list_name`,
  )
    .bind(today, start, end)
    .all<BuyerTotalsRow>();

  const badgesByName = await readBadgesByName(c.env.DB);

  const toEntries = (pick: (row: BuyerTotalsRow) => number) =>
    results
      .map((row) => ({
        name: row.name,
        total: pick(row),
        badgeIds: badgesByName.get(row.name) ?? [],
      }))
      .filter((row) => row.total > 0)
      .sort((a, b) => b.total - a.total);

  const payload = {
    generatedAt: new Date().toISOString(),
    stockDate: today,
    stock: await readStockRows(c.env.DB, today),
    pending: toEntries((row) => row.pending),
    allTime: toEntries((row) => row.all_time),
    today: toEntries((row) => row.today),
    week: toEntries((row) => row.week),
  };

  const res = c.json(payload);
  res.headers.set(
    'Cache-Control',
    `public, max-age=0, s-maxage=${SUMMARY_CACHE_SECONDS}, must-revalidate`,
  );
  res.headers.set('Vary', 'Origin');
  res.headers.set('X-Cache', 'MISS');
  c.executionCtx.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
  return res;
});

// --- income stats ---

interface IncomeBucketRow {
  key: string;
  expectation: number;
  realization: number;
}

interface IncomeCustomerRow {
  name: string;
  expectation: number;
  realization: number;
}

const INCOME_GROUP_EXPR = {
  day: "date(created_at, '+7 hours')",
  month: "substr(date(created_at, '+7 hours'), 1, 7)",
} as const;

app.get('/stats/income', async (c) => {
  c.header('Cache-Control', 'no-store');

  const from = c.req.query('from') ?? '';
  const to = c.req.query('to') ?? '';
  const bucketParam = c.req.query('bucket') ?? 'day';
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;

  if (!datePattern.test(from) || !datePattern.test(to)) {
    return c.json({ message: 'from and to must be YYYY-MM-DD' }, 400);
  }
  if (bucketParam !== 'day' && bucketParam !== 'month') {
    return c.json({ message: 'bucket must be day or month' }, 400);
  }
  if (from > to) return c.json({ message: 'from must be before or equal to to' }, 400);

  const { startIso, endIso } = jakartaDayBounds(from, to);
  if (Number.isNaN(new Date(startIso).getTime()) || Number.isNaN(new Date(endIso).getTime())) {
    return c.json({ message: 'from and to must be valid dates' }, 400);
  }
  const spanDays =
    (new Date(`${to}T00:00:00+07:00`).getTime() -
      new Date(`${from}T00:00:00+07:00`).getTime()) /
    86_400_000;
  if (spanDays > 366) return c.json({ message: 'range must be 366 days or less' }, 400);

  const { results: buckets } = await c.env.DB.prepare(
    `SELECT ${INCOME_GROUP_EXPR[bucketParam]} AS key,
       SUM(total) AS expectation,
       SUM(CASE WHEN status = 'settled' THEN total ELSE 0 END) AS realization
     FROM orders
     WHERE created_at >= ? AND created_at <= ?
     GROUP BY key
     ORDER BY key ASC`,
  )
    .bind(startIso, endIso)
    .all<IncomeBucketRow>();

  const { results: customers } = await c.env.DB.prepare(
    `SELECT list_name AS name,
       SUM(total) AS expectation,
       SUM(CASE WHEN status = 'settled' THEN total ELSE 0 END) AS realization
     FROM orders
     WHERE created_at >= ? AND created_at <= ?
     GROUP BY list_name
     ORDER BY realization DESC, expectation DESC`,
  )
    .bind(startIso, endIso)
    .all<IncomeCustomerRow>();

  const totals = buckets.reduce(
    (acc, row) => ({
      expectation: acc.expectation + row.expectation,
      realization: acc.realization + row.realization,
    }),
    { expectation: 0, realization: 0 },
  );

  return c.json({
    bucket: bucketParam,
    from,
    to,
    totals,
    buckets,
    customers,
  });
});

// --- orders ---

const ORDERS_SELECT = `
  SELECT o.id, o.list_name, o.total, o.created_at, o.status, o.payment_method,
    (SELECT json_group_array(json_object(
        'foodId', oi.food_id, 'name', oi.name, 'price', oi.price, 'qty', oi.qty))
     FROM order_items oi WHERE oi.order_id = o.id) AS items_json
  FROM orders o
`;

function rowToOrder(row: OrderRow) {
  return {
    id: row.id,
    listName: row.list_name,
    items: (row.items_json ? JSON.parse(row.items_json) : []) as OrderItemJson[],
    total: row.total,
    createdAt: row.created_at,
    status: row.status,
    paymentMethod: row.payment_method,
  };
}

app.get('/orders', async (c) => {
  c.header('Cache-Control', 'no-store');

  const clauses: string[] = [];
  const binds: (string | number)[] = [];

  const status = c.req.query('status');
  if (status) {
    if (status !== 'pending' && status !== 'settled') {
      return c.json({ message: 'status must be pending or settled' }, 400);
    }
    clauses.push('o.status = ?');
    binds.push(status);
  }

  const customer = c.req.query('customer');
  if (customer) {
    clauses.push('o.list_name = ?');
    binds.push(customer);
  }

  const since = c.req.query('since');
  if (since) {
    clauses.push('o.created_at >= ?');
    binds.push(since);
  }

  const until = c.req.query('until');
  if (until) {
    clauses.push('o.created_at <= ?');
    binds.push(until);
  }

  const limitRaw = c.req.query('limit');
  let limit = 0;
  if (limitRaw) {
    limit = Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 0 || limit > 500) {
      return c.json({ message: 'limit must be an integer between 0 and 500' }, 400);
    }
  }

  const offsetRaw = c.req.query('offset');
  let offset = 0;
  if (offsetRaw) {
    offset = Number(offsetRaw);
    if (!Number.isInteger(offset) || offset < 0) {
      return c.json({ message: 'offset must be a non-negative integer' }, 400);
    }
  }

  let sql = ORDERS_SELECT;
  if (clauses.length) sql += ` WHERE ${clauses.join(' AND ')}`;
  sql += ' ORDER BY o.rowid DESC';
  if (limit > 0) {
    sql += ' LIMIT ?';
    binds.push(limit);
    if (offset > 0) {
      sql += ' OFFSET ?';
      binds.push(offset);
    }
  }

  const stmt = binds.length
    ? c.env.DB.prepare(sql).bind(...binds)
    : c.env.DB.prepare(sql);
  const { results } = await stmt.all<OrderRow>();
  return c.json(results.map(rowToOrder));
});

app.post('/orders', async (c) => {
  const body = await c.req.json<{
    listName: string;
    items: { foodId: string; qty: number }[];
  }>();

  const listName = body.listName?.trim();
  if (!listName) return c.json({ message: 'listName required' }, 400);

  const requested = (body.items ?? []).filter((i) => i.qty > 0);
  if (!requested.length) return c.json({ message: 'items required' }, 400);

  const qtyByFoodId = new Map<string, number>();
  for (const reqItem of requested) {
    qtyByFoodId.set(reqItem.foodId, (qtyByFoodId.get(reqItem.foodId) ?? 0) + reqItem.qty);
  }

  const today = await rolloverStock(c.env.DB);

  const items: OrderItemJson[] = [];
  for (const [foodId, qty] of qtyByFoodId) {
    const food = await c.env.DB.prepare('SELECT id, name, price, icon FROM foods WHERE id = ?')
      .bind(foodId)
      .first<FoodRow>();
    if (!food) return c.json({ message: `Unknown food ${foodId}` }, 400);

    const stock = await c.env.DB.prepare(
      'SELECT qty FROM food_stock WHERE food_id = ? AND stock_date = ?',
    )
      .bind(foodId, today)
      .first<{ qty: number }>();
    const available = stock?.qty ?? 0;
    if (qty > available) return c.json({ message: `Stok ${food.name} tidak cukup` }, 400);

    items.push({ foodId: food.id, name: food.name, price: food.price, qty });
  }

  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const order = {
    id: crypto.randomUUID(),
    listName,
    items,
    total,
    createdAt: new Date().toISOString(),
  };

  const statements = [
    c.env.DB.prepare(
      'INSERT INTO orders (id, list_name, total, created_at) VALUES (?, ?, ?, ?)',
    ).bind(order.id, order.listName, order.total, order.createdAt),
    ...items.map((i) =>
      c.env.DB.prepare(
        'INSERT INTO order_items (order_id, food_id, name, price, qty) VALUES (?, ?, ?, ?, ?)',
      ).bind(order.id, i.foodId, i.name, i.price, i.qty),
    ),
    ...items.map((i) =>
      c.env.DB.prepare(
        'UPDATE food_stock SET qty = qty - ? WHERE food_id = ? AND stock_date = ?',
      ).bind(i.qty, i.foodId, today),
    ),
  ];
  await c.env.DB.batch(statements);
  purgeBuyerSummary(c);

  return c.json(order);
});

app.patch('/orders/:id', async (c) => {
  const id = c.req.param('id');
  const order = await c.env.DB.prepare(
    'SELECT id, list_name, created_at FROM orders WHERE id = ?',
  )
    .bind(id)
    .first<{ id: string; list_name: string; created_at: string }>();
  if (!order) return c.json({ message: 'Order not found' }, 404);

  const today = await rolloverStock(c.env.DB);
  if (dateJakarta(order.created_at) !== today) {
    return c.json({ message: 'Hanya pesanan hari ini yang bisa diedit' }, 400);
  }

  const body = await c.req.json<{
    listName?: string;
    items?: { foodId: string; qty: number }[];
  }>();
  const listName = body.listName?.trim() || order.list_name;
  const requested = (body.items ?? []).filter((i) => i.qty > 0);
  if (!requested.length) return c.json({ message: 'items required' }, 400);

  const qtyByFoodId = new Map<string, number>();
  for (const reqItem of requested) {
    qtyByFoodId.set(reqItem.foodId, (qtyByFoodId.get(reqItem.foodId) ?? 0) + reqItem.qty);
  }

  const { results: existingRows } = await c.env.DB.prepare(
    'SELECT food_id, qty FROM order_items WHERE order_id = ?',
  )
    .bind(id)
    .all<{ food_id: string; qty: number }>();
  const oldQtyByFoodId = new Map(existingRows.map((r) => [r.food_id, r.qty]));

  const allFoodIds = new Set([...qtyByFoodId.keys(), ...oldQtyByFoodId.keys()]);
  const newItems: OrderItemJson[] = [];
  const stockDeltas: { foodId: string; delta: number }[] = [];

  for (const foodId of allFoodIds) {
    const oldQty = oldQtyByFoodId.get(foodId) ?? 0;
    const newQty = qtyByFoodId.get(foodId) ?? 0;
    const delta = newQty - oldQty;

    const food = await c.env.DB.prepare('SELECT id, name, price FROM foods WHERE id = ?')
      .bind(foodId)
      .first<FoodRow>();
    if (!food) return c.json({ message: `Unknown food ${foodId}` }, 400);

    if (delta > 0) {
      const stock = await c.env.DB.prepare(
        'SELECT qty FROM food_stock WHERE food_id = ? AND stock_date = ?',
      )
        .bind(foodId, today)
        .first<{ qty: number }>();
      const available = stock?.qty ?? 0;
      if (delta > available) {
        return c.json({ message: `Stok ${food.name} tidak cukup` }, 400);
      }
    }

    if (newQty > 0) {
      newItems.push({ foodId: food.id, name: food.name, price: food.price, qty: newQty });
    }
    if (delta !== 0) {
      stockDeltas.push({ foodId, delta });
    }
  }

  const total = newItems.reduce((sum, i) => sum + i.price * i.qty, 0);

  const statements = [
    c.env.DB.prepare('UPDATE orders SET list_name = ?, total = ? WHERE id = ?').bind(
      listName,
      total,
      id,
    ),
    c.env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(id),
    ...newItems.map((i) =>
      c.env.DB.prepare(
        'INSERT INTO order_items (order_id, food_id, name, price, qty) VALUES (?, ?, ?, ?, ?)',
      ).bind(id, i.foodId, i.name, i.price, i.qty),
    ),
    ...stockDeltas.map((d) =>
      c.env.DB.prepare(
        'UPDATE food_stock SET qty = qty - ? WHERE food_id = ? AND stock_date = ?',
      ).bind(d.delta, d.foodId, today),
    ),
  ];
  await c.env.DB.batch(statements);
  purgeBuyerSummary(c);

  const { results } = await c.env.DB.prepare(`${ORDERS_SELECT} WHERE o.id = ?`)
    .bind(id)
    .all<OrderRow>();
  return c.json(rowToOrder(results[0]!));
});

app.patch('/orders/:id/status', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ status?: string; paymentMethod?: string | null }>();

  if (body.status !== 'pending' && body.status !== 'settled') {
    return c.json({ message: 'status must be pending or settled' }, 400);
  }
  if (body.status === 'settled' && !body.paymentMethod?.trim()) {
    return c.json({ message: 'paymentMethod required when status is settled' }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id FROM orders WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ message: 'Order not found' }, 404);

  const paymentMethod = body.status === 'settled' ? (body.paymentMethod ?? null) : null;
  await c.env.DB.prepare('UPDATE orders SET status = ?, payment_method = ? WHERE id = ?')
    .bind(body.status, paymentMethod, id)
    .run();
  purgeBuyerSummary(c);

  return c.json({ id, status: body.status, paymentMethod });
});

app.delete('/orders/:id', async (c) => {
  const id = c.req.param('id');
  const today = await rolloverStock(c.env.DB);

  const order = await c.env.DB.prepare('SELECT id, created_at FROM orders WHERE id = ?')
    .bind(id)
    .first<{ id: string; created_at: string }>();

  const statements = [
    c.env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(id),
  ];

  if (order && dateJakarta(order.created_at) === today) {
    const { results } = await c.env.DB.prepare(
      'SELECT food_id, qty FROM order_items WHERE order_id = ?',
    )
      .bind(id)
      .all<{ food_id: string; qty: number }>();
    for (const item of results) {
      statements.push(
        c.env.DB.prepare(
          'UPDATE food_stock SET qty = qty + ? WHERE food_id = ? AND stock_date = ?',
        ).bind(item.qty, item.food_id, today),
      );
    }
  }

  await c.env.DB.batch(statements);
  purgeBuyerSummary(c);
  return c.json({ ok: true });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Bindings, _ctx: ExecutionContext) {
    await rolloverStock(env.DB, true);
  },
};
