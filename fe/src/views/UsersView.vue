<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { api } from "../api";

const users = ref<any[]>([]);
const clients = ref<any[]>([]);
const isLoading = ref(false);
const notice = ref("");
const noticeType = ref<"success" | "error">("success");

const isCreating = ref(false);
const showForm = ref(false);
const form = ref({ username: "", email: "", name: "", role: "operator", client_id: 0 });

// satu tempat menampilkan kredensial sekali pakai (saat buat & saat reset password)
const credDialog = ref<{ title: string; username: string; email: string; password: string } | null>(null);
const showCredPassword = ref(false);

const confirmAction = ref<{ title: string; message: string; confirmText: string; onConfirm: () => Promise<void> | void } | null>(null);
const isConfirming = ref(false);

const busyId = ref<number | null>(null);

function setNotice(text: string, type: "success" | "error" = "success") {
  notice.value = text;
  noticeType.value = type;
  if (type === "success") {
    setTimeout(() => {
      if (notice.value === text) notice.value = "";
    }, 8000);
  }
}

const nonAdminCount = computed(() => users.value.filter((u) => u.role !== "admin").length);
const activeClients = computed(() => clients.value.filter((c: any) => c.is_active !== false));

async function loadUsers() {
  isLoading.value = true;
  try {
    users.value = await api.users();
  } catch (e: any) {
    setNotice("Gagal memuat daftar pengguna: " + e.message, "error");
  } finally {
    isLoading.value = false;
  }
}

async function loadClients() {
  try {
    clients.value = await api.clients();
  } catch {
    clients.value = [];
  }
}

function roleLabel(role: string) {
  return role === "admin" ? "Administrator" : role === "client" ? "Client" : "Operator";
}

function canManage(u: any) {
  return u && u.role !== "admin";
}

async function submitCreateUser() {
  if (!form.value.username || !form.value.email) return;
  if (form.value.role === "client" && !form.value.client_id) {
    setNotice("Pilih klien terlebih dahulu untuk role client", "error");
    return;
  }
  isCreating.value = true;
  try {
    const res = await api.createUser({ ...form.value });
    credDialog.value = {
      title: form.value.role === "client" ? "Akun Client Berhasil Dibuat" : "Akun Operator Berhasil Dibuat",
      username: res.username,
      email: res.email,
      password: res.password,
    };
    showCredPassword.value = false;
    showForm.value = false;
    form.value = { username: "", email: "", name: "", role: "operator", client_id: 0 };
    setNotice(`Akun ${roleLabel(res.role || "operator")} "${res.username}" berhasil dibuat`, "success");
    loadUsers();
  } catch (e: any) {
    setNotice("Gagal membuat pengguna: " + e.message, "error");
  } finally {
    isCreating.value = false;
  }
}

function requestResetPassword(u: any) {
  confirmAction.value = {
    title: "Reset Password Operator",
    message: `Generate password baru otomatis untuk "${u.username}" (${u.email})? Password lama tidak bisa dipakai lagi.`,
    confirmText: "Reset & Generate",
    onConfirm: async () => {
      const res = await api.resetUserPassword(u.id);
      credDialog.value = {
        title: "Password Baru (simpan — hanya ditampilkan sekali)",
        username: res.username,
        email: res.email,
        password: res.password,
      };
      showCredPassword.value = false;
      setNotice("Password berhasil digenerate ulang", "success");
    },
  };
}

function requestToggleStatus(u: any) {
  const toActive = !u.is_active;
  confirmAction.value = {
    title: toActive ? "Aktifkan Operator" : "Nonaktifkan Operator",
    message: toActive
      ? `Aktifkan kembali "${u.username}"? Ia bisa login lagi dengan password yang ada.`
      : `Nonaktifkan "${u.username}"? Akun langsung dikunci: sesi dicabut & login ditolak sampai diaktifkan lagi.`,
    confirmText: toActive ? "Ya, Aktifkan" : "Ya, Nonaktifkan",
    onConfirm: async () => {
      await api.toggleUserStatus(u.id, toActive);
      setNotice(`Operator "${u.username}" ${toActive ? "diaktifkan" : "dinonaktifkan"}`, "success");
      loadUsers();
    },
  };
}

function requestDeleteUser(u: any) {
  confirmAction.value = {
    title: "Hapus Operator",
    message: `Hapus permanen akun "${u.username}" (${u.email})? Semua sesi & akses login dihapus dan tidak bisa dikembalikan.`,
    confirmText: "Ya, Hapus",
    onConfirm: async () => {
      await api.deleteUser(u.id);
      setNotice(`Operator "${u.username}" berhasil dihapus`, "success");
      loadUsers();
    },
  };
}

async function runConfirm() {
  if (!confirmAction.value) return;
  isConfirming.value = true;
  try {
    await confirmAction.value.onConfirm();
  } catch (e: any) {
    setNotice(e?.message || "Gagal menjalankan aksi", "error");
  } finally {
    isConfirming.value = false;
    confirmAction.value = null;
  }
}

async function copyPassword() {
  if (!credDialog.value?.password) return;
  try {
    await navigator.clipboard.writeText(credDialog.value.password);
    setNotice("Password berhasil disalin ke clipboard", "success");
  } catch {
    setNotice("Gagal menyalin password", "error");
  }
}

onMounted(() => {
  loadUsers();
  loadClients();
});
</script>

<template>
  <div class="space-y-6 max-w-7xl mx-auto">
    <!-- Header with Action -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-white tracking-wide">Manajemen Pengguna</h2>
        <p class="text-xs text-slate-400">
          {{ nonAdminCount }} operator/client terdaftar — buat, reset password, aktif/nonaktifkan, hingga hapus
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <button
          v-if="!showForm"
          @click="showForm = true"
          class="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-2 px-3.5 rounded-lg transition flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <i class="fa-solid fa-user-plus"></i>
          <span>Buat Pengguna</span>
        </button>
        <button
          @click="loadUsers"
          class="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 text-xs p-2 rounded-lg transition cursor-pointer shadow-2xs flex items-center justify-center"
          title="Segarkan Data"
        >
          <i class="fa-solid fa-rotate"></i>
        </button>
      </div>
    </div>

    <!-- Feedback Notice -->
    <div
      v-if="notice"
      :class="[
        noticeType === 'success' ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' :
        'bg-rose-950/60 border-rose-800 text-rose-300'
      ]"
      class="p-3 border rounded-lg text-xs flex items-center justify-between"
    >
      <div class="flex items-center gap-2">
        <i :class="['fa-solid', noticeType === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-rose-400']"></i>
        <span>{{ notice }}</span>
      </div>
      <button @click="notice = ''" class="text-slate-400 hover:text-white cursor-pointer">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>

    <!-- Form Buat Pengguna -->
    <div v-if="showForm" class="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-4">
      <div class="flex items-center gap-2 pb-2 border-b border-slate-800 text-xs font-semibold text-white">
        <i class="fa-solid fa-user-plus text-blue-400"></i>
        <span>Akun Pengguna Baru — Operator (read-only) atau Client (hanya data miliknya sendiri)</span>
      </div>

      <form @submit.prevent="submitCreateUser" class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label class="block text-xs font-medium text-slate-300 mb-1">Username *</label>
          <input
            v-model="form.username"
            placeholder="cth: operator1"
            required
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-300 mb-1">Email Login *</label>
          <input
            v-model="form.email"
            type="email"
            placeholder="operator@etle.local"
            required
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-300 mb-1">Nama Lengkap</label>
          <input
            v-model="form.name"
            placeholder="cth: Briptu Operator SATRIA"
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-300 mb-1">Role *</label>
          <select
            v-model="form.role"
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-blue-500"
          >
            <option value="operator">Operator</option>
            <option value="client">Client (data sendiri saja)</option>
          </select>
        </div>
        <div v-if="form.role === 'client'">
          <label class="block text-xs font-medium text-slate-300 mb-1">Klien *</label>
          <select
            v-model.number="form.client_id"
            required
            class="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-blue-500"
          >
            <option :value="0" disabled>Pilih klien…</option>
            <option v-for="cl in activeClients" :key="cl.id" :value="cl.id">{{ cl.name }}</option>
          </select>
        </div>

        <div class="md:col-span-3 flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            @click="showForm = false"
            class="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 text-xs py-2 px-4 rounded-lg transition cursor-pointer font-medium"
          >
            Batal
          </button>
          <button
            type="submit"
            :disabled="isCreating"
            class="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-2 px-5 rounded-lg transition flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
          >
            <i v-if="isCreating" class="fa-solid fa-circle-notch fa-spin"></i>
            <i v-else class="fa-solid fa-user-plus"></i>
            <span>{{ isCreating ? "Membuat..." : "Buat Akun" }}</span>
          </button>
        </div>
      </form>
    </div>

    <!-- Dialog kredensial: hanya ditampilkan sekali (buat / reset password) -->
    <div v-if="credDialog" class="bg-slate-900 border-2 border-emerald-700/60 rounded-xl p-5 space-y-3">
      <div class="flex items-center gap-2 text-xs font-semibold text-emerald-300">
        <i class="fa-solid fa-circle-check"></i>
        <span>{{ credDialog.title }} — simpan password ini (hanya ditampilkan sekali)</span>
      </div>
      <div class="flex items-center justify-center gap-3 p-4 rounded-lg bg-slate-950 border border-slate-800">
        <button
          @click="showCredPassword = !showCredPassword"
          class="font-mono text-lg font-bold text-white tracking-wider select-all cursor-pointer bg-transparent border-none"
          :title="showCredPassword ? 'Sembunyikan password' : 'Lihat password'"
        >
          {{ showCredPassword ? credDialog.password : "••••••••••••" }}
        </button>
        <button
          @click="copyPassword"
          class="bg-white hover:bg-slate-100 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 text-xs px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
          title="Salin Password"
        >
          <i class="fa-solid fa-copy text-[11px]"></i>
          <span>Salin</span>
        </button>
      </div>
      <div class="flex items-center gap-2 text-[11px] text-amber-400 break-all">
        <i class="fa-solid fa-triangle-exclamation shrink-0"></i>
        <span>Serahkan password ini langsung ke operator bersangkutan. Akun login email: {{ credDialog.email }}</span>
      </div>
      <div class="flex justify-end">
        <button
          @click="credDialog = null; showCredPassword = false"
          class="bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 text-xs py-1.5 px-3 rounded-lg transition cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </div>

    <!-- Table Card -->
    <div class="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-950/70 text-slate-400 border-b border-slate-800 font-medium">
            <tr>
              <th class="py-3 px-4">ID</th>
              <th class="py-3 px-4">Username</th>
              <th class="py-3 px-4">Nama</th>
              <th class="py-3 px-4">Email</th>
              <th class="py-3 px-4">Role</th>
              <th class="py-3 px-4">Klien</th>
              <th class="py-3 px-4">Status</th>
              <th class="py-3 px-4">Dibuat</th>
              <th class="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800/60">
            <tr v-if="users.length === 0 && !isLoading">
              <td colspan="9" class="py-10 text-center text-slate-500 italic">
                Belum ada pengguna terdaftar
              </td>
            </tr>
            <tr v-for="u in users" :key="u.id" class="hover:bg-slate-800/40 transition">
              <td class="py-3 px-4 font-mono text-slate-400">#{{ u.id }}</td>
              <td class="py-3 px-4 font-mono font-semibold text-white">{{ u.username }}</td>
              <td class="py-3 px-4 text-slate-200">{{ u.name || "—" }}</td>
              <td class="py-3 px-4 text-slate-300 font-mono">{{ u.email || "—" }}</td>
              <td class="py-3 px-4">
                <span
                  class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold border"
                  :class="u.role === 'admin'
                    ? 'bg-blue-950/40 text-blue-300 border-blue-800/40'
                    : u.role === 'client'
                    ? 'bg-amber-950/40 text-amber-300 border-amber-800/40'
                    : 'bg-emerald-950/40 text-emerald-300 border-emerald-800/40'"
                >
                  <i :class="['fa-solid', u.role === 'admin' ? 'fa-user-shield' : u.role === 'client' ? 'fa-building' : 'fa-user-check']"></i>
                  {{ roleLabel(u.role) }}
                </span>
              </td>
              <td class="py-3 px-4 text-slate-300">{{ u.role === "client" ? (u.client_name || "—") : "—" }}</td>
              <td class="py-3 px-4">
                <span
                  class="inline-flex items-center gap-1.5 text-[11px] font-semibold"
                  :class="u.is_active ? 'text-emerald-400' : 'text-rose-400'"
                >
                  <span class="w-1.5 h-1.5 rounded-full" :class="u.is_active ? 'bg-emerald-400' : 'bg-rose-400'"></span>
                  {{ u.is_active ? "Aktif" : "Nonaktif" }}
                </span>
              </td>
              <td class="py-3 px-4 text-slate-400 font-mono text-[11px]">
                {{ new Date(u.created_at).toLocaleString() }}
              </td>
              <td class="py-3 px-4 text-right">
                <div v-if="canManage(u)" class="flex items-center justify-end gap-1.5">
                  <!-- Reset Password -->
                  <button
                    @click="requestResetPassword(u)"
                    class="bg-white hover:bg-amber-50 text-amber-600 border border-slate-300 hover:border-amber-400 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-amber-400 dark:border-slate-700 text-xs px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                    title="Generate password baru (otomatis, human-readable)"
                  >
                    <i class="fa-solid fa-key text-[11px]"></i>
                    <span>Reset Pass</span>
                  </button>

                  <!-- Aktifkan / Nonaktifkan -->
                  <button
                    @click="requestToggleStatus(u)"
                    class="bg-white hover:bg-blue-50 text-blue-600 border border-slate-300 hover:border-blue-400 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-blue-400 dark:border-slate-700 text-xs px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                    :title="u.is_active ? 'Nonaktifkan (kunci login & cabut sesi)' : 'Aktifkan kembali'"
                  >
                    <i :class="['fa-solid text-[11px]', u.is_active ? 'fa-ban' : 'fa-circle-check']"></i>
                    <span>{{ u.is_active ? "Nonaktifkan" : "Aktifkan" }}</span>
                  </button>

                  <!-- Hapus -->
                  <button
                    @click="requestDeleteUser(u)"
                    class="bg-white hover:bg-rose-50 text-rose-600 border border-slate-300 hover:border-rose-400 dark:bg-slate-800 dark:hover:bg-rose-950/60 dark:text-rose-400 dark:border-slate-700 text-xs px-2 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                    title="Hapus operator permanen"
                  >
                    <i class="fa-solid fa-trash-can text-[11px]"></i>
                  </button>
                </div>
                <span v-else class="text-[10px] text-slate-500 italic">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Konfirmasi aksi (reset / status / hapus) -->
    <Teleport v-if="confirmAction" to="body">
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div class="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 shadow-xl">
          <div class="flex items-center gap-2.5 text-slate-100 font-semibold text-sm">
            <i class="fa-solid fa-circle-question text-amber-400"></i>
            <span>{{ confirmAction.title }}</span>
          </div>
          <p class="text-xs text-slate-300 leading-relaxed">{{ confirmAction.message }}</p>
          <div class="flex justify-end gap-2.5 pt-1">
            <button
              @click="confirmAction = null"
              class="bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 text-xs py-2 px-4 rounded-lg transition cursor-pointer font-medium"
            >
              Batal
            </button>
            <button
              :disabled="isConfirming"
              @click="runConfirm"
              class="bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold py-2 px-4 rounded-lg transition flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <i v-if="isConfirming" class="fa-solid fa-circle-notch fa-spin"></i>
              <span>{{ confirmAction.confirmText }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>