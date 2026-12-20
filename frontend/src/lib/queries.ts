import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import {
  api,
  type Customer,
  type Food,
  type FoodStock,
  type IncomeStatsParams,
  type LeaderboardSetting,
  type Badge,
  type Order,
  type OrderFilters,
  type OrderStatus,
} from './api'

export interface OutboxOp {
  id: string
  path: string
  method: string
  body?: string
  queuedAt: number
}

const KEY = 'mmdg_outbox'

function readAll(): OutboxOp[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as OutboxOp[]) : []
  } catch {
    return []
  }
}

function writeAll(ops: OutboxOp[]) {
  localStorage.setItem(KEY, JSON.stringify(ops))
  notify()
}

type Listener = () => void
const listeners = new Set<Listener>()

function notify() {
  for (const l of listeners) l()
}

export function subscribeOutbox(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function outboxCount(): number {
  return readAll().length
}

export function enqueueOutboxOp(op: Omit<OutboxOp, 'id' | 'queuedAt'>) {
  const ops = readAll()
  ops.push({ ...op, id: crypto.randomUUID(), queuedAt: Date.now() })
  writeAll(ops)
}

let flushing = false

export async function flushOutbox(): Promise<number> {
  if (flushing) return 0
  flushing = true
  try {
    let flushed = 0
    // Replay sequentially; order matters (create before update).
    while (true) {
      const ops = readAll()
      if (ops.length === 0) break
      const op = ops[0]!
      try {
        const res = await fetch(`${import.meta.env.VITE_API_BASE ?? '/api'}${op.path}`, {
          method: op.method,
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: op.body,
          cache: 'reload',
        })
        if (!res.ok && res.status >= 500) throw new Error(`HTTP ${res.status}`)
        // 4xx: permanent failure, drop op so queue does not clog.
        writeAll(readAll().slice(1))
        flushed++
      } catch {
        break // network/server error: keep op, retry later
      }
    }
    return flushed
  } finally {
    flushing = false
  }
}

export function startOutbox() {
  void flushOutbox()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushOutbox()
  })
  window.addEventListener('online', () => void flushOutbox())
}


export const queryKeys = {
  foods: ['foods'] as const,
  orders: ['orders'] as const,
  customers: ['customers'] as const,
  stock: ['stock'] as const,
  stockHistory: ['stock-history'] as const,
  buyerSummary: ['buyer-summary'] as const,
  incomeStats: ['income-stats'] as const,
  leaderboardSettings: ['leaderboard-settings'] as const,
  badges: ['badges'] as const,
}

export function useFoodsQuery() {
  return useQuery({ queryKey: queryKeys.foods, queryFn: () => api.getFoods() })
}

export function useOrdersQuery(filters?: OrderFilters) {
  return useQuery({
    queryKey: (filters ? ['orders', filters] : queryKeys.orders) as QueryKey,
    queryFn: () => api.getOrders(filters),
  })
}

export function useCustomerOrdersQuery(name: MaybeRefOrGetter<string | null>) {
  return useQuery({
    queryKey: computed(
      () => ['orders', { customer: toValue(name), status: 'pending' }] as const,
    ),
    queryFn: () => api.getOrders({ customer: toValue(name) ?? undefined, status: 'pending' }),
    enabled: computed(() => !!toValue(name)),
  })
}

export function useBuyerSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.buyerSummary,
    queryFn: () => api.getBuyerSummary(),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
}

export function useIncomeStatsQuery(params: MaybeRefOrGetter<IncomeStatsParams>) {
  return useQuery({
    queryKey: computed(() => ['income-stats', toValue(params)] as const),
    queryFn: () => api.getIncomeStats(toValue(params)),
    staleTime: 30_000,
    refetchOnMount: 'always',
  })
}

export function useCustomerOrdersRangeQuery(
  name: MaybeRefOrGetter<string | null>,
  from: MaybeRefOrGetter<string>,
  to: MaybeRefOrGetter<string>,
) {
  const bounds = computed(() => {
    const start = toValue(from)
    const end = toValue(to)
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)
    return {
      customer: toValue(name),
      since: valid ? new Date(`${start}T00:00:00+07:00`).toISOString() : '',
      until: valid ? new Date(`${end}T23:59:59.999+07:00`).toISOString() : '',
    }
  })

  return useQuery({
    queryKey: computed(() => ['orders', { range: bounds.value }] as const),
    queryFn: () =>
      api.getOrders({
        customer: bounds.value.customer ?? undefined,
        since: bounds.value.since,
        until: bounds.value.until,
      }),
    enabled: computed(() => !!toValue(name) && !!toValue(from) && !!toValue(to)),
  })
}

export function useCustomersQuery() {
  return useQuery({ queryKey: queryKeys.customers, queryFn: () => api.getCustomers() })
}

export function useLeaderboardSettingsQuery() {
  return useQuery({
    queryKey: queryKeys.leaderboardSettings,
    queryFn: () => api.getLeaderboardSettings(),
    staleTime: 0,
    refetchOnMount: 'always',
  })
}

export function useUpdateLeaderboardSettingMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { name: string; hidden: boolean }) => api.updateLeaderboardSetting(vars),
    onSuccess: (res) => {
      const rows = qc.getQueryData<LeaderboardSetting[]>(queryKeys.leaderboardSettings)
      if (rows) {
        qc.setQueryData(
          queryKeys.leaderboardSettings,
          rows.map((row) => (row.name === res.name ? { ...row, ...res } : row)),
        )
      }
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
    },
  })
}

export function useBadgesQuery() {
  return useQuery({
    queryKey: queryKeys.badges,
    queryFn: () => api.getBadges(),
    staleTime: 0,
    refetchOnMount: 'always',
  })
}

export function useCreateBadgeMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { label: string; icon: string; description: string }) =>
      api.createBadge(vars),
    onSuccess: (badge) => {
      const badges = qc.getQueryData<Badge[]>(queryKeys.badges)
      if (badges) qc.setQueryData(queryKeys.badges, [...badges, badge])
    },
  })
}

export function useDeleteBadgeMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { id: string }) => api.deleteBadge(vars.id),
    onSuccess: (_res, vars) => {
      const badges = qc.getQueryData<Badge[]>(queryKeys.badges)
      if (badges) qc.setQueryData(queryKeys.badges, badges.filter((b) => b.id !== vars.id))

      const rows = qc.getQueryData<LeaderboardSetting[]>(queryKeys.leaderboardSettings)
      if (rows) {
        qc.setQueryData(
          queryKeys.leaderboardSettings,
          rows.map((row) => ({
            ...row,
            badgeIds: row.badgeIds.filter((id) => id !== vars.id),
          })),
        )
      }
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
    },
  })
}

export function useSetCustomerBadgesMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { name: string; badgeIds: string[] }) => api.setCustomerBadges(vars),
    onSuccess: (res) => {
      const rows = qc.getQueryData<LeaderboardSetting[]>(queryKeys.leaderboardSettings)
      if (rows) {
        qc.setQueryData(
          queryKeys.leaderboardSettings,
          rows.map((row) => (row.name === res.name ? { ...row, badgeIds: res.badgeIds } : row)),
        )
      }
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
    },
  })
}

export function useStockQuery() {
  return useQuery({ queryKey: queryKeys.stock, queryFn: api.getStock })
}

export function useStockHistoryQuery(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({ queryKey: queryKeys.stockHistory, queryFn: api.getStockHistory, enabled })
}

export function useCreateFoodMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { name: string; price: number; icon?: string }) => {
      // Optimistic: queue op, update cache, no direct API call.
      enqueueOutboxOp({
        path: '/foods',
        method: 'POST',
        body: JSON.stringify({ name: vars.name, price: vars.price, icon: vars.icon }),
      })
      const id = crypto.randomUUID()
      const food: Food = { id, name: vars.name, price: vars.price, icon: vars.icon ?? 'generic' }
      return Promise.resolve(food)
    },
    onSuccess: (food) => {
      const foods = qc.getQueryData<Food[]>(queryKeys.foods)
      if (foods) qc.setQueryData(queryKeys.foods, [...foods, food])
    },
  })
}

export function useUpdateFoodMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { id: string; data: Partial<Pick<Food, 'name' | 'price' | 'icon'>> }) => {
      enqueueOutboxOp({
        path: `/foods/${vars.id}`,
        method: 'PATCH',
        body: JSON.stringify(vars.data),
      })
      return Promise.resolve(true)
    },
    onSuccess: (_r, vars) => {
      const foods = qc.getQueryData<Food[]>(queryKeys.foods)
      if (foods) {
        qc.setQueryData(
          queryKeys.foods,
          foods.map((f) => (f.id === vars.id ? { ...f, ...vars.data } : f)),
        )
      }
    },
  })
}

export function useDeleteFoodMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { id: string }) => {
      enqueueOutboxOp({ path: `/foods/${vars.id}`, method: 'DELETE' })
      return Promise.resolve(true)
    },
    onSuccess: (_r, vars) => {
      const foods = qc.getQueryData<Food[]>(queryKeys.foods)
      if (foods) {
        qc.setQueryData(queryKeys.foods, foods.filter((f) => f.id !== vars.id))
      }
    },
  })
}

export function useCreateOrderMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.createOrder,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.orders })
      qc.invalidateQueries({ queryKey: queryKeys.stock })
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
      qc.invalidateQueries({ queryKey: queryKeys.incomeStats })
    },
  })
}

export function useUpdateOrderMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { id: string; listName?: string; items: { foodId: string; qty: number }[] }) =>
      api.updateOrder(vars.id, { listName: vars.listName, items: vars.items }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.orders })
      qc.invalidateQueries({ queryKey: queryKeys.stock })
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
      qc.invalidateQueries({ queryKey: queryKeys.incomeStats })
    },
  })
}

export function useDeleteOrderMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.deleteOrder,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.orders })
      qc.invalidateQueries({ queryKey: queryKeys.stock })
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
      qc.invalidateQueries({ queryKey: queryKeys.incomeStats })
    },
  })
}

export function useUpdateOrderStatusMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { id: string; status: OrderStatus; paymentMethod?: string | null }) =>
      api.updateOrderStatus(vars.id, { status: vars.status, paymentMethod: vars.paymentMethod }),
    onSuccess: (res) => {
      const orders = qc.getQueryData<Order[]>(queryKeys.orders)
      if (orders) {
        qc.setQueryData(
          queryKeys.orders,
          orders.map((o) =>
            o.id === res.id ? { ...o, status: res.status, paymentMethod: res.paymentMethod } : o,
          ),
        )
      }
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
      qc.invalidateQueries({ queryKey: queryKeys.incomeStats })
    },
  })
}

export function useCreateCustomerMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { name: string }) => {
      enqueueOutboxOp({
        path: '/customers',
        method: 'POST',
        body: JSON.stringify({ name: vars.name }),
      })
      const id = crypto.randomUUID()
      return Promise.resolve<Customer>({ id, name: vars.name } as Customer)
    },
    onSuccess: (customer) => {
      const customers = qc.getQueryData<Customer[]>(queryKeys.customers)
      if (customers) {
        qc.setQueryData(queryKeys.customers, [...customers, customer])
      }
    },
  })
}

export function useSetStockMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: { foodId: string; qty: number }) => api.setStock(vars.foodId, vars.qty),
    onSuccess: (res) => {
      const stock = qc.getQueryData<FoodStock[]>(queryKeys.stock)
      if (stock) {
        qc.setQueryData(
          queryKeys.stock,
          stock.map((s) => (s.id === res.foodId ? { ...s, qty: res.qty } : s)),
        )
      }
      qc.invalidateQueries({ queryKey: queryKeys.buyerSummary })
    },
  })
}
