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

const groups = computed(() => {
  const map = new Map<string, Order[]>()
  for (const o of orders.value) {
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
  } finally {
    bulkLoading.value = false
  }
}
</script>

<template>
  <section class="panel">
    <h2 class="panel-title">Status Pesanan</h2>

    <button
      v-if="orders.some((o) => o.status === 'pending')"
      type="button"
      class="mb-5.5 bg-white border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
      @click="exportPending"
    >
      {{ exportCopied ? 'Tersalin!' : 'Export Pending ke Clipboard' }}
    </button>

    <div v-if="orders.length" class="bg-white border-[3px] border-ink shadow-[4px_4px_0_#000] p-3.5 mb-5.5">
      <strong class="block mb-2.5 uppercase text-[0.85rem]">Tandai Lunas Semua Pesanan Pelanggan</strong>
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
      <p v-if="bulkError" class="error-text mt-2 mb-0">{{ bulkError }}</p>
    </div>

    <p v-if="!orders.length" class="empty-text">Belum ada pesanan.</p>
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
</template>
