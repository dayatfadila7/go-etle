import { createRouter, createWebHistory } from "vue-router";
import { getSession } from "../auth";

import AppLayout from "../layouts/AppLayout.vue";
import LoginView from "../views/LoginView.vue";
import DashboardView from "../views/DashboardView.vue";
import ClientsView from "../views/ClientsView.vue";
import MasterView from "../views/MasterView.vue";
import CamerasView from "../views/CamerasView.vue";
import ViolationsView from "../views/ViolationsView.vue";
import ViolationDetailView from "../views/ViolationDetailView.vue";
import MonitoringView from "../views/MonitoringView.vue";
import UsersView from "../views/UsersView.vue";

const routes = [
  {
    path: "/login",
    name: "login",
    component: LoginView,
    meta: { guestOnly: true },
  },
  {
    path: "/",
    component: AppLayout,
    meta: { requiresAuth: true },
    children: [
      {
        path: "",
        redirect: "/dashboard",
      },
      {
        path: "dashboard",
        name: "dashboard",
        component: DashboardView,
      },
      {
        path: "clients",
        name: "clients",
        component: ClientsView,
        meta: { roles: ["admin", "operator"] },
      },
      {
        path: "master-pelanggaran",
        name: "master-pelanggaran",
        component: MasterView,
        meta: { roles: ["admin", "operator"] },
      },
      {
        path: "cameras",
        name: "cameras",
        component: CamerasView,
      },
      {
        path: "violations",
        name: "violations",
        component: ViolationsView,
      },
      {
        path: "violations/:id",
        name: "violation-detail",
        component: ViolationDetailView,
      },
      {
        path: "monitoring",
        name: "monitoring",
        component: MonitoringView,
        meta: { roles: ["admin", "operator"] },
      },
      {
        path: "users",
        name: "users",
        component: UsersView,
        meta: { requiresAuth: true, roles: ["admin"] },
      },
    ],
  },
  {
    path: "/:pathMatch(.*)*",
    redirect: "/dashboard",
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});

let cachedSession: any = null;
let lastCheck = 0;

export async function checkAuth() {
  const now = Date.now();
  if (cachedSession && now - lastCheck < 30000) {
    return cachedSession;
  }
  try {
    const res: any = await getSession();
    const data = res?.data || res;
    if (data?.session && data?.user) {
      cachedSession = data;
      // role diambil dari BFF (/api/me) untuk gating UI (badge, tombol, route)
      try {
        const me = await fetch("/api/me").then((r) => r.json()).catch(() => null);
        cachedSession.role = me?.role || "operator";
      } catch {
        cachedSession.role = "operator";
      }
      lastCheck = now;
      return cachedSession;
    }
  } catch {
    // ignore
  }
  cachedSession = null;
  return null;
}

export function clearCachedSession() {
  cachedSession = null;
  lastCheck = 0;
}

router.beforeEach(async (to, _from, next) => {
  const session = await checkAuth();
  if (to.meta.requiresAuth && !session) {
    return next({ path: "/login", query: { redirect: to.fullPath } });
  }
  if (to.meta.guestOnly && session) {
    return next({ path: "/dashboard" });
  }
  const roles = to.meta.roles as string[] | undefined;
  if (roles?.length && !roles.includes(session?.role || "")) {
    return next({ path: "/dashboard" });
  }
  next();
});
