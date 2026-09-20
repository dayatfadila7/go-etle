<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed } from "vue";
import { api } from "../api";
import LineChart from "../components/LineChart.vue";
import DonutChart from "../components/DonutChart.vue";

const tab = ref<"delivery" | "system" | "db">("delivery");
const data = ref<any>(null);
const isLoading = ref(false);
const notice = ref("");
let timer: number | undefined;

const labels: Record<string, string> = {
  time: "Waktu",
  result: "Hasil",
  id: "ID",
  plate: "Plat",
  device: "Perangkat",
  attempt: "Coba",
  violation_code: "Kode",
  capture_time_ms: "Capture(ms)",
  http_status: "HTTP",
  etle_status: "Status ETLE",
  error: "Keterangan",
  duration_ms: "Durasi(ms)",
  load1: "Load 1m",
  load5: "Load 5m",
  cpu_pct_goetle: "CPU go-etle %",
  rss_mb_goetle: "RAM go-etle (MB)",
  mem_used_pct: "RAM %",
  disk_used_pct: "Disk %",
  queue_pending: "Antrean",
  queue_failed: "Gagal",
  sent_total: "Terkirim",
  total_rows: "Total Data",
  conns: "Koneksi",
  xact_rollback: "Rollback TX",
  tup_inserted: "Insert",
  tup_updated: "Update",
  tup_deleted: "Delete",
  deadlocks: "Deadlock",
  cache_hit_pct: "Cache Hit %",
  db_size_mb: "Ukuran DB (MB)",
};

const tabs = [
  { key: "delivery" as const, label: "Log Pengiriman", icon: "fa-solid fa-paper-plane" },
  { key: "system" as const, label: "Kinerja Sistem", icon: "fa-solid fa-microchip" },
  { key: "db" as const, label: "Kinerja Database", icon: "fa-solid fa-database" },
];

// ---------- ringkasan (sumber: error TSV /monitoring) ----------

const sysRows = computed<any[]>(() => data.value?.system || []);
const dbRows = computed<any[]>(() => data.value?.db || []);
const delRows = computed<any[]>(() => data.value?.delivery || []);

function shortTime(t: string): string {
  if (!t) return "";
  const hm = t.match(/\d{1,2}:\d{2}/);
  return hm ? hm[0] : t;
}

const sysLabels = computed(() => sysRows.value.map((r) => shortTime(r.time)));
const dbLabels = computed(() => dbRows.value.map((r) => shortTime(r.time)));
const delLabels = computed(() => delRows.value.map((r) => shortTime(r.time)));

function numRows(rows: any[], key: string): number[] {
  return rows.map((r) => {
    const v = parseFloat(r?.[key]);
    return isNaN(v) ? NaN : v;
  });
}
function lastVal(rows: any[], key: string): number | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const v = parseFloat(rows[i]?.[key]);
    if (!isNaN(v)) return v;
  }
  return null;
}

const kpis = computed(() => [
  { label: "CPU go-etle", icon: "fa-microchip", color: "text-blue-400", value: lastVal(sysRows.value, "cpu_pct_goetle"), unit: "%", dec: 1 },
  { label: "RAM go-etle", icon: "fa-memory", color: "text-violet-400", value: lastVal(sysRows.value, "rss_mb_goetle"), unit: " MB", dec: 0 },
  { label: "RAM Sistem", icon: "fa-server", color: "text-emerald-400", value: lastVal(sysRows.value, "mem_used_pct"), unit: "%", dec: 1 },
  { label: "Disk", icon: "fa-hard-drive", color: "text-slate-300", value: lastVal(sysRows.value, "disk_used_pct"), unit: "%", dec: 1 },
  { label: "Beban (Load 1m)", icon: "fa-gauge-high", color: "text-amber-400", value: lastVal(sysRows.value, "load1"), unit: "", dec: 2 },
  { label: "Antrean Kirim", icon: "fa-clock", color: "text-amber-400", value: lastVal(sysRows.value, "queue_pending"), unit: "", dec: 0, warn: (v: number) => v > 0 },
  { label: "Gagal Antrean", icon: "fa-circle-xmark", color: "text-rose-400", value: lastVal(sysRows.value, "queue_failed"), unit: "", dec: 0, warn: (v: number) => v > 0 },
  { label: "Terkirim", icon: "fa-paper-plane", color: "text-emerald-400", value: lastVal(sysRows.value, "sent_total"), unit: "", dec: 0 },
  { label: "Total Data", icon: "fa-database", color: "text-slate-300", value: lastVal(sysRows.value, "total_rows"), unit: "", dec: 0 },
  { label: "Koneksi DB", icon: "fa-plug", color: "text-violet-400", value: lastVal(dbRows.value, "conns"), unit: "", dec: 0 },
  { label: "Ukuran DB", icon: "fa-floppy-disk", color: "text-blue-400", value: lastVal(dbRows.value, "db_size_mb"), unit: " MB", dec: 1 },
  { label: "Cache Hit", icon: "fa-bolt", color: "text-emerald-400", value: lastVal(dbRows.value, "cache_hit_pct"), unit: "%", dec: 1, low: (v: number) => v < 99 },
]);

function fmtKpi(v: number | null, dec = 0, unit = ""): string {
  if (v === null || v === undefined || isNaN(v)) return "—";
  return v.toFixed(dec) + unit;
}
function isWarn(k: any): boolean {
  if (k.value === null || k.value === undefined || isNaN(k.value)) return false;
  if (k.warn) return k.warn(k.value);
  if (k.low) return k.low(k.value);
  return false;
}

const cpuRamSeries = computed(() => [
  { name: "CPU go-etle (%)", color: "#3b82f6", values: numRows(sysRows.value, "cpu_pct_goetle") },
  { name: "RAM Sistem (%)", color: "#10b981", values: numRows(sysRows.value, "mem_used_pct") },
]);
const loadSeries = computed(() => [
  { name: "Load 1m", color: "#f59e0b", values: numRows(sysRows.value, "load1") },
  { name: "Load 5m", color: "#60a5fa", values: numRows(sysRows.value, "load5") },
]);
const queueSeries = computed(() => [
  { name: "Antrean", color: "#fbbf24", values: numRows(sysRows.value, "queue_pending") },
  { name: "Gagal", color: "#fb7185", values: numRows(sysRows.value, "queue_failed") },
  { name: "Terkirim", color: "#34d399", values: numRows(sysRows.value, "sent_total") },
]);
const tupSeries = computed(() => [
  { name: "Insert", color: "#34d399", values: numRows(dbRows.value, "tup_inserted") },
  { name: "Update", color: "#60a5fa", values: numRows(dbRows.value, "tup_updated") },
  { name: "Delete", color: "#fb7185", values: numRows(dbRows.value, "tup_deleted") },
]);
const cacheSeries = computed(() => [
  { name: "Cache Hit (%)", color: "#34d399", values: numRows(dbRows.value, "cache_hit_pct") },
  { name: "Ukuran DB (MB)", color: "#60a5fa", values: numRows(dbRows.value, "db_size_mb") },
]);
const connSeries = computed(() => [
  { name: "Koneksi", color: "#a78bfa", values: numRows(dbRows.value, "conns") },
]);
const durSeries = computed(() => [
  { name: "Durasi kirim (ms)", color: "#38bdf8", values: numRows(delRows.value, "duration_ms") },
]);

const resultMeta: Record<string, { label: string; color: string }> = {
  sent: { label: "Terkirim", color: "#10b981" },
  failed: { label: "Gagal", color: "#f43f5e" },
  expired: { label: "Kadaluarsa", color: "#f59e0b" },
  skipped: { label: "Dilewati", color: "#a78bfa" },
  other: { label: "Lainnya", color: "#94a3b8" },
};

const deliverySegments = computed(() => {
  const counts: Record<string, number> = {};
  for (const r of delRows.value) {
    const raw = r.result || "other";
    const key = raw.startsWith("skipped") ? "skipped" : resultMeta[raw] ? raw : "other";
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts).map(([k, v]) => ({
    label: resultMeta[k]?.label || k,
    value: v,
    color: resultMeta[k]?.color || "#94a3b8",
  }));
});

const deliveryTotals = computed(() => ({
  total: delRows.value.length,
  sent: delRows.value.filter((r) => r.result === "sent").length,
  failed: delRows.value.filter((r) => r.result === "failed").length,
}));

const successRate = computed(() => {
  if (!deliveryTotals.value.total) return null;
  return Math.round((deliveryTotals.value.sent / deliveryTotals.value.total) * 100);
});

// ---------- tabel detail ----------

function colHeader(k: string): string {
  return labels[k] || k;
}

function displayVal(row: any, k: string): string {
  const v = row[k];
  if (v === undefined || v === null || v === "") return "—";
  if (k === "capture_time_ms" && v !== "—" && v !== "0") {
    const d = new Date(Number(v));
    if (!isNaN(d.getTime())) {
      return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    }
  }
  return v;
}

function rowsFor(list: any[]): any[] {
  return (list || []).slice().reverse();
}

function resultBadgeClass(r: string): string {
  switch (r) {
    case "sent":
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
    case "failed":
      return "bg-rose-500/10 text-rose-400 border-rose-500/30";
    case "expired":
    case "skipped_unknown":
      return "bg-amber-500/10 text-amber-400 border-amber-500/30";
    default:
      return "bg-slate-500/10 text-slate-400 border-slate-500/30";
  }
}

function currentList(): any[] {
  if (tab.value === "delivery") return rowsFor(delRows.value);
  if (tab.value === "system") return rowsFor(sysRows.value);
  return rowsFor(dbRows.value);
}

function currentKeys(): string[] {
  const list = currentList();
  return list.length ? Object.keys(list[0]) : [];
}

function fileOf(): string {
  if (tab.value === "delivery") return data.value?.delivery_file || "";
  if (tab.value === "system") return data.value?.system_file || "";
  return data.value?.db_file || "";
}

// ---------- muat / refresh ----------

async function load() {
  isLoading.value = true;
  try {
    data.value = await api.monitoring();
    notice.value = "";
  } catch (e: any) {
    notice.value = "Gagal memuat monitoring: " + e.message;
  } finally {
    isLoading.value = false;
  }
}

onMounted(() => {
  load();
  timer = window.setInterval(load, 60000);
});
onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-bold text-white flex items-center gap-2">
          <i class="fa-solid fa-chart-pie text-blue-400"></i>
          Ringkasan Monitoring Kinerja
        </h2>
        <p class="text-[11px] text-slate-500">Rekap performa sistem, database, dan pengiriman ke ETLE (update tiap 5 menit via cron).</p>
      </div>
      <button
        type="button"
        @click="load"
        :disabled="isLoading"
        class="px-3 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
      >
        <i :class="isLoading ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-rotate'" class="text-xs"></i>
        <span>{{ isLoading ? "Muat..." : "Segarkan (60 dtk)" }}</span>
      </button>
    </div>

    <p v-if="notice" class="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">{{ notice }}</p>

    <!-- KPI Cards -->
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
      <div
        v-for="k in kpis"
        :key="k.label"
        class="bg-slate-900 border border-slate-800 rounded-xl p-3.5"
        :class="isWarn(k) && '!border-amber-500/40 !bg-amber-950/20'"
      >
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[10px] font-medium uppercase tracking-wider text-slate-400">{{ k.label }}</span>
          <i :class="[k.icon, 'text-xs', isWarn(k) ? 'text-amber-400' : k.color]"></i>
        </div>
        <div class="text-lg font-bold text-white font-mono leading-none">
          {{ fmtKpi(k.value, k.dec, k.unit) }}
        </div>
      </div>
    </div>

    <!-- Chart: Karakteristik Sistem -->
    <div class="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">CPU &amp; RAM Sistem</h3>
          <p class="text-[10px] text-slate-500">Pemakaian sumber daya go-etle vs server</p>
        </div>
        <LineChart :series="cpuRamSeries" :labels="sysLabels" unit="%" :precision="1" />
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Beban Server (Load Average)</h3>
          <p class="text-[10px] text-slate-500">Load 1 &amp; 5 menit terakhir</p>
        </div>
        <LineChart :series="loadSeries" :labels="sysLabels" :precision="2" />
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 lg:col-span-2 2xl:col-span-1">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Antrean &amp; Pengiriman</h3>
          <p class="text-[10px] text-slate-500">Banyak data di antrean, gagal, dan terkirim</p>
        </div>
        <LineChart :series="queueSeries" :labels="sysLabels" />
      </div>
    </div>

    <!-- Chart: Kinerja Database -->
    <div class="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Aktivitas Tulis Database</h3>
          <p class="text-[10px] text-slate-500">Insert / update / delete tuple</p>
        </div>
        <LineChart :series="tupSeries" :labels="dbLabels" />
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Cache Hit &amp; Ukuran DB</h3>
          <p class="text-[10px] text-slate-500">Efisiensi buffer cache dan pertumbuhan DB</p>
        </div>
        <LineChart :series="cacheSeries" :labels="dbLabels" :precision="1" />
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Koneksi Aktif</h3>
          <p class="text-[10px] text-slate-500">Jumlah sesi PostgreSQL (pg_stat_activity)</p>
        </div>
        <LineChart :series="connSeries" :labels="dbLabels" />
      </div>
    </div>

    <!-- Ringkasan Pengiriman -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <h3 class="text-xs font-semibold text-white">Hasil Pengiriman ke ETLE</h3>
            <p class="text-[10px] text-slate-500">Distribusi status pada log pengiriman</p>
          </div>
          <span
            v-if="successRate !== null"
            class="text-[11px] font-mono px-2 py-0.5 rounded border"
            :class="successRate >= 90
              ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
              : 'text-amber-400 bg-amber-950/40 border-amber-800/40'"
          >
            Sukses {{ successRate }}%
          </span>
        </div>
        <DonutChart :segments="deliverySegments" center-label="upaya kirim" />
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div class="mb-2">
          <h3 class="text-xs font-semibold text-white">Tren Durasi Kirim</h3>
          <p class="text-[10px] text-slate-500">Latensi satu upaya pengiriman ke API ETLE (ms)</p>
        </div>
        <LineChart :series="durSeries" :labels="delLabels" unit=" ms" />
      </div>
    </div>

    <!-- Tabel Detail -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      <div class="border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs">
          <button
            v-for="t in tabs"
            :key="t.key"
            type="button"
            @click="tab = t.key"
            class="px-3 py-1.5 rounded flex items-center gap-1.5 font-medium transition cursor-pointer"
            :class="
              tab === t.key
                ? 'bg-blue-600 text-white shadow-xs font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            "
          >
            <i :class="[t.icon, 'text-xs']"></i>
            <span>{{ t.label }}</span>
          </button>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-[10px] text-slate-500 font-mono truncate max-w-[46%]" :title="fileOf()">{{ fileOf() }}</span>
          <span v-if="currentList().length" class="text-[10px] text-slate-500 font-mono">{{ currentList().length }} baris</span>
        </div>
      </div>

      <div class="overflow-x-auto max-h-[520px] overflow-y-auto">
        <table class="w-full text-left text-xs border-collapse min-w-[820px]">
          <thead class="sticky top-0 bg-slate-950 z-10">
            <tr class="text-slate-400">
              <th
                v-for="k in currentKeys()"
                :key="k"
                class="px-3 py-2 font-semibold whitespace-nowrap text-[11px] uppercase tracking-wide border-b border-slate-800"
              >
                {{ colHeader(k) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!currentList().length" class="text-center text-slate-500">
              <td :colspan="Math.max(1, currentKeys().length)" class="px-3 py-10">
                <i class="fa-solid fa-hourglass-half mr-2"></i>
                Belum ada baris data{{ tab === "delivery" ? " — log pengisian terisi otomatis saat data terkirim" : "" }}.
              </td>
            </tr>
            <tr
              v-for="(row, i) in currentList()"
              :key="tab + '-' + i"
              class="border-b border-slate-800/70 hover:bg-slate-800/40"
            >
              <td
                v-for="k in currentKeys()"
                :key="k"
                class="px-3 py-2 whitespace-nowrap text-slate-300 font-mono align-top"
              >
                <span
                  v-if="k === 'result'"
                  class="px-2 py-0.5 rounded-full border text-[10px] font-semibold inline-block"
                  :class="resultBadgeClass(row[k])"
                >
                  {{ displayVal(row, k) }}
                </span>
                <template v-else-if="k === 'error'">
                  <span class="text-rose-300/90">{{ displayVal(row, k) }}</span>
                </template>
                <template v-else>{{ displayVal(row, k) }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>