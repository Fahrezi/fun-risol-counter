<script setup lang="ts">
import { computed } from 'vue'
import FoodIcon from './FoodIcon.vue'
import { compactMoney, jakartaDate } from '../lib/format'
import { useCustomerOrdersRangeQuery, useFoodsQuery } from '../lib/queries'

const props = defineProps<{ name: string; from: string; to: string }>()

const { data, isPending } = useCustomerOrdersRangeQuery(
  () => props.name,
  () => props.from,
  () => props.to,
)
const { data: foodsData } = useFoodsQuery()

const iconByFoodId = computed(
  () => new Map((foodsData.value ?? []).map((f) => [f.id, f.icon])),
)

function iconFor(foodId: string): string {
  return iconByFoodId.value.get(foodId) ?? foodId
}

const groups = computed(() => {
  const byDay = new Map<string, { items: { foodId: string; qty: number }[]; total: number }>()
  for (const order of data.value ?? []) {
    const day = jakartaDate(order.createdAt)
    let group = byDay.get(day)
    if (!group) {
      group = { items: [], total: 0 }
      byDay.set(day, group)
    }
    group.total += order.total
    for (const item of order.items) {
      const existing = group.items.find((i) => i.foodId === item.foodId)
      if (existing) existing.qty += item.qty
      else group.items.push({ foodId: item.foodId, qty: item.qty })
    }
  }
  return [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, group]) => ({ day, items: group.items, total: group.total }))
})

function dayLabel(key: string): string {
  return new Date(`${key}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}
</script>

<template>
  <div class="mt-1.5 ml-2 flex flex-col gap-2 border-l-[3px] border-ink pl-3">
    <p v-if="isPending" class="empty-text">Memuat...</p>
    <p v-else-if="!groups.length" class="empty-text">Tidak ada pesanan.</p>

    <div v-for="group in groups" :key="group.day" class="flex flex-col gap-1.5">
      <div>
        <span
          class="inline-block bg-lime border-[2.5px] border-ink px-2 py-0.5 text-[0.68rem] font-black uppercase"
        >
          {{ dayLabel(group.day) }}
        </span>
      </div>
      <div class="flex items-center gap-2">
        <div class="flex flex-1 flex-wrap items-center gap-2 min-w-0">
          <span
            v-for="item in group.items"
            :key="item.foodId"
            class="inline-flex items-center gap-0.5"
          >
            <FoodIcon :icon="iconFor(item.foodId)" :size="46" />
            <span class="text-[0.68rem] font-extrabold">x{{ item.qty }}</span>
          </span>
        </div>
        <span class="text-[0.75rem] font-black whitespace-nowrap">
          {{ compactMoney(group.total) }}
        </span>
      </div>
    </div>
  </div>
</template>
