<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Order } from '../lib/api'
import { useOrdersQuery, useUpdateOrderStatusMutation } from '../lib/queries'

const PAYMENT_OPTIONS = [
  { value: 'tunai', label: 'Tunai' },
  { value: 'transfer', label: 'Transfer Bank' },
  { value: 'qris', label: 'QRIS' },
  { value: 'e-wallet', label: 'E-Wallet' },
  { value: 'lainnya', label: 'Lainnya' },
]

const { data: ordersData } = useOrdersQuery()
const updateStatus = useUpdateOrderStatusMutation()

const orders = computed(() => ordersData.value ?? [])
const drafts = ref<Record<string, string>>({})
const errorMsg = ref<Record<string, string>>({})

const bulkCustomer = ref('')
const bulkPaymentMethod = ref('')
const bulkError = ref('')
const bulkLoading = ref(false)

const exportCopied = ref(false)

const bulkOpen = ref(false)
const filterOpen = ref(false)

const filterName = ref('')
const filterStart = ref('')
const filterEnd = ref('')

const draftName = ref('')
const draftStart = ref('')
const draftEnd = ref('')

const customerNames = computed(() => {
  const set = new Set(orders.value.map((o) => o.listName))
  return Array.from(set).sort((a, b) => a.localeCompare(b))
})

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

function paymentLabel(value: string | null) {
  return PAYMENT_OPTIONS.find((o) => o.value === value)?.label ?? value
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

function dateKey(iso: string) {
  return new Date(iso).toDateString()
}

function formatDateLabel(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function localDateValue(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const filteredOrders = computed(() =>
  orders.value.filter((o) => {
    if (filterName.value && o.listName !== filterName.value) return false
    const day = localDateValue(o.createdAt)
    if (filterStart.value && day < filterStart.value) return false
    if (filterEnd.value && day > filterEnd.value) return false
    return true
  }),
)

const hasFilter = computed(() => !!(filterName.value || filterStart.value || filterEnd.value))

function formatFilterDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y!, m! - 1, d).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

const filterBadges = computed(() => {
  const badges: { key: string; label: string; clear: () => void }[] = []
  if (filterName.value) {
    badges.push({ key: 'name', label: filterName.value, clear: () => (filterName.value = '') })
  }
  if (filterStart.value) {
    badges.push({
      key: 'start',
      label: `Mulai: ${formatFilterDate(filterStart.value)}`,
      clear: () => (filterStart.value = ''),
    })
  }
  if (filterEnd.value) {
    badges.push({
      key: 'end',
      label: `Akhir: ${formatFilterDate(filterEnd.value)}`,
      clear: () => (filterEnd.value = ''),
    })
  }
  return badges
})

function openFilter() {
  draftName.value = filterName.value
  draftStart.value = filterStart.value
  draftEnd.value = filterEnd.value
  filterOpen.value = true
}

function applyFilter() {
  filterName.value = draftName.value
  filterStart.value = draftStart.value
  filterEnd.value = draftEnd.value
  filterOpen.value = false
}

function resetFilter() {
  draftName.value = ''
  draftStart.value = ''
  draftEnd.value = ''
  filterName.value = ''
  filterStart.value = ''
  filterEnd.value = ''
}

const groups = computed(() => {
  const map = new Map<string, Order[]>()
  for (const o of filteredOrders.value) {
    const key = dateKey(o.createdAt)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(o)
  }
  return Array.from(map.values())
    .filter((list) => list.length > 0)
    .map((list) => ({
      label: formatDateLabel(list[0]!.createdAt),
      orders: list,
    }))
})

async function markSettled(o: Order) {
  const paymentMethod = drafts.value[o.id]
  if (!paymentMethod) {
    errorMsg.value[o.id] = 'Pilih metode bayar dulu.'
    return
  }
  errorMsg.value[o.id] = ''
  await updateStatus.mutateAsync({ id: o.id, status: 'settled', paymentMethod })
}

function toShortAmount(total: number) {
  const val = total / 1000
  return `${Number.isInteger(val) ? val : val.toFixed(1)}k`
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function formatShortDate(d: Date) {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`
}

function currentWeekMonFriRange() {
  const now = new Date()
  const day = now.getDay()
  const mondayOffset = day === 0 ? -6 : 1 - day
  const monday = new Date(now)
  monday.setDate(now.getDate() + mondayOffset)
  const friday = new Date(monday)
  friday.setDate(monday.getDate() + 4)
  return `${formatShortDate(monday)} - ${formatShortDate(friday)}`
}

function buildPendingExportText() {
  const pendingOrders = orders.value.filter((o) => o.status === 'pending')
  const byCustomer = new Map<string, number>()
  for (const o of pendingOrders) {
    byCustomer.set(o.listName, (byCustomer.get(o.listName) ?? 0) + o.total)
  }
  const lines = [`Risol Piscok`, '', currentWeekMonFriRange(), '']
  for (const [name, total] of byCustomer) {
    lines.push(`${name} ${toShortAmount(total)}`)
  }
  lines.push('', window.location.origin)
  return lines.join('\n')
}

async function exportPending() {
  const text = buildPendingExportText()
  await navigator.clipboard.writeText(text)
  exportCopied.value = true
  setTimeout(() => {
    exportCopied.value = false
  }, 1500)
}

async function markPending(o: Order) {
  await updateStatus.mutateAsync({ id: o.id, status: 'pending' })
}

async function markAllSettledForCustomer() {
  if (!bulkCustomer.value) {
    bulkError.value = 'Pilih pelanggan dulu.'
    return
  }
  if (!bulkPaymentMethod.value) {
    bulkError.value = 'Pilih metode bayar dulu.'
    return
  }
  bulkError.value = ''
  bulkLoading.value = true
  try {
    const pendingOrders = orders.value.filter(
      (o) => o.listName === bulkCustomer.value && o.status === 'pending',
    )
    for (const o of pendingOrders) {
      await updateStatus.mutateAsync({
        id: o.id,
        status: 'settled',
        paymentMethod: bulkPaymentMethod.value,
      })
    }
    bulkOpen.value = false
  } finally {
    bulkLoading.value = false
  }
}

const bulkCustomerPending = computed(() =>
  orders.value.filter((o) => o.listName === bulkCustomer.value && o.status === 'pending'),
)
const bulkCustomerDebt = computed(() =>
  bulkCustomerPending.value.reduce((sum, o) => sum + o.total, 0),
)
const bulkCustomerPendingCount = computed(() => bulkCustomerPending.value.length)
const bulkCustomerGroups = computed(() => {
  const map = new Map<string, Order[]>()
  for (const o of bulkCustomerPending.value) {
    const key = dateKey(o.createdAt)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(o)
  }
  return Array.from(map.values()).map((list) => ({
    label: formatDateLabel(list[0]!.createdAt),
    orders: list,
    subtotal: list.reduce((sum, o) => sum + o.total, 0),
  }))
})

function openBulk() {
  bulkError.value = ''
  bulkOpen.value = true
}
</script>

<template>
  <section class="panel">
    <h2 class="panel-title">Status Pesanan</h2>

    <div v-if="orders.length" class="flex gap-2 flex-wrap mb-5.5">
      <button
        v-if="orders.some((o) => o.status === 'pending')"
        type="button"
        class="bg-white border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
        @click="exportPending"
      >
        {{ exportCopied ? 'Tersalin!' : 'Export Pending ke Clipboard' }}
      </button>
      <button
        type="button"
        class="bg-white border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
        @click="openBulk"
      >
        Tandai Lunas Semua
      </button>
      <button
        type="button"
        class="flex items-center gap-2 border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
        :class="hasFilter ? 'bg-accent' : 'bg-white'"
        @click="openFilter"
      >
        <svg viewBox="0 0 24 24" width="15" height="15">
          <path
            d="M3 5h18l-7 8v6l-4 2v-8L3 5z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        Filter
      </button>
    </div>

    <div v-if="filterBadges.length" class="flex gap-2 flex-wrap mb-5.5 -mt-2.5">
      <span
        v-for="b in filterBadges"
        :key="b.key"
        class="flex items-center gap-1.5 bg-accent border-2 border-ink pl-2 pr-1 py-0.5 text-ink font-extrabold text-[0.75rem]"
      >
        {{ b.label }}
        <button
          type="button"
          class="w-5 h-5 flex items-center justify-center bg-white border-2 border-ink text-ink font-black text-[0.65rem] leading-none cursor-pointer"
          :aria-label="`Hapus filter ${b.label}`"
          @click="b.clear()"
        >
          X
        </button>
      </span>
    </div>

    <p v-if="!orders.length" class="empty-text">Belum ada pesanan.</p>
    <p v-else-if="!filteredOrders.length" class="empty-text">Tidak ada pesanan yang cocok.</p>
    <div v-for="group in groups" :key="group.label" class="mb-5.5 last:mb-0">
      <h3
        class="inline-block mb-2.5 bg-lime border-[2.5px] border-ink px-2.5 py-1 text-[0.85rem] font-black uppercase text-ink"
      >
        {{ group.label }}
      </h3>
      <ul class="flex flex-col gap-3.5 list-none p-0 m-0">
        <li
          v-for="o in group.orders"
          :key="o.id"
          class="bg-white border-[3px] border-ink shadow-[4px_4px_0_#000] p-3.5"
        >
          <div class="flex justify-between flex-wrap gap-1 mb-1.5">
            <strong class="wrap-break-word">{{ o.listName }}</strong>
            <span class="text-muted text-[0.8rem] font-bold">{{ formatTime(o.createdAt) }}</span>
          </div>
          <ul class="list-none p-0 m-0 mb-2 text-[0.88rem] font-semibold text-ink">
            <li v-for="it in o.items" :key="it.foodId">{{ it.name }} x{{ it.qty }}</li>
          </ul>
          <div class="flex justify-between items-center font-extrabold mb-2.5">
            <span>{{ currency.format(o.total) }}</span>
            <span
              class="text-[0.72rem] uppercase px-2 py-1 border-2 border-ink"
              :class="o.status === 'settled' ? 'bg-lime text-ink' : 'bg-accent2 text-white'"
            >
              {{ o.status === 'settled' ? `Lunas · ${paymentLabel(o.paymentMethod)}` : 'Pending' }}
            </span>
          </div>

          <div v-if="o.status === 'pending'" class="flex gap-2 items-start flex-wrap">
            <select v-model="drafts[o.id]" class="input-base select-arrow flex-1 min-w-30">
              <option value="" disabled selected>Bayar pake apa?</option>
              <option v-for="opt in PAYMENT_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
            <button
              type="button"
              class="shrink-0 bg-lime border-2 border-ink px-3 py-2 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
              @click="markSettled(o)"
            >
              Tandai Lunas
            </button>
          </div>
          <button
            v-else
            type="button"
            class="bg-white border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
            @click="markPending(o)"
          >
            Tandai Pending
          </button>
          <p v-if="errorMsg[o.id]" class="error-text mt-2 mb-0">{{ errorMsg[o.id] }}</p>
        </li>
      </ul>
    </div>
  </section>

  <div v-if="bulkOpen" class="modal-overlay" @click.self="bulkOpen = false">
    <div class="modal-box">
      <div class="modal-head">
        <h3>Tandai Lunas Semua Pesanan Pelanggan</h3>
        <button type="button" class="modal-close" @click="bulkOpen = false">X</button>
      </div>
      <div class="flex gap-2 items-start flex-wrap">
        <select v-model="bulkCustomer" class="input-base select-arrow flex-1 min-w-30">
          <option value="" disabled selected>Pilih pelanggan</option>
          <option v-for="name in customerNames" :key="name" :value="name">{{ name }}</option>
        </select>
        <select v-model="bulkPaymentMethod" class="input-base select-arrow flex-1 min-w-30">
          <option value="" disabled selected>Bayar pake apa?</option>
          <option v-for="opt in PAYMENT_OPTIONS" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <button
          type="button"
          class="shrink-0 bg-lime border-2 border-ink px-3 py-2 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer disabled:opacity-50"
          :disabled="bulkLoading"
          @click="markAllSettledForCustomer"
        >
          {{ bulkLoading ? 'Memproses...' : 'Tandai Semua Lunas' }}
        </button>
      </div>
      <p v-if="bulkCustomer" class="mt-3 mb-0 text-[0.9rem] font-bold text-ink">
        Total utang {{ bulkCustomer }}: <span class="font-extrabold">{{ currency.format(bulkCustomerDebt) }}</span>
        <span class="font-semibold opacity-70">({{ bulkCustomerPendingCount }} pesanan)</span>
      </p>
      <div v-if="bulkCustomer && bulkCustomerGroups.length" class="mt-3 max-h-80 overflow-y-auto">
        <div v-for="group in bulkCustomerGroups" :key="group.label" class="mb-3 last:mb-0">
          <div class="flex justify-between items-center mb-1.5">
            <h4
              class="inline-block m-0 bg-lime border-2 border-ink px-2 py-0.5 text-[0.75rem] font-black uppercase text-ink"
            >
              {{ group.label }}
            </h4>
            <span class="text-[0.8rem] font-extrabold">{{ currency.format(group.subtotal) }}</span>
          </div>
          <ul class="flex flex-col gap-2 list-none p-0 m-0">
            <li
              v-for="o in group.orders"
              :key="o.id"
              class="bg-white border-2 border-ink px-2.5 py-2 text-[0.85rem]"
            >
              <div class="flex justify-between font-bold mb-1">
                <span class="text-muted text-[0.75rem]">{{ formatTime(o.createdAt) }}</span>
                <span>{{ currency.format(o.total) }}</span>
              </div>
              <ul class="list-none p-0 m-0 font-semibold text-ink">
                <li v-for="it in o.items" :key="it.foodId">{{ it.name }} x{{ it.qty }}</li>
              </ul>
            </li>
          </ul>
        </div>
      </div>
      <p v-if="bulkError" class="error-text mt-2 mb-0">{{ bulkError }}</p>
    </div>
  </div>

  <div v-if="filterOpen" class="modal-overlay" @click.self="filterOpen = false">
    <div class="modal-box">
      <div class="modal-head">
        <h3>Filter</h3>
        <button type="button" class="modal-close" @click="filterOpen = false">X</button>
      </div>
      <div class="flex flex-col gap-3 mb-4">
        <label class="flex flex-col gap-1 w-full text-[0.72rem] font-extrabold uppercase">
          Nama
          <select v-model="draftName" class="input-base select-arrow w-full">
            <option value="">Semua</option>
            <option v-for="name in customerNames" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <div class="flex gap-2">
          <label class="flex flex-col gap-1 flex-1 min-w-0 text-[0.72rem] font-extrabold uppercase">
            Tanggal Mulai
            <input v-model="draftStart" type="date" :max="draftEnd || undefined" class="input-base w-full" />
          </label>
          <label class="flex flex-col gap-1 flex-1 min-w-0 text-[0.72rem] font-extrabold uppercase">
            Tanggal Akhir
            <input v-model="draftEnd" type="date" :min="draftStart || undefined" class="input-base w-full" />
          </label>
        </div>
      </div>
      <div class="modal-actions">
        <button
          type="button"
          class="btn-cancel"
          :disabled="!hasFilter && !draftName && !draftStart && !draftEnd"
          @click="resetFilter"
        >
          Reset
        </button>
        <button type="button" class="btn-primary" @click="applyFilter">Terapkan</button>
      </div>
    </div>
  </div>
</template>
