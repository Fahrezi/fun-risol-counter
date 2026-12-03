<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import FoodIcon from '../components/FoodIcon.vue'
import { useBuyerSummaryQuery } from '../lib/queries'
import { aggregateStats, levelFor, STAT_META } from '../lib/packageStats'

const router = useRouter()
const { data: summaryData, isPending, isError, refetch } = useBuyerSummaryQuery()

const stock = computed(() => summaryData.value?.stock ?? [])
const selectedIds = ref<string[]>([])
const selectedItems = computed(() =>
  stock.value.filter((item) => selectedIds.value.includes(item.id)),
)
const total = computed(() => selectedItems.value.reduce((sum, item) => sum + item.price, 0))
const stats = computed(() => aggregateStats(selectedItems.value.map((item) => item.icon)))
const selectedIconSize = computed(() => (selectedItems.value.length > 4 ? 38 : 50))
const levels = computed(() => ({
  sweet: levelFor(stats.value.sweet),
  savory: levelFor(stats.value.savory),
  filling: levelFor(stats.value.filling),
}))
const statRows = computed(() =>
  STAT_META.map((meta) => ({ ...meta, level: levels.value[meta.key] })),
)
const selectedNames = computed(() =>
  selectedItems.value.length
    ? selectedItems.value.map((item) => item.name).join(', ')
    : 'Belum ada kue dipilih',
)

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

function isSelected(id: string) {
  return selectedIds.value.includes(id)
}

function toggle(id: string) {
  if (isSelected(id)) {
    selectedIds.value = selectedIds.value.filter((selectedId) => selectedId !== id)
    return
  }
  const item = stock.value.find((stockItem) => stockItem.id === id)
  if (!item || item.qty <= 0) return
  selectedIds.value = [...selectedIds.value, id]
}

function reset() {
  selectedIds.value = []
}
</script>

<template>
  <div class="h-svh bg-cream flex flex-col overflow-hidden">
    <header
      class="max-w-180 w-full shrink-0 mx-auto px-3.5 pt-4 pb-4 sm:px-5 sm:pt-5 flex items-center justify-between gap-3"
    >
      <button
        type="button"
        class="shrink-0 w-11 h-11 bg-white border-[3px] border-ink shadow-[3px_3px_0_#000] flex items-center justify-center cursor-pointer active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        aria-label="Kembali"
        @click="router.push('/')"
      >
        <svg viewBox="0 0 24 24" width="20" height="20">
          <path
            d="M15 5l-7 7 7 7"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      <div class="flex-1 min-w-0">
        <p class="m-0 text-[0.66rem] font-black uppercase tracking-[0.12em] text-muted">
          Dagangan Luthfi
        </p>
        <h1 class="m-0 text-[1.35rem] font-black uppercase leading-none">Racik Paket</h1>
      </div>

      <button
        type="button"
        class="shrink-0 bg-white border-[2.5px] border-ink px-3 py-1.5 text-[0.72rem] font-black uppercase cursor-pointer shadow-[3px_3px_0_#000] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[3px_3px_0_#000]"
        :disabled="!selectedIds.length"
        @click="reset"
      >
        Reset
      </button>
    </header>

    <main class="flex-1 min-h-0 overflow-y-auto px-3.5 pb-4 sm:px-5">
      <div class="max-w-180 mx-auto flex flex-col gap-5">
      <section>
        <div class="flex items-end justify-between gap-3 mb-2.5">
          <h2 class="m-0 text-[0.95rem] font-black uppercase">Pilih Kue</h2>
          <span class="text-[0.68rem] font-bold text-muted">
            {{ stock.length ? `${stock.length} menu` : '—' }}
          </span>
        </div>

        <p v-if="isPending && !stock.length" class="empty-text">Memuat kue...</p>
        <template v-else>
          <div v-if="stock.length" class="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x">
            <button
              v-for="item in stock"
              :key="item.id"
              type="button"
              class="relative shrink-0 w-[148px] snap-start text-left bg-white border-[3px] border-ink p-2.5 shadow-[3px_3px_0_#000] cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none disabled:active:translate-x-0 disabled:active:translate-y-0"
              :class="isSelected(item.id) ? 'bg-accent -translate-y-0.5' : ''"
              :disabled="item.qty <= 0 && !isSelected(item.id)"
              :aria-pressed="isSelected(item.id)"
              @click="toggle(item.id)"
            >
              <div class="flex items-start justify-between gap-1">
                <FoodIcon :icon="item.icon" :size="44" />
                <span
                  v-if="isSelected(item.id)"
                  class="w-6 h-6 bg-ink text-white flex items-center justify-center font-black text-[0.8rem]"
                  aria-hidden="true"
                >
                  ✓
                </span>
              </div>
              <p class="mt-2 mb-0 font-extrabold text-[0.82rem] leading-tight line-clamp-2 min-h-[2.1em]">
                {{ item.name }}
              </p>
              <p class="mt-1 mb-0 font-black text-[0.8rem]">{{ currency.format(item.price) }}</p>
              <p
                class="mt-0.5 mb-0 text-[0.66rem] font-bold uppercase"
                :class="item.qty > 0 ? 'text-muted' : 'text-accent2'"
              >
                {{ item.qty > 0 ? `Sisa ${item.qty}` : 'Habis' }}
              </p>
            </button>
          </div>
          <p v-else-if="!isError" class="empty-text">Belum ada kue tersedia hari ini.</p>
          <p
            v-if="isError"
            class="mt-2 mb-0 flex items-center justify-between gap-2 border-2 border-ink bg-white px-2.5 py-2 text-[0.7rem] font-bold text-ink"
          >
            <span>{{ stock.length ? 'Gagal memperbarui, data terakhir dipakai.' : 'Gagal memuat kue.' }}</span>
            <button
              type="button"
              class="shrink-0 border-2 border-ink bg-accent px-2 py-1 text-[0.66rem] font-black uppercase cursor-pointer active:translate-x-0.5 active:translate-y-0.5"
              @click="refetch()"
            >
              Coba lagi
            </button>
          </p>
        </template>
      </section>

      <section class="relative mx-auto w-full max-w-[360px]">
        <img
          src="/icons/kardus.png"
          alt="Kardus paket"
          class="block w-full select-none"
          draggable="false"
        />
        <div
          class="absolute left-[30%] right-[16%] top-[41%] bottom-[20%] flex flex-wrap content-center justify-center gap-1.5"
        >
          <FoodIcon
            v-for="item in selectedItems"
            :key="item.id"
            :icon="item.icon"
            :size="selectedIconSize"
            class="drop-shadow-[2px_2px_0_rgba(0,0,0,0.35)]"
          />
        </div>
        <p
          v-if="!selectedItems.length && stock.length"
          class="absolute inset-x-0 top-[52%] -translate-y-1/2 text-center px-6 text-[0.78rem] font-extrabold uppercase text-ink/55"
        >
          Pilih kue untuk mulai
        </p>
      </section>

      <p class="text-center text-[0.7rem] font-bold text-muted -mt-2">
        Ketuk kue untuk masuk atau keluar dari kardus.
      </p>
      </div>
    </main>

    <footer class="shrink-0 px-3.5 pb-4 pt-2 sm:px-5">
      <div class="max-w-180 mx-auto w-full">
        <div
          class="w-full max-w-[420px] mx-auto sm:ml-auto sm:mr-0 bg-white border-[3px] border-ink shadow-[5px_5px_0_#000] px-3.5 py-3"
          role="status"
          aria-live="polite"
          aria-label="Ringkasan paket"
        >
      <div class="flex items-center justify-between gap-3">
        <span class="text-[0.7rem] font-black uppercase tracking-[0.08em]">Ringkasan Paket</span>
        <span class="text-[0.68rem] font-extrabold text-muted">{{ selectedItems.length }} kue</span>
      </div>

      <div class="flex items-end justify-between gap-3 mt-0.5">
        <span class="text-[0.72rem] font-extrabold text-muted">Total</span>
        <span class="text-[1.35rem] font-black leading-none">{{ currency.format(total) }}</span>
      </div>

      <p class="mt-1 mb-0 text-[0.68rem] font-semibold text-muted truncate">{{ selectedNames }}</p>

      <div class="mt-2 flex flex-col gap-1">
        <div
          v-for="row in statRows"
          :key="row.key"
          class="grid grid-cols-[92px_1fr_34px] items-center gap-2"
        >
          <span class="text-[0.66rem] font-black uppercase leading-none">{{ row.label }}</span>
          <div class="flex gap-1">
            <span
              v-for="segment in 5"
              :key="segment"
              class="h-2.5 flex-1 border-2 border-ink"
              :class="segment <= row.level ? row.barClass : 'bg-cream'"
            />
          </div>
          <span class="text-right text-[0.64rem] font-black">Lv {{ row.level }}</span>
        </div>
      </div>

      <p
        class="mt-1.5 mb-0 text-center text-[0.62rem] font-bold uppercase tracking-wide text-muted"
      >
        Hanya rencana, belum dipesan.
      </p>
        </div>
      </div>
    </footer>
  </div>
</template>
