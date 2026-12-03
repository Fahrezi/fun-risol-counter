export interface Food {
  id: string
  name: string
  price: number
  icon: string
}

export interface OrderItem {
  foodId: string
  name: string
  price: number
  qty: number
}

export type OrderStatus = 'pending' | 'settled'

export interface Order {
  id: string
  listName: string
  items: OrderItem[]
  total: number
  createdAt: string
  status: OrderStatus
  paymentMethod: string | null
}

export interface OrderFilters {
  status?: OrderStatus
  customer?: string
  since?: string
  until?: string
  limit?: number
  offset?: number
}

export interface Customer {
  id: string
  name: string
}

export interface FoodStock {
  id: string
  name: string
  price: number
  icon: string
  qty: number
  stockDate: string
}

export interface StockHistoryEntry {
  id: number
  foodId: string
  foodName: string
  qty: number
  stockDate: string
  archivedAt: string
}

export interface BuyerSummaryEntry {
  name: string
  total: number
}

export interface BuyerSummary {
  generatedAt: string
  stockDate: string
  stock: FoodStock[]
  pending: BuyerSummaryEntry[]
  allTime: BuyerSummaryEntry[]
  today: BuyerSummaryEntry[]
  week: BuyerSummaryEntry[]
}

const BASE = import.meta.env.VITE_API_BASE ?? '/api'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...options,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<T>
}

function queryString(filters?: OrderFilters): string {
  if (!filters) return ''
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.customer) params.set('customer', filters.customer)
  if (filters.since) params.set('since', filters.since)
  if (filters.until) params.set('until', filters.until)
  if (filters.limit) params.set('limit', String(filters.limit))
  if (filters.offset) params.set('offset', String(filters.offset))
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export const api = {
  getFoods: (opts?: { bypassHttpCache?: boolean }) =>
    request<Food[]>('/foods', { cache: opts?.bypassHttpCache ? 'reload' : undefined }),
  createFood: (data: { name: string; price: number; icon?: string }) =>
    request<Food>('/foods', { method: 'POST', body: JSON.stringify(data) }),
  updateFood: (id: string, data: Partial<Pick<Food, 'name' | 'price' | 'icon'>>) =>
    request<Food>(`/foods/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteFood: (id: string) => request<{ ok: boolean }>(`/foods/${id}`, { method: 'DELETE' }),

  getOrders: (filters?: OrderFilters) => request<Order[]>(`/orders${queryString(filters)}`),
  createOrder: (data: { listName: string; items: { foodId: string; qty: number }[] }) =>
    request<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrder: (id: string, data: { listName?: string; items: { foodId: string; qty: number }[] }) =>
    request<Order>(`/orders/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteOrder: (id: string) => request<{ ok: boolean }>(`/orders/${id}`, { method: 'DELETE' }),
  updateOrderStatus: (id: string, data: { status: OrderStatus; paymentMethod?: string | null }) =>
    request<{ id: string; status: OrderStatus; paymentMethod: string | null }>(
      `/orders/${id}/status`,
      { method: 'PATCH', body: JSON.stringify(data) },
    ),

  getCustomers: (opts?: { bypassHttpCache?: boolean }) =>
    request<Customer[]>('/customers', {
      cache: opts?.bypassHttpCache ? 'reload' : undefined,
    }),
  createCustomer: (data: { name: string }) =>
    request<Customer>('/customers', { method: 'POST', body: JSON.stringify(data) }),

  getBuyerSummary: () => request<BuyerSummary>('/buyer/summary'),

  verifySecret: (value: string) =>
    request<{ ok: boolean; attemptsLeft?: number; lockedUntil?: string }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ value }),
    }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  checkSession: () => request<{ ok: boolean }>('/auth/me'),

  getStock: () => request<FoodStock[]>('/stock'),
  setStock: (foodId: string, qty: number) =>
    request<{ foodId: string; qty: number; stockDate: string }>(`/stock/${foodId}`, {
      method: 'PUT',
      body: JSON.stringify({ qty }),
    }),
  getStockHistory: () => request<StockHistoryEntry[]>('/stock/history'),
}
