<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { compactMoney, formatDayLabel, formatMonthLabel } from '../lib/format'
import {
  dayKeysBetween,
  lastNMonthKeys,
  monthlyRange,
  weeklyRange,
  type IncomeRange,
} from '../lib/income'
import { useIncomeStatsQuery } from '../lib/queries'

type ChartType = 'weekly' | 'monthly'

const props = defineProps<{ type: ChartType }>()
const emit = defineEmits<{
  'update:type': [type: ChartType]
  detail: [range: IncomeRange]
}>()

const TYPES: { value: ChartType; label: string }[] = [
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
]

const HEIGHT = 150
const PLOT_TOP = 10
const PLOT_BOTTOM = 118
const LABEL_Y = 138
const GUTTER = 42
const RIGHT_PAD = 10

const wrap = ref<HTMLElement | null>(null)
const width = ref(360)
let observer: ResizeObserver | null = null

onMounted(() => {
  if (!wrap.value) return
  observer = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry) width.value = Math.max(200, entry.contentRect.width)
  })
  observer.observe(wrap.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

const defaultWeek = weeklyRange()
const weekFrom = ref(defaultWeek.from)
const weekTo = ref(defaultWeek.to)

const range = computed<IncomeRange>(() => {
  if (props.type === 'monthly') return monthlyRange()
  const from = weekFrom.value || defaultWeek.from
  const to = weekTo.value && weekTo.value >= from ? weekTo.value : from
  return { from, to, bucket: 'day' }
})

const keys = computed(() =>
  props.type === 'weekly'
    ? dayKeysBetween(range.value.from, range.value.to)
    : lastNMonthKeys(12),
)

const { data, isPending, error } = useIncomeStatsQuery(range)

const rows = computed(() => {
  const found = new Map((data.value?.buckets ?? []).map((b) => [b.key, b]))
  return keys.value.map((key) => {
    const entry = found.get(key)
    return {
      key,
      expectation: entry?.expectation ?? 0,
      realization: entry?.realization ?? 0,
    }
  })
})

const maxValue = computed(() =>
  Math.max(1, ...rows.value.flatMap((r) => [r.expectation, r.realization])),
)

const totals = computed(() => data.value?.totals ?? { expectation: 0, realization: 0 })
const isEmpty = computed(() =>
  rows.value.every((r) => r.expectation === 0 && r.realization === 0),
)

function valueY(value: number): number {
  return PLOT_BOTTOM - (value / maxValue.value) * (PLOT_BOTTOM - PLOT_TOP)
}

const points = computed(() => {
  const count = rows.value.length
  const left = GUTTER
  const right = Math.max(left + 1, width.value - RIGHT_PAD)
  const step = count > 1 ? (right - left) / (count - 1) : 0

  return rows.value.map((row, index) => ({
    ...row,
    x: count > 1 ? left + index * step : (left + right) / 2,
    yExpectation: valueY(row.expectation),
    yRealization: valueY(row.realization),
    label:
      props.type === 'weekly'
        ? String(Number(row.key.slice(8, 10)))
        : formatMonthLabel(row.key).slice(0, 3),
  }))
})

const yTicks = computed(() => {
  const max = maxValue.value
  const values = [...new Set([max, Math.round(max / 2), 0])]
  return values.map((value) => ({ value, y: valueY(value), label: compactMoney(value) }))
})

const expectationLine = computed(() =>
  points.value.map((p) => `${p.x},${p.yExpectation}`).join(' '),
)
const realizationLine = computed(() =>
  points.value.map((p) => `${p.x},${p.yRealization}`).join(' '),
)

const selectedKey = ref<string | null>(null)

const tooltip = computed(() => {
  const point = points.value.find((p) => p.key === selectedKey.value)
  if (!point) return null
  const half = 58
  return {
    ...point,
    left: Math.min(Math.max(point.x, half), Math.max(half, width.value - half)),
    top: Math.max(Math.min(point.yExpectation, point.yRealization), 56),
    title:
      props.type === 'weekly'
        ? `${formatDayLabel(point.key)} ${point.key.slice(0, 4)}`
        : formatMonthLabel(point.key),
  }
})

watch([range, () => props.type, () => keys.value.length], () => {
  selectedKey.value = null
})

function selectPoint(key: string) {
  selectedKey.value = selectedKey.value === key ? null : key
}

const rangeLabel = computed(() => {
  if (!range.value.from || !range.value.to) return ''
  if (props.type === 'weekly') {
    return `${formatDayLabel(range.value.from)} - ${formatDayLabel(range.value.to)} ${range.value.to.slice(0, 4)}`
  }
  return `${formatMonthLabel(range.value.from.slice(0, 7))} - ${formatMonthLabel(range.value.to.slice(0, 7))}`
})
</script>

<template>
  <section class="panel">
    <h2 class="panel-title">Pemasukan</h2>

    <div class="flex gap-2 mb-3.5">
      <button
        v-for="t in TYPES"
        :key="t.value"
        type="button"
        class="tab-btn"
        :class="{ active: type === t.value }"
        @click="emit('update:type', t.value)"
      >
        {{ t.label }}
      </button>
    </div>

    <div v-if="type === 'weekly'" class="flex gap-2.5 mb-3.5">
      <label class="field flex-1 mb-0">
        <span>Mulai</span>
        <input v-model="weekFrom" type="date" :max="weekTo || undefined" class="input-base" />
      </label>
      <label class="field flex-1 mb-0">
        <span>Sampai</span>
        <input v-model="weekTo" type="date" :min="weekFrom || undefined" class="input-base" />
      </label>
    </div>

    <div class="flex flex-wrap items-center gap-2 mb-2">
      <span class="inline-flex items-center gap-1.5 text-[0.78rem] font-extrabold uppercase">
        <span class="w-3 h-3 border-2 border-ink bg-accent" />
        Harapan {{ compactMoney(totals.expectation) }}
      </span>
      <span class="inline-flex items-center gap-1.5 text-[0.78rem] font-extrabold uppercase">
        <span class="w-3 h-3 border-2 border-ink bg-lime" />
        Realisasi {{ compactMoney(totals.realization) }}
      </span>
    </div>

    <p v-if="error" class="error-text mb-2">
      {{ error instanceof Error ? error.message : 'Gagal memuat pemasukan.' }}
    </p>
    <p v-else-if="isPending" class="empty-text mb-2">Memuat...</p>
    <p v-else-if="isEmpty" class="empty-text mb-2">Belum ada pesanan.</p>

    <div class="overflow-x-auto">
      <div
        ref="wrap"
        class="min-w-[320px] relative"
        :style="{ minWidth: `${Math.max(320, keys.length * 28)}px` }"
      >
        <svg
          :width="width"
          :height="HEIGHT"
          :viewBox="`0 0 ${width} ${HEIGHT}`"
          class="block"
          role="img"
          aria-label="Grafik pemasukan"
          @click="selectedKey = null"
        >
          <g v-for="tick in yTicks" :key="`tick-${tick.value}`">
            <line
              v-if="tick.value > 0"
              :x1="GUTTER"
              :y1="tick.y"
              :x2="width - RIGHT_PAD"
              :y2="tick.y"
              class="stroke-ink"
              stroke-width="1"
              stroke-dasharray="3 3"
              opacity="0.25"
            />
            <text
              :x="GUTTER - 6"
              :y="tick.y + 3"
              text-anchor="end"
              class="fill-muted"
              font-size="8.5"
              font-weight="700"
            >
              {{ tick.label }}
            </text>
          </g>

          <line
            :x1="GUTTER"
            :y1="PLOT_BOTTOM"
            :x2="width - RIGHT_PAD"
            :y2="PLOT_BOTTOM"
            class="stroke-ink"
            stroke-width="2"
          />

          <polyline
            :points="expectationLine"
            fill="none"
            class="stroke-ink"
            stroke-width="7"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
          <polyline
            :points="expectationLine"
            fill="none"
            class="stroke-accent"
            stroke-width="3.5"
            stroke-linejoin="round"
            stroke-linecap="round"
          />

          <polyline
            :points="realizationLine"
            fill="none"
            class="stroke-ink"
            stroke-width="7"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
          <polyline
            :points="realizationLine"
            fill="none"
            class="stroke-lime"
            stroke-width="3.5"
            stroke-linejoin="round"
            stroke-linecap="round"
          />

          <g v-for="p in points" :key="`exp-${p.key}`">
            <circle
              :cx="p.x"
              :cy="p.yExpectation"
              r="10"
              fill="transparent"
              class="cursor-pointer"
              @click.stop="selectPoint(p.key)"
            />
            <circle
              :cx="p.x"
              :cy="p.yExpectation"
              r="3.5"
              class="fill-accent stroke-ink pointer-events-none"
              stroke-width="2.5"
            />
          </g>
          <g v-for="p in points" :key="`real-${p.key}`">
            <circle
              :cx="p.x"
              :cy="p.yRealization"
              r="10"
              fill="transparent"
              class="cursor-pointer"
              @click.stop="selectPoint(p.key)"
            />
            <circle
              :cx="p.x"
              :cy="p.yRealization"
              r="3.5"
              class="fill-lime stroke-ink pointer-events-none"
              stroke-width="2.5"
            />
          </g>

          <text
            v-for="p in points"
            :key="`label-${p.key}`"
            :x="p.x"
            :y="LABEL_Y"
            text-anchor="middle"
            class="fill-muted"
            font-size="9"
            font-weight="700"
          >
            {{ p.label }}
          </text>
        </svg>

        <div
          v-if="tooltip"
          class="absolute z-10 pointer-events-none -translate-x-1/2 -translate-y-full border-[3px] border-ink bg-white px-2 py-1.5 shadow-[3px_3px_0_#000]"
          :style="{ left: `${tooltip.left}px`, top: `${tooltip.top}px` }"
        >
          <div class="text-[0.6rem] font-black uppercase whitespace-nowrap">
            {{ tooltip.title }}
          </div>
          <div class="flex items-center gap-1 text-[0.6rem] font-bold uppercase whitespace-nowrap">
            <span class="w-2 h-2 border border-ink bg-accent" />
            Harapan {{ compactMoney(tooltip.expectation) }}
          </div>
          <div class="flex items-center gap-1 text-[0.6rem] font-bold uppercase whitespace-nowrap">
            <span class="w-2 h-2 border border-ink bg-lime" />
            Realisasi {{ compactMoney(tooltip.realization) }}
          </div>
        </div>
      </div>
    </div>

    <p class="m-0 mt-1 text-[0.7rem] font-bold uppercase text-muted">{{ rangeLabel }}</p>

    <button type="button" class="btn-primary w-auto mt-3.5" @click="emit('detail', range)">
      Detail
    </button>
  </section>
</template>
