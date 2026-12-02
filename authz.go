package main

import (
	"net/http"
	"strconv"
	"strings"
)

// Role yang disync dengan tabel `roles` (schema.sql).
const (
	RoleAdmin    = "admin"
	RoleOperator = "operator"
	RoleClient   = "client"
)

// roleSystem = pemanggil internal/integrasi (tanpa header X-User-Role).
// Go API dipercaya hanya diakses lewat BFF (yang selalu set header role untuk
// sesi login). Pemanggil langsung tanpa header dianggap sistem/integrasi
// (mis. ingest POST /violations dari kamera) dan tetap boleh akses penuh,
// persis perilaku sebelum RBAC — selama manusia hanya lewat BFF.
const roleSystem = "system"

// Nama permission yang disync dengan tabel `permissions` (schema.sql).
const (
	PermViewDashboard     = "view dashboard"
	PermViewClients       = "view clients"
	PermViewCameras       = "view cameras"
	PermViewViolations    = "view violations"
	PermViewMaster        = "view master"
	PermViewSyncLogs      = "view sync logs"
	PermViewMonitoring    = "view monitoring"
	PermManageClientState = "manage client status"
	PermCreateClient      = "create client"
	PermUpdateClient      = "update client"
	PermDeleteClient      = "delete client"
	PermCreateCamera      = "create camera"
	PermUpdateCamera      = "update camera"
	PermDeleteCamera      = "delete camera"
	PermManageViolations  = "manage violations"
	PermSendViolations    = "send violations"
	PermSyncMaster        = "sync master"
	PermCleanup           = "cleanup"
	PermManageUsers       = "manage users"
)

// rolePermissions memetakan role ke daftar permission.
// Harus dijaga selaras dengan seeding role_has_permissions di schema.sql.
var rolePermissions = map[string][]string{
	RoleAdmin: {
		PermViewDashboard, PermViewClients, PermViewCameras, PermViewViolations,
		PermViewMaster, PermViewSyncLogs, PermViewMonitoring,
		PermManageClientState, PermCreateClient, PermUpdateClient, PermDeleteClient,
		PermCreateCamera, PermUpdateCamera, PermDeleteCamera,
		PermManageViolations, PermSendViolations, PermSyncMaster, PermCleanup,
		PermManageUsers,
	},
	RoleOperator: {
		PermViewDashboard, PermViewClients, PermViewCameras, PermViewViolations,
		PermViewMaster, PermViewSyncLogs, PermViewMonitoring,
		PermManageClientState,
		// Update kamera oleh operator dibatasi field-nya (nama perangkat,
		// lokasi, alamat, status) di handleCameras — bukan update penuh.
		PermUpdateCamera,
	},
	// Role client: hanya membaca data milik client-nya sendiri.
	// Pembatasan per-baris (client_id) dilakukan lewat header X-Client-Id
	// yang diset BFF — lihat clientScope/requireScope.
	RoleClient: {
		PermViewDashboard, PermViewClients, PermViewCameras,
		PermViewViolations, PermViewSyncLogs,
	},
	roleSystem: {
		PermViewDashboard, PermViewClients, PermViewCameras, PermViewViolations,
		PermViewMaster, PermViewSyncLogs, PermViewMonitoring,
		PermManageClientState, PermCreateClient, PermUpdateClient, PermDeleteClient,
		PermCreateCamera, PermUpdateCamera, PermDeleteCamera,
		PermManageViolations, PermSendViolations, PermSyncMaster, PermCleanup,
		PermManageUsers,
	},
}

// headerRole adalah nama header yang di-set BFF berdasarkan sesi better-auth.
// Akses langsung ke Go (tanpa header) dianggap pemanggil sistem/integrasi.
const headerRole = "X-User-Role"

// headerClientID di-set BFF untuk role client: client_id milik user tersebut
// (dari kolom users.client_id). Dipakai untuk membatasi data per-baris.
const headerClientID = "X-Client-Id"

func roleOf(r *http.Request) string {
	role := strings.ToLower(strings.TrimSpace(r.Header.Get(headerRole)))
	if role == "" {
		return roleSystem
	}
	return role
}

// clientScope mengembalikan pembatas client_id untuk request saat ini.
// Role selain client -> scope=0 (tanpa batas, semua data).
// Role client -> scope=client_id user; false bila user tidak terikat client
// manapun (harus ditolak, jangan sampai scope=0 membuka semua data).
func clientScope(r *http.Request) (int64, bool) {
	if roleOf(r) != RoleClient {
		return 0, true
	}
	id, err := strconv.ParseInt(strings.TrimSpace(r.Header.Get(headerClientID)), 10, 64)
	if err != nil || id <= 0 {
		return 0, false
	}
	return id, true
}

// requireScope seperti clientScope, tapi menulis 403 bila tidak valid.
func (h *Handler) requireScope(w http.ResponseWriter, r *http.Request) (int64, bool) {
	scope, ok := clientScope(r)
	if !ok {
		writeJSON(w, http.StatusForbidden, map[string]string{
			"error": "forbidden: akun client belum terikat ke client manapun",
		})
	}
	return scope, ok
}

func (h *Handler) hasPermission(r *http.Request, perm string) bool {
	for _, p := range rolePermissions[roleOf(r)] {
		if p == perm {
			return true
		}
	}
	return false
}

// requirePermission menulis 403 dan mengembalikan false apabila role saat ini
// tidak punya permission. Panggil di awal tiap cabang handler:
//
//	if !h.requirePermission(w, r, PermViewClients) { return }
func (h *Handler) requirePermission(w http.ResponseWriter, r *http.Request, perm string) bool {
	if h.hasPermission(r, perm) {
		return true
	}
	writeJSON(w, http.StatusForbidden, map[string]string{
		"error": "forbidden: butuh permission '" + perm + "'",
	})
	return false
}
