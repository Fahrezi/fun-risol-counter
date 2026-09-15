<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Order } from '../lib/api'
import CustomerAvatar from '../components/CustomerAvatar.vue'
import { useDeleteOrderMutation, useOrdersQuery } from '../lib/queries'

const { data: ordersData } = useOrdersQuery()
const deleteOrder = useDeleteOrderMutation()

const orders = computed(() => ordersData.value ?? [])

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

const filterOpen = ref(false)
const filterName = ref<string | null>(null)

const filterNames = computed(() => {
  const seen = new Set<string>()
  for (const o of orders.value) seen.add(o.listName)
  return Array.from(seen).sort((a, b) => a.localeCompare(b))
})

const filteredOrders = computed(() =>
  filterName.value ? orders.value.filter((o) => o.listName === filterName.value) : orders.value,
)

function pickFilter(name: string | null) {
  filterName.value = name
  filterOpen.value = false
}

const deleteTarget = ref<Order | null>(null)

function confirmDelete(o: Order) {
  deleteTarget.value = o
}

function cancelDelete() {
  deleteTarget.value = null
}

function removeOrder() {
  if (!deleteTarget.value) return
  deleteOrder.mutate(deleteTarget.value.id)
  deleteTarget.value = null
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
</script>

<template>
  <section class="panel">
    <div class="flex items-center justify-between gap-3 mb-3">
      <h2 class="panel-title mb-0">Riwayat Pesanan</h2>
      <button
        type="button"
        class="shrink-0 flex items-center gap-2 bg-white border-2 border-ink px-3 py-1.5 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
        @click="filterOpen = true"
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
        {{ filterName ?? 'Filter' }}
      </button>
    </div>
    <p v-if="!filteredOrders.length" class="empty-text">Belum ada pesanan.</p>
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
          <div class="flex justify-between flex-wrap gap-2 mb-1.5">
            <div class="flex items-center gap-2 min-w-0">
              <CustomerAvatar :name="o.listName" :size="28" />
              <strong class="wrap-break-word">{{ o.listName }}</strong>
            </div>
            <span class="text-muted text-[0.8rem] font-bold shrink-0">{{ formatTime(o.createdAt) }}</span>
          </div>
          <ul class="list-none p-0 m-0 mb-2 text-[0.88rem] font-semibold text-ink">
            <li v-for="it in o.items" :key="it.foodId">{{ it.name }} x{{ it.qty }}</li>
          </ul>
          <div class="flex justify-between items-center font-extrabold">
            <span>{{ currency.format(o.total) }}</span>
            <button
              type="button"
              class="bg-cyan border-2 border-ink px-2 py-1 text-ink font-extrabold text-[0.78rem] uppercase cursor-pointer"
              @click="confirmDelete(o)"
            >
              Hapus
            </button>
          </div>
        </li>
      </ul>
    </div>
  </section>

  <div v-if="filterOpen" class="modal-overlay" @click.self="filterOpen = false">
    <div class="modal-box">
      <div class="modal-head">
        <h3>Filter Nama</h3>
        <button type="button" class="modal-close" @click="filterOpen = false">X</button>
      </div>

      <ul class="list-none m-0 p-0 flex flex-col gap-2.5">
        <li>
          <button
            type="button"
            class="w-full flex items-center gap-3 border-2 border-ink px-3 py-2 text-ink font-extrabold text-[0.9rem] uppercase cursor-pointer"
            :class="filterName === null ? 'bg-accent' : 'bg-white'"
            @click="pickFilter(null)"
          >
            Semua
          </button>
        </li>
        <li v-for="name in filterNames" :key="name">
          <button
            type="button"
            class="w-full flex items-center gap-3 border-2 border-ink px-3 py-2 cursor-pointer"
            :class="filterName === name ? 'bg-accent' : 'bg-white'"
            @click="pickFilter(name)"
          >
            <CustomerAvatar :name="name" :size="32" />
            <span class="font-bold text-ink truncate">{{ name }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>

  <div v-if="deleteTarget" class="modal-overlay" @click.self="cancelDelete">
    <div class="modal-box">
      <div class="modal-head">
        <h3>Hapus Pesanan</h3>
        <button type="button" class="modal-close" @click="cancelDelete">X</button>
      </div>
      <p class="mb-4 text-[0.95rem] font-semibold text-ink">
        Yakin hapus pesanan <strong>{{ deleteTarget.listName }}</strong>?
      </p>
      <div class="modal-actions">
        <button type="button" class="btn-cancel" @click="cancelDelete">Batal</button>
        <button type="button" class="btn-primary btn-danger" @click="removeOrder">Hapus</button>
      </div>
    </div>
  </div>
</template>
