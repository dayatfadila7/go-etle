<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { useRouter } from "vue-router";
import { api } from "../api";
import { checkAuth } from "../router";

const router = useRouter();

function goDetail(id: number) {
  router.push(`/violations/${id}`);
}

const violations = ref<any[]>([]);
const statusFilter = ref("");
const searchPlate = ref("");
const isLoading = ref(false);
const isSending = ref(false);
const sendingId = ref<number | null>(null);
const isAdmin = ref(false);
const notice = ref("");
const noticeType = ref<"success" | "error">("error");

function setNotice(text: string, type: "success" | "error" = "error") {
  notice.value = text;
  noticeType.value = type;
  if (type === "success") {
    setTimeout(() => {
      if (notice.value === text) notice.value = "";
    }, 8000);
  }
}

const page = ref(1);
const perPage = 20;
const totalItems = ref(0);

const totalPages = computed(() => Math.max(1, Math.ceil(totalItems.value / perPage)));

const filteredViolations = computed(() => {
  const q = searchPlate.value.trim().toUpperCase();
  if (!q) return violations.value;
  return violations.value.filter((v) => v.plate && v.plate.toUpperCase().includes(q));
});

function fmtDT(v: any): string {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

async function loadViolations() {
  isLoading.value = true;
  try {
    const res = await api.violations(statusFilter.value, page.value, perPage);
    violations.value = res.items || [];
    totalItems.value = res.total || 0;
    notice.value = "";
  } catch (e: any) {
    notice.value = "Gagal memuat data pelanggaran: " + e.message;
  } finally {
    isLoading.value = false;
  }
}

function changeStatus() {
  page.value = 1;
  loadViolations();
}

async function handleSendPending() {
  isSending.value = true;
  try {
    const res = await api.sendPending(500);
    setNotice(
      `Pengiriman selesai: ${res.sent} terkirim, ${res.failed} gagal, ${res.retry} akan dicoba ulang, ${res.skipped} dilewati (${res.batches} batch).`,
      "success"
    );
    await loadViolations();
  } catch (e: any) {
    setNotice("Gagal mengirim antrean: " + e.message, "error");
  } finally {
    isSending.value = false;
  }
}

async function handleSendOne(v: any) {
  sendingId.value = v.id;
  try {
    const res = await api.sendViolation(v.id);
    setNotice(`Pelanggaran #${v.id} berhasil dikirim ke Polantas.`, "success");
    await loadViolations();
  } catch (e: any) {
    setNotice(`Gagal mengirim pelanggaran #${v.id}: ` + e.message, "error");
  } finally {
    sendingId.value = null;
  }
}

function prevPage() {
  if (page.value > 1) {
    page.value--;
    loadViolations();
  }
}

function nextPage() {
  if (page.value < totalPages.value) {
    page.value++;
    loadViolations();
  }
}

onMounted(async () => {
  const session = await checkAuth();
  isAdmin.value = session?.role === "admin";
  loadViolations();
});
</script>

<template>
  <div class="space-y-6 max-w-7xl mx-auto">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-white tracking-wide">Data Pelanggaran (Violations)</h2>
        <p class="text-xs text-slate-400">Antrean rekaman pelanggaran kendaraan dan status pengiriman ke Korlantas Polri</p>
      </div>

      <div class="flex items-center gap-2.5 self-start sm:self-auto">
        <button
          v-if="isAdmin"
          @click="handleSendPending"
          :disabled="isSending"
          class="bg-blue-600 hover:bg-blue-500 text-white text-xs py-2 px-3.5 rounded-lg transition flex items-center gap-2 cursor-pointer shadow-sm font-semibold disabled:opacity-50"
          title="Kirim semua antrean pending ke Polantas sekarang"
        >
          <i :class="['fa-solid', isSending ? 'fa-circle-notch fa-spin' : 'fa-paper-plane']"></i>
          <span>{{ isSending ? "Mengirim..." : "Kirim Antrean ke Polantas" }}</span>
        </button>

        <button
          @click="loadViolations"
          class="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 text-xs py-2 px-3.5 rounded-lg transition flex items-center gap-2 cursor-pointer shadow-2xs font-medium"
          title="Segarkan Data"
        >
          <i :class="['fa-solid fa-rotate', isLoading ? 'fa-spin' : '']"></i>
          <span>Segarkan</span>
        </button>
      </div>
    </div>

    <!-- Alert -->
    <div
      v-if="notice"
      :class="[
        noticeType === 'success' ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' :
        'bg-rose-950/60 border-rose-800 text-rose-300'
      ]"
      class="p-3 border rounded text-xs flex items-center justify-between"
    >
      <div class="flex items-center gap-2">
        <i :class="['fa-solid', noticeType === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-rose-400']"></i>
        <span>{{ notice }}</span>
      </div>
      <button @click="notice = ''" class="text-slate-400 hover:text-white">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>

    <!-- Filter Bar -->
    <div class="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <!-- Search Plate -->
        <div class="relative w-56">
          <span class="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500 text-xs">
            <i class="fa-solid fa-magnifying-glass"></i>
          </span>
          <input
            v-model="searchPlate"
            placeholder="Cari Plat Nomor..."
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs pl-8 pr-3 py-2 rounded focus:outline-none focus:border-blue-500 uppercase"
          />
        </div>

        <!-- Filter Status Dropdown -->
        <div class="flex items-center gap-2 text-xs text-slate-300">
          <span>Status:</span>
          <select
            v-model="statusFilter"
            @change="changeStatus"
            class="bg-slate-950 border border-slate-800 text-slate-200 text-xs px-3 py-2 rounded focus:outline-none focus:border-blue-500"
          >
            <option value="">Semua Status</option>
            <option value="pending">Pending (Antrean)</option>
            <option value="processing">Processing (Sedang Dikirim)</option>
            <option value="sent">Sent (Terkirim Sukses)</option>
            <option value="failed">Failed (Gagal)</option>
          </select>
        </div>
      </div>

      <div class="text-xs text-slate-400 font-medium">
        Total: <span class="font-bold text-white font-mono">{{ totalItems }}</span> data
      </div>
    </div>

    <!-- Table Card -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-950/70 text-slate-400 border-b border-slate-800 font-medium">
            <tr>
              <th class="py-3 px-4">ID</th>
              <th class="py-3 px-4">Plat Nomor</th>
              <th class="py-3 px-4">Perangkat Kamera</th>
              <th class="py-3 px-4">Kode & Pelanggaran</th>
              <th class="py-3 px-4">Waktu Capture</th>
              <th class="py-3 px-4">Waktu Terkirim</th>
              <th class="py-3 px-4">Status Pengiriman</th>
              <th class="py-3 px-4">Respons ETLE</th>
              <th class="py-3 px-4 text-right">Percobaan</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800/60">
            <tr v-if="filteredViolations.length === 0 && !isLoading">
              <td colspan="9" class="py-10 text-center text-slate-500 italic">
                Belum ada data pelanggaran untuk filter ini
              </td>
            </tr>
            <tr v-for="v in filteredViolations" :key="v.id" @click="goDetail(v.id)" title="Klik untuk lihat detail" class="hover:bg-slate-800/40 transition cursor-pointer">
              <td class="py-3 px-4 font-mono text-slate-400">#{{ v.id }}</td>
              <td class="py-3 px-4">
                <span class="font-mono font-bold text-white text-sm tracking-wider">{{ v.plate }}</span>
                <span class="text-slate-500 text-[10px] block mt-0.5">
                  <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Detail
                </span>
              </td>
              <td class="py-3 px-4 text-slate-300 font-mono">{{ v.device_name || "—" }}</td>
              <td class="py-3 px-4">
                <span class="font-mono font-semibold text-blue-400 block">{{ v.violation_code }}</span>
                <span class="text-slate-400 text-[11px] block truncate max-w-[220px]">{{ v.violation_name || "—" }}</span>
              </td>
              <td class="py-3 px-4 whitespace-nowrap text-slate-300">{{ fmtDT(v.capture_time) }}</td>
              <td class="py-3 px-4 whitespace-nowrap text-slate-300">{{ fmtDT(v.sent_at) }}</td>
              <td class="py-3 px-4 whitespace-nowrap">
                <span
                  :class="[
                    v.status === 'sent' ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40' :
                    v.status === 'pending' ? 'bg-amber-950/40 text-amber-400 border-amber-800/40' :
                    v.status === 'processing' ? 'bg-blue-950/40 text-blue-400 border-blue-800/40' :
                    'bg-rose-950/40 text-rose-400 border-rose-800/40'
                  ]"
                  class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold border"
                >
                  <i
                    :class="[
                      v.status === 'sent' ? 'fa-solid fa-circle-check text-[10px]' :
                      v.status === 'pending' ? 'fa-solid fa-clock text-[10px]' :
                      v.status === 'processing' ? 'fa-solid fa-arrows-rotate fa-spin text-[10px]' :
                      'fa-solid fa-circle-xmark text-[10px]'
                    ]"
                  ></i>
                  <span class="capitalize">{{ v.status }}</span>
                </span>
                <button
                  v-if="v.status === 'failed' && isAdmin"
                  @click.stop="handleSendOne(v)"
                  :disabled="sendingId === v.id"
                  class="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border border-blue-800/40 text-blue-400 bg-blue-950/40 hover:bg-blue-900/40 transition cursor-pointer disabled:opacity-50"
                  title="Kirim ulang pelanggaran ini ke Polantas"
                >
                  <i :class="['fa-solid', sendingId === v.id ? 'fa-circle-notch fa-spin' : 'fa-paper-plane']"></i>
                  <span>Kirim</span>
                </button>
              </td>
              <td class="py-3 px-4 font-mono text-slate-400">
                <span v-if="v.response_status" class="bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                  HTTP {{ v.response_status }}
                </span>
                <span v-else class="text-slate-600">—</span>
              </td>
              <td class="py-3 px-4 text-right font-mono text-slate-400">{{ v.attempts }}x</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Pagination -->
      <div class="flex items-center justify-between px-4 py-3 border-t border-slate-800">
        <div class="text-xs text-slate-400">
          Hal <span class="font-mono text-white">{{ page }}</span> dari
          <span class="font-mono text-white">{{ totalPages }}</span>
        </div>
        <div class="flex items-center gap-2">
          <button
            @click="prevPage"
            :disabled="page <= 1"
            class="px-3 py-1.5 rounded text-xs font-medium border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
          >
            <i class="fa-solid fa-chevron-left mr-1"></i>Sebelumnya
          </button>
          <button
            @click="nextPage"
            :disabled="page >= totalPages"
            class="px-3 py-1.5 rounded text-xs font-medium border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
          >
            Berikutnya<i class="fa-solid fa-chevron-right ml-1"></i>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>