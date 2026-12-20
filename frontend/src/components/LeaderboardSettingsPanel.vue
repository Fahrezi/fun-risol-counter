<script setup lang="ts">
import { computed, ref } from 'vue'
import CustomerAvatar from './CustomerAvatar.vue'
import type { Badge, LeaderboardSetting } from '../lib/api'
import {
  useBadgesQuery,
  useCreateBadgeMutation,
  useDeleteBadgeMutation,
  useLeaderboardSettingsQuery,
  useSetCustomerBadgesMutation,
  useUpdateLeaderboardSettingMutation,
} from '../lib/queries'

const { data: badgesData, isPending: badgesPending } = useBadgesQuery()
const { data: settingsData, isPending: settingsPending, error } = useLeaderboardSettingsQuery()

const createBadge = useCreateBadgeMutation()
const deleteBadge = useDeleteBadgeMutation()
const setBadges = useSetCustomerBadgesMutation()
const updateSetting = useUpdateLeaderboardSettingMutation()

const badges = computed(() => badgesData.value ?? [])
const rows = computed(() => settingsData.value ?? [])

const draft = ref({ icon: '⚡', label: '', description: '' })
const formError = ref('')

async function submitBadge() {
  formError.value = ''
  const icon = draft.value.icon.trim()
  const label = draft.value.label.trim()
  if (!icon || !label) {
    formError.value = 'Isi icon dan nama badge.'
    return
  }
  await createBadge.mutateAsync({
    icon,
    label,
    description: draft.value.description.trim(),
  })
  draft.value = { icon: '⚡', label: '', description: '' }
}

function removeBadge(badge: Badge) {
  deleteBadge.mutate({ id: badge.id })
}

function toggleBadge(row: LeaderboardSetting, badgeId: string) {
  const badgeIds = row.badgeIds.includes(badgeId)
    ? row.badgeIds.filter((id) => id !== badgeId)
    : [...row.badgeIds, badgeId]
  setBadges.mutate({ name: row.name, badgeIds })
}

function toggleHidden(row: LeaderboardSetting) {
  updateSetting.mutate({ name: row.name, hidden: !row.hidden })
}
</script>

<template>
  <section class="panel">
    <h2 class="panel-title">Kelola Badge Spesial</h2>
    <p class="mt-0 mb-3 text-[0.78rem] font-bold text-muted">
      Buat badge, lalu pasang ke pembeli. Semua pembeli berbadge muncul di tab Spesial.
    </p>

    <div class="flex flex-wrap gap-2 items-end mb-2">
      <label class="field mb-0 w-16">
        <span>Icon</span>
        <input
          v-model="draft.icon"
          type="text"
          maxlength="4"
          class="input-inset text-center"
          aria-label="Icon badge"
        />
      </label>
      <label class="field mb-0 flex-1 min-w-30">
        <span>Nama</span>
        <input v-model="draft.label" type="text" placeholder="Pembayar Tercepat" class="input-inset" />
      </label>
      <label class="field mb-0 flex-1 min-w-40">
        <span>Penjelasan</span>
        <input
          v-model="draft.description"
          type="text"
          placeholder="Lunas paling cepat"
          class="input-inset"
        />
      </label>
      <button type="button" class="btn-primary w-auto" @click="submitBadge">Tambah</button>
    </div>
    <p v-if="formError" class="error-text mb-2">{{ formError }}</p>

    <p v-if="badgesPending" class="empty-text mb-3">Memuat badge...</p>
    <p v-else-if="!badges.length" class="empty-text mb-3">Belum ada badge.</p>
    <div v-else class="flex flex-col gap-2 mb-4">
      <div
        v-for="b in badges"
        :key="b.id"
        class="flex items-center gap-2.5 p-2 bg-white border-[3px] border-ink"
      >
        <span
          class="w-8 h-8 shrink-0 flex items-center justify-center bg-accent border-2 border-ink text-[1rem] shadow-[2px_2px_0_#ff4d6d]"
        >
          {{ b.icon }}
        </span>
        <div class="flex-1 min-w-0 flex flex-col">
          <span class="font-extrabold text-[0.85rem] uppercase overflow-hidden text-ellipsis whitespace-nowrap">
            {{ b.label }}
          </span>
          <span class="text-[0.72rem] font-semibold text-muted">
            {{ b.description || 'Tanpa penjelasan' }}
          </span>
        </div>
        <button
          type="button"
          class="icon-btn icon-btn-danger"
          aria-label="Hapus badge"
          @click="removeBadge(b)"
        >
          X
        </button>
      </div>
    </div>

    <h3 class="mt-5 mb-2 text-[0.95rem] font-black uppercase">Pembeli</h3>

    <p v-if="error" class="error-text mb-2">
      {{ error instanceof Error ? error.message : 'Gagal memuat daftar.' }}
    </p>
    <p v-else-if="settingsPending" class="empty-text mb-2">Memuat...</p>
    <p v-else-if="!rows.length" class="empty-text mb-2">Belum ada pembeli.</p>

    <div v-else class="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
      <div
        v-for="row in rows"
        :key="row.name"
        class="flex items-center gap-2.5 p-2.5 bg-white border-[3px] border-ink"
        :class="{ 'opacity-60': row.hidden }"
      >
        <CustomerAvatar :name="row.name" :size="32" />
        <div class="flex-1 min-w-0 flex flex-col gap-1">
          <span class="font-extrabold text-[0.9rem] overflow-hidden text-ellipsis whitespace-nowrap">
            {{ row.name }}
          </span>
          <div v-if="badges.length" class="flex flex-wrap gap-1">
            <button
              v-for="b in badges"
              :key="b.id"
              type="button"
              class="flex items-center gap-1 border-2 border-ink px-1.5 py-0.5 text-[0.62rem] font-black uppercase cursor-pointer"
              :class="
                row.badgeIds.includes(b.id)
                  ? 'bg-accent text-accent2 shadow-[2px_2px_0_#ff4d6d]'
                  : 'bg-white text-muted'
              "
              @click="toggleBadge(row, b.id)"
            >
              <span>{{ b.icon }}</span>
              {{ b.label }}
            </button>
          </div>
          <span v-if="row.hidden" class="text-[0.62rem] font-bold uppercase text-accent2">
            Disembunyikan
          </span>
        </div>
        <button
          type="button"
          class="icon-btn"
          :class="{ 'icon-btn-danger': row.hidden }"
          :aria-label="row.hidden ? 'Tampilkan' : 'Sembunyikan'"
          @click="toggleHidden(row)"
        >
          <svg viewBox="0 0 24 24" width="16" height="16">
            <path
              d="M1 12s4-7.5 11-7.5S23 12 23 12s-4 7.5-11 7.5S1 12 1 12z"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2" />
            <path
              v-if="row.hidden"
              d="M3 3l18 18"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  </section>
</template>
