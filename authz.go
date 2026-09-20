package main

import (
	"net/http"
	"strings"
)

// Role yang disync dengan tabel `roles` (schema.sql).
const (
	RoleAdmin    = "admin"
	RoleOperator = "operator"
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

func roleOf(r *http.Request) string {
	role := strings.ToLower(strings.TrimSpace(r.Header.Get(headerRole)))
	if role == "" {
		return roleSystem
	}
	return role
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
