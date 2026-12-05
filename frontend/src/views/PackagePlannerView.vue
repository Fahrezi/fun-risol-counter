<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import FoodIcon from '../components/FoodIcon.vue'
import { useBuyerSummaryQuery } from '../lib/queries'
import type { FoodStock } from '../lib/api'
import { aggregateStats, levelFor, MAX_PACKAGE_ITEMS, STAT_META } from '../lib/packageStats'

const router = useRouter()
const { data: summaryData, isPending, isError, refetch } = useBuyerSummaryQuery()

type PackageSize = 'kecil' | 'sedang'
type TabKey = 'kue' | 'paket' | 'kardus'

const SIZE_OPTIONS = [
  { key: 'kecil', label: 'Kecil', max: MAX_PACKAGE_ITEMS },
  { key: 'sedang', label: 'Sedang', max: 6 },
] as const

const tab = ref<TabKey>('kue')
const size = ref<PackageSize>('kecil')
const maxItems = computed(
  () => SIZE_OPTIONS.find((option) => option.key === size.value)?.max ?? MAX_PACKAGE_ITEMS,
)
const kardusVw = computed(() => (size.value === 'sedang' ? 96 : 70))

const stock = computed(() => summaryData.value?.stock ?? [])
const selectedIds = ref<string[]>([])
const selectedItems = computed(() =>
  stock.value.filter((item) => selectedIds.value.includes(item.id)),
)
const total = computed(() => selectedItems.value.reduce((sum, item) => sum + item.price, 0))
const stats = computed(() => aggregateStats(selectedItems.value.map((item) => item.icon)))
const atCapacity = computed(() => selectedIds.value.length >= maxItems.value)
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

interface PackagePreset {
  name: string
  items: string[]
}

const PACKAGE_PRESETS: PackagePreset[] = [
  { name: 'Basic', items: ['Risol Mayo', 'Risol Sayur', 'Piscok'] },
  { name: 'Umum', items: ['Risol Sayur', 'Lontong Sayur', 'Kue Lumpur'] },
  { name: 'Gen Z', items: ['Risol Mayo', 'Bolu Ketan Hitam', 'Lontong Sayur'] },
]

const PACKAGE_ALIASES: Record<string, string[]> = {
  piscok: ['pisang coklat'],
  boluketanhitam: ['bolu ketan'],
}

function normalizeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function resolvePackageItems(preset: PackagePreset): FoodStock[] {
  const items: FoodStock[] = []
  for (const name of preset.items) {
    const key = normalizeName(name)
    const candidates = [key, ...(PACKAGE_ALIASES[key] ?? []).map(normalizeName)]
    const item = stock.value.find((stockItem) =>
      candidates.includes(normalizeName(stockItem.name)),
    )
    if (item) items.push(item)
  }
  return items
}

function resolvePackageIds(preset: PackagePreset): string[] {
  return [...new Set(resolvePackageItems(preset).map((item) => item.id))]
}

function applyPackage(preset: PackagePreset) {
  selectedIds.value = resolvePackageIds(preset).slice(0, maxItems.value)
}

function isPackageActive(preset: PackagePreset) {
  const ids = resolvePackageIds(preset)
  return (
    ids.length > 0 &&
    ids.length === selectedIds.value.length &&
    ids.every((id) => selectedIds.value.includes(id))
  )
}

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

const expanded = ref(true)
const dragging = ref(false)
const dragHeight = ref(0)

const SHEET_MAX_VH = 30
const SHEET_MIN_PX = 132

const handleEl = ref<HTMLElement | null>(null)
const stageEl = ref<HTMLElement | null>(null)
const viewportW = ref(0)
const viewportH = ref(0)
const stageW = ref(0)
const stageH = ref(0)
const handleH = ref(0)

const expandedHeight = computed(() =>
  Math.max(SHEET_MIN_PX, Math.round((viewportH.value * SHEET_MAX_VH) / 100)),
)
const collapsedHeight = computed(() => {
  const peek = handleH.value ? handleH.value + 8 : SHEET_MIN_PX
  return Math.min(expandedHeight.value, peek)
})
const sheetHeight = computed(() =>
  dragging.value ? dragHeight.value : expanded.value ? expandedHeight.value : collapsedHeight.value,
)

const kardusSide = computed(() => {
  const target = Math.round((viewportW.value * kardusVw.value) / 100)
  if (!target) return 0
  const limit = Math.min(stageW.value || target, stageH.value || target)
  return Math.max(120, Math.min(target, limit))
})

const previewIconSize = computed(() => Math.max(60, Math.round(kardusSide.value * 0.32) + 4))
const previewPerRow = computed(() => (size.value === 'sedang' ? 3 : 2))
const previewRows = computed(() => {
  const rows = []
  for (let index = 0; index < selectedItems.value.length; index += previewPerRow.value) {
    rows.push(selectedItems.value.slice(index, index + previewPerRow.value))
  }
  return rows
})
const previewStep = computed(() => {
  const size = previewIconSize.value
  const perRow = Math.min(previewPerRow.value, selectedItems.value.length)
  if (perRow <= 1) return size

  const available = kardusSide.value * 0.84
  const fitStep = (available - size) / (perRow - 1)
  return Math.max(0, Math.min(size * 0.55, fitStep))
})
const sizeLabel = computed(() => (size.value === 'sedang' ? 'Sedang' : 'Kecil'))

function measure() {
  viewportW.value = window.innerWidth
  viewportH.value = window.innerHeight
  handleH.value = handleEl.value?.offsetHeight ?? 0
  stageW.value = stageEl.value?.clientWidth ?? 0
  stageH.value = stageEl.value?.clientHeight ?? 0
}

let handleObserver: ResizeObserver | null = null
let stageObserver: ResizeObserver | null = null

function observeElements() {
  handleObserver?.disconnect()
  stageObserver?.disconnect()
  handleObserver = stageObserver = null

  if (handleEl.value) {
    handleObserver = new ResizeObserver(measure)
    handleObserver.observe(handleEl.value)
  }
  if (stageEl.value) {
    stageObserver = new ResizeObserver(measure)
    stageObserver.observe(stageEl.value)
  }
}

async function remeasure() {
  await nextTick()
  measure()
  observeElements()
}

watch(() => stock.value.length, remeasure)
watch(tab, remeasure)

onMounted(async () => {
  measure()
  window.addEventListener('resize', measure)
  await remeasure()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  handleObserver?.disconnect()
  stageObserver?.disconnect()
})

watch(maxItems, (max) => {
  if (selectedIds.value.length > max) selectedIds.value = selectedIds.value.slice(0, max)
})

let startY = 0
let startHeight = 0
let moved = false

function onPointerDown(event: PointerEvent) {
  dragging.value = true
  moved = false
  startY = event.clientY
  startHeight = sheetHeight.value
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  const delta = startY - event.clientY
  if (Math.abs(delta) > 4) moved = true
  dragHeight.value = Math.min(
    expandedHeight.value,
    Math.max(collapsedHeight.value, startHeight + delta),
  )
}

function onPointerUp() {
  if (!dragging.value) return
  const mid = (expandedHeight.value + collapsedHeight.value) / 2
  expanded.value = moved ? dragHeight.value > mid : !expanded.value
  dragging.value = false
}

function isSelected(id: string) {
  return selectedIds.value.includes(id)
}

function toggle(id: string) {
  if (isSelected(id)) {
    selectedIds.value = selectedIds.value.filter((selectedId) => selectedId !== id)
    return
  }
  if (selectedIds.value.length >= maxItems.value) return
  const item = stock.value.find((stockItem) => stockItem.id === id)
  if (!item) return
  selectedIds.value = [...selectedIds.value, id]
}

function reset() {
  selectedIds.value = []
}
</script>

<template>
  <div class="h-svh bg-cream flex flex-col overflow-hidden">
    <header
      class="max-w-180 w-full shrink-0 mx-auto px-3.5 pt-4 pb-3 sm:px-5 sm:pt-5 flex items-center justify-between gap-3"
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

    <main class="flex-1 min-h-0 overflow-y-auto px-3.5 pb-3 sm:px-5">
      <div class="max-w-180 mx-auto h-full flex flex-col gap-3">
        <div
          class="shrink-0 bg-white border-[3px] border-ink shadow-[5px_5px_0_#000] px-3.5 py-3"
          role="status"
          aria-live="polite"
          aria-label="Ringkasan paket"
        >
          <div class="flex items-center justify-between gap-3">
            <span class="text-[0.7rem] font-black uppercase tracking-[0.08em]">Ringkasan Paket</span>
            <span class="text-[0.68rem] font-extrabold text-muted">
              {{ selectedIds.length }}/{{ maxItems }} kue
            </span>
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
        </div>

        <section ref="stageEl" class="relative flex-1 min-h-0 flex items-center justify-center">
          <div class="relative" :style="{ width: `${kardusSide}px`, height: `${kardusSide}px` }">
            <img
              src="/icons/kardus.png"
              alt="Kardus paket"
              class="absolute inset-0 block w-full h-full object-contain select-none"
              draggable="false"
            />
            <div
              class="absolute left-[8%] right-[8%] top-[30%] bottom-[10%] -translate-y-5 flex flex-col items-center justify-center"
            >
              <div
                v-for="(row, rowIndex) in previewRows"
                :key="rowIndex"
                class="relative flex items-center justify-center"
                :style="{
                  zIndex: rowIndex + 1,
                  marginTop:
                    rowIndex === 0 ? '0px' : `-${Math.round(previewIconSize - previewStep)}px`,
                }"
              >
                <div
                  v-for="(item, index) in row"
                  :key="item.id"
                  class="relative shrink-0"
                  :style="{
                    zIndex: index + 1,
                    marginLeft: index === 0 ? '0px' : `-${Math.round(previewIconSize - previewStep)}px`,
                  }"
                >
                  <FoodIcon
                    :icon="item.icon"
                    :size="previewIconSize"
                    class="drop-shadow-[2px_2px_0_rgba(0,0,0,0.35)]"
                    style="transform: skew(16deg, 339deg)"
                  />
                </div>
              </div>
            </div>
            <div
              class="absolute top-[18px] left-1/2 -translate-x-1/2 z-30 border-[3px] border-ink bg-white px-2.5 py-1.5 shadow-[3px_3px_0_#000]"
            >
              <span class="block text-[0.72rem] font-black uppercase leading-none">
                {{ sizeLabel }}
              </span>
              <span class="mt-1 block text-[0.62rem] font-bold leading-none text-muted">
                max {{ maxItems }} kue
              </span>
              <span
                class="absolute -bottom-[7px] left-1/2 -translate-x-1/2 h-3 w-3 rotate-45 border-b-[3px] border-r-[3px] border-ink bg-white"
                aria-hidden="true"
              />
            </div>
            <p
              v-if="!selectedItems.length && stock.length"
              class="absolute inset-x-0 top-[52%] -translate-y-1/2 text-center px-6 text-[0.78rem] font-extrabold uppercase text-ink/55"
            >
              Pilih kue untuk mulai
            </p>
          </div>
        </section>
      </div>
    </main>

    <section
      class="mx-3.5 mb-3 shrink-0 bg-white border-[3px] border-ink shadow-[5px_5px_0_#000] overflow-hidden flex flex-col sm:mx-5"
      :class="dragging ? 'transition-none' : 'transition-[height] duration-200'"
      :style="{ height: `${sheetHeight}px` }"
    >
      <div
        ref="handleEl"
        class="shrink-0 px-3.5 pt-2 pb-2 cursor-grab active:cursor-grabbing select-none"
        style="touch-action: none"
        role="button"
        tabindex="0"
        :aria-expanded="expanded"
        aria-controls="sheet-body"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @keydown.enter.prevent="expanded = !expanded"
        @keydown.space.prevent="expanded = !expanded"
      >
        <span class="block w-10 h-1.5 bg-ink/30 mx-auto" aria-hidden="true" />

        <div class="mt-1.5 flex items-end justify-between gap-3">
          <div>
            <h2 class="m-0 text-[0.95rem] font-black uppercase">Racik Kardus</h2>
            <p class="m-0 text-[0.64rem] font-bold text-muted">
              {{ size === 'sedang' ? 'Sedang' : 'Kecil' }} · maks {{ maxItems }} kue
            </p>
          </div>
          <span class="text-[0.72rem] font-black tabular-nums">
            {{ selectedIds.length }}/{{ maxItems }}
          </span>
        </div>

        <div class="mt-2 flex gap-2" role="tablist" aria-label="Pilihan kardus">
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="tab === 'kue' ? 'active' : ''"
            :aria-selected="tab === 'kue'"
            @pointerdown.stop
            @click="tab = 'kue'"
          >
            Kue
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="tab === 'paket' ? 'active' : ''"
            :aria-selected="tab === 'paket'"
            @pointerdown.stop
            @click="tab = 'paket'"
          >
            Paket
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="tab === 'kardus' ? 'active' : ''"
            :aria-selected="tab === 'kardus'"
            @pointerdown.stop
            @click="tab = 'kardus'"
          >
            Kardus
          </button>
        </div>
      </div>

      <div id="sheet-body" class="flex-1 min-h-0 overflow-x-auto overflow-y-hidden overscroll-contain">
        <template v-if="tab === 'kue'">
          <p v-if="isPending && !stock.length" class="empty-text px-3.5">Memuat kue...</p>
          <template v-else>
            <div
              v-if="stock.length"
              class="flex h-full gap-2 px-3.5 pb-3 snap-x snap-proximity"
            >
              <button
                v-for="item in stock"
                :key="item.id"
                type="button"
                class="relative shrink-0 snap-start flex flex-col items-center text-center bg-white border-[3px] border-ink px-1 py-1.5 shadow-[3px_3px_0_#000] cursor-pointer active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none disabled:active:translate-x-0 disabled:active:translate-y-0 overflow-hidden"
                :style="{ flexBasis: 'calc((100% - 24px) / 3.5)' }"
                :class="isSelected(item.id) ? 'bg-accent -translate-y-0.5' : ''"
                :disabled="!isSelected(item.id) && atCapacity"
                :aria-pressed="isSelected(item.id)"
                @click="toggle(item.id)"
              >
                <p
                  class="relative z-10 m-0 w-full font-extrabold text-[0.6rem] leading-tight line-clamp-1"
                  :title="item.name"
                >
                  {{ item.name }}
                </p>
                <div class="relative w-full flex-1 min-h-0 flex items-center justify-center">
                  <FoodIcon
                    :icon="item.icon"
                    :size="128"
                    class="absolute left-1/2 top-1/2 w-[145%] h-[145%] max-w-none -translate-x-1/2 -translate-y-1/2"
                  />
                </div>
                <p class="relative z-10 m-0 font-black text-[0.62rem] leading-none">
                  {{ currency.format(item.price) }}
                </p>
                <span
                  v-if="isSelected(item.id)"
                  class="absolute z-20 top-1 right-1 w-4 h-4 bg-ink text-white flex items-center justify-center font-black text-[0.6rem]"
                  aria-hidden="true"
                >
                  ✓
                </span>
              </button>
              <div class="shrink-0 w-1.5" aria-hidden="true" />
            </div>
            <p v-else-if="!isError" class="empty-text px-3.5">Belum ada kue tersedia hari ini.</p>
            <p
              v-if="isError"
              class="mx-3.5 mb-3 flex items-center justify-between gap-2 border-2 border-ink bg-white px-2.5 py-2 text-[0.7rem] font-bold text-ink"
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
        </template>

        <template v-else-if="tab === 'kardus'">
          <div class="grid grid-cols-2 gap-2 px-3.5 pb-3">
            <button
              v-for="option in SIZE_OPTIONS"
              :key="option.key"
              type="button"
              class="flex flex-col items-start gap-0.5 bg-white border-[3px] border-ink px-2.5 py-2 shadow-[3px_3px_0_#000] cursor-pointer text-left active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              :class="size === option.key ? 'bg-accent' : ''"
              :aria-pressed="size === option.key"
              @click="size = option.key"
            >
              <span class="text-[0.82rem] font-black uppercase leading-none">{{ option.label }}</span>
              <span class="text-[0.62rem] font-bold uppercase text-muted">
                Maks {{ option.max }} kue
              </span>
            </button>
          </div>
        </template>

        <template v-else>
          <p v-if="isPending && !stock.length" class="empty-text px-3.5">Memuat kue...</p>
          <p v-else-if="!stock.length" class="empty-text px-3.5">
            Belum ada kue tersedia hari ini.
          </p>
          <div v-else class="flex h-full gap-2 overflow-x-auto px-3.5 pb-3 snap-x snap-proximity">
            <button
              v-for="preset in PACKAGE_PRESETS"
              :key="preset.name"
              type="button"
              class="shrink-0 snap-start w-[calc((100%-16px)/3)] min-w-[104px] flex flex-col items-start text-left border-[3px] border-ink p-2.5 shadow-[3px_3px_0_#000] cursor-pointer active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              :class="isPackageActive(preset) ? 'bg-accent' : 'bg-white'"
              :aria-pressed="isPackageActive(preset)"
              @click="applyPackage(preset)"
            >
              <span class="text-[0.78rem] font-black uppercase leading-none">
                {{ preset.name }}
              </span>
              <div class="mt-1 flex -space-x-1.5" aria-hidden="true">
                <FoodIcon
                  v-for="item in resolvePackageItems(preset)"
                  :key="item.id"
                  :icon="item.icon"
                  :size="30"
                  class="shrink-0 drop-shadow-[1px_1px_0_rgba(0,0,0,0.25)]"
                />
              </div>
              <span class="mt-1 text-[0.58rem] font-semibold leading-tight text-muted">
                {{ preset.items.join(', ') }}
              </span>
              <span class="mt-auto pt-1 text-[0.58rem] font-black uppercase">
                {{ resolvePackageIds(preset).length }} kue
              </span>
            </button>
            <div class="shrink-0 w-1.5" aria-hidden="true" />
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
