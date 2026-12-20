<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CustomerAvatar from './CustomerAvatar.vue'
import IncomeCustomerOrders from './IncomeCustomerOrders.vue'
import { compactMoney, formatMonthLabel } from '../lib/format'
import { jakartaToday, lastNMonthKeys, monthBounds, type IncomeRange } from '../lib/income'
import { useIncomeStatsQuery } from '../lib/queries'

type FilterType = 'custom' | 'monthly'

const props = defineProps<{ initial: IncomeRange }>()
const emit = defineEmits<{ close: [] }>()

const mode = ref<FilterType>(props.initial.bucket === 'month' ? 'monthly' : 'custom')
const customFrom = ref(props.initial.from)
const customTo = ref(props.initial.to)
const monthKey = ref(jakartaToday().slice(0, 7))
const expanded = ref<Record<string, boolean>>({})

const monthOptions = computed(() => lastNMonthKeys(24).reverse())

const range = computed<IncomeRange>(() => {
  if (mode.value === 'monthly') {
    const bounds = monthBounds(monthKey.value)
    return { ...bounds, bucket: 'month' }
  }
  const from = customFrom.value
  const to = customTo.value && customTo.value < from ? from : customTo.value
  return { from, to, bucket: 'day' }
})

const { data, isPending, error } = useIncomeStatsQuery(range)

const customers = computed(() =>
  [...(data.value?.customers ?? [])].sort(
    (a, b) =>
      b.expectation - b.realization - (a.expectation - a.realization) ||
      b.expectation - a.expectation,
  ),
)

watch(range, () => {
  expanded.value = {}
})

function toggle(name: string) {
  expanded.value = { ...expanded.value, [name]: !expanded.value[name] }
}

type CustomerTotal = { expectation: number; realization: number }

function isFullyPaid(c: CustomerTotal): boolean {
  return c.realization === c.expectation
}

function remaining(c: CustomerTotal): number {
  return c.expectation - c.realization
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-box max-w-[680px]">
      <div class="modal-head">
        <h3>Detail Realisasi</h3>
        <button type="button" class="modal-close" @click="emit('close')">X</button>
      </div>

      <div class="flex gap-2 mb-3">
        <button
          type="button"
          class="tab-btn"
          :class="{ active: mode === 'custom' }"
          @click="mode = 'custom'"
        >
          Custom
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ active: mode === 'monthly' }"
          @click="mode = 'monthly'"
        >
          Bulanan
        </button>
      </div>

      <div v-if="mode === 'custom'" class="flex gap-2.5 mb-3.5">
        <label class="field flex-1 mb-0">
          <span>Mulai</span>
          <input v-model="customFrom" type="date" :max="customTo" class="input-base" />
        </label>
        <label class="field flex-1 mb-0">
          <span>Sampai</span>
          <input v-model="customTo" type="date" :min="customFrom" class="input-base" />
        </label>
      </div>

      <label v-else class="field">
        <span>Bulan</span>
        <select v-model="monthKey" class="input-base select-arrow">
          <option v-for="m in monthOptions" :key="m" :value="m">{{ formatMonthLabel(m) }}</option>
        </select>
      </label>

      <div class="flex items-center gap-2 mb-2.5">
        <span
          class="inline-flex items-center bg-accent border-[2.5px] border-ink px-2.5 py-1 text-[0.72rem] font-black uppercase shadow-[3px_3px_0_#000]"
        >
          Orang Baik
        </span>
        <span class="text-[0.72rem] font-bold uppercase text-muted">{{ customers.length }} orang</span>
      </div>

      <p v-if="error" class="error-text mb-2">
        {{ error instanceof Error ? error.message : 'Gagal memuat detail.' }}
      </p>
      <p v-else-if="isPending" class="empty-text mb-2">Memuat...</p>
      <p v-else-if="!customers.length" class="empty-text mb-2">Belum ada pesanan di periode ini.</p>

      <div v-else class="flex flex-col gap-2.5">
        <div
          v-for="c in customers"
          :key="c.name"
          class="bg-white border-[3px] border-ink"
        >
          <button
            type="button"
            class="w-full flex items-center gap-2.5 p-2.5 text-left bg-transparent border-0 cursor-pointer"
            @click="toggle(c.name)"
          >
            <CustomerAvatar :name="c.name" :size="34" />
            <div class="flex-1 min-w-0 flex flex-col gap-0.5">
              <span class="font-extrabold text-[0.9rem] overflow-hidden text-ellipsis whitespace-nowrap">
                {{ c.name }}
              </span>
              <span class="text-[0.7rem] font-bold uppercase text-muted">
                Harapan {{ compactMoney(c.expectation) }}
              </span>
              <span
                class="text-[0.7rem] font-bold uppercase"
                :class="isFullyPaid(c) ? 'text-[#2f7d32]' : 'text-[#c0362c]'"
              >
                Realisasi {{ compactMoney(c.realization) }}
              </span>
            </div>
            <span
              v-if="isFullyPaid(c)"
              class="text-[0.7rem] font-black uppercase px-2 py-1 border-2 border-ink whitespace-nowrap bg-lime"
            >
              Lunas
            </span>
            <span
              v-else
              class="text-[0.7rem] font-black uppercase px-2 py-1 border-2 border-ink whitespace-nowrap bg-accent2 text-white"
            >
              Sisa {{ compactMoney(remaining(c)) }}
            </span>
            <span
              class="w-7 h-7 shrink-0 flex items-center justify-center border-[2.5px] border-ink bg-white transition-transform"
              :class="{ 'rotate-180': expanded[c.name] }"
            >
              <svg viewBox="0 0 24 24" width="14" height="14">
                <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.5" />
              </svg>
            </span>
          </button>

          <div v-if="expanded[c.name]" class="px-2.5 pb-2.5">
            <IncomeCustomerOrders :name="c.name" :from="range.from" :to="range.to" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
