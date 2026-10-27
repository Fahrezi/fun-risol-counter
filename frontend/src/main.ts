import './assets/main.css'

import { createApp } from 'vue'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import App from './App.vue'
import router from './router'
import { startOutbox } from './lib/queries'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // D1 free-tier read limit: fetch only on real page load, never in background.
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  },
})

createApp(App).use(router).use(VueQueryPlugin, { queryClient }).mount('#app')

startOutbox()
