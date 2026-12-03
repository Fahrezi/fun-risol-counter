import { createRouter, createWebHistory } from 'vue-router'
import OwnerGateView from '../views/OwnerGateView.vue'
import BuyerView from '../views/BuyerView.vue'
import PackagePlannerView from '../views/PackagePlannerView.vue'
import OrderView from '../views/OrderView.vue'
import HistoryView from '../views/HistoryView.vue'
import DashboardView from '../views/DashboardView.vue'
import CustomerNewView from '../views/CustomerNewView.vue'
import StockView from '../views/StockView.vue'
import OrderStatusView from '../views/OrderStatusView.vue'
import ForbiddenView from '../views/ForbiddenView.vue'
import { isLoggedIn } from '../lib/auth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: BuyerView, meta: { bare: true } },
    {
      path: '/paket',
      name: 'package-planner',
      component: PackagePlannerView,
      meta: { bare: true },
    },
    { path: '/yang-beli', redirect: '/' },
    {
      path: '/yang-punya-login-disini',
      name: 'owner-gate',
      component: OwnerGateView,
      meta: { bare: true },
    },
    { path: '/owner', name: 'order', component: OrderView, meta: { requiresOwner: true } },
    {
      path: '/owner/history',
      name: 'history',
      component: HistoryView,
      meta: { requiresOwner: true },
    },
    {
      path: '/owner/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { requiresOwner: true },
    },
    {
      path: '/owner/customers/new',
      name: 'customer-new',
      component: CustomerNewView,
      meta: { requiresOwner: true },
    },
    {
      path: '/owner/stock',
      name: 'stock',
      component: StockView,
      meta: { requiresOwner: true },
    },
    {
      path: '/owner/status',
      name: 'order-status',
      component: OrderStatusView,
      meta: { requiresOwner: true },
    },
    { path: '/forbidden', name: 'forbidden', component: ForbiddenView, meta: { bare: true } },
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.requiresOwner && !(await isLoggedIn())) {
    return '/forbidden'
  }
})

export default router
