package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// helper membuat request dengan header role opsional
func reqWithRole(role string) *http.Request {
	r := httptest.NewRequest(http.MethodGet, "/x", nil)
	if role != "" {
		r.Header.Set(headerRole, role)
	}
	return r
}

func TestAssertRolePermissions(t *testing.T) {
	cases := []struct {
		name string
		role string
		perm string
		want bool
	}{
		{"admin view clients", "admin", PermViewClients, true},
		{"admin create client", "admin", PermCreateClient, true},
		{"admin manage users", "admin", PermManageUsers, true},
		{"operator view clients", "operator", PermViewClients, true},
		{"operator toggle client", "operator", PermManageClientState, true},
		{"operator edit camera", "operator", PermUpdateCamera, true},
		{"operator forbidden create client", "operator", PermCreateClient, false},
		{"operator forbidden update client", "operator", PermUpdateClient, false},
		{"operator forbidden manage users", "operator", PermManageUsers, false},
		{"operator forbidden send violations", "operator", PermSendViolations, false},
		{"system no-header update client", "", PermUpdateClient, true},
		{"system no-header ingest", "", PermManageViolations, true},
	}
	for _, tc := range cases {
		h := &Handler{}
		r := reqWithRole(tc.role)
		if got := h.hasPermission(r, tc.perm); got != tc.want {
			t.Errorf("%s: hasPermission(%q) = %v, want %v", tc.name, tc.perm, got, tc.want)
		}
	}
}

func TestRequirePermissionWrites403(t *testing.T) {
	h := &Handler{}
	w := httptest.NewRecorder()
	r := reqWithRole("operator")
	if h.requirePermission(w, r, PermCreateClient) {
		t.Fatal("operator harusnya diblokir buat create client")
	}
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
	if h.hasPermission(reqWithRole("operator"), PermCreateClient) {
		t.Fatal("operator tidak boleh punya create client")
	}
}

func TestRoleOfDefault(t *testing.T) {
	h := &Handler{}
	// tanpa header => pemanggil sistem (integrasi), akses penuh
	if !h.hasPermission(reqWithRole(""), PermManageUsers) {
		t.Fatal("tanpa header harus dianggap sistem dan boleh akses penuh")
	}
}

func TestOperatorCannotAccessAdminData(t *testing.T) {
	h := &Handler{}
	for _, perm := range []string{PermCreateClient, PermUpdateClient, PermDeleteClient,
		PermCreateCamera, PermDeleteCamera, PermManageViolations,
		PermSendViolations, PermSyncMaster, PermCleanup, PermManageUsers} {
		if h.hasPermission(reqWithRole("operator"), perm) {
			t.Errorf("operator tidak boleh punya permission %q", perm)
		}
	}
	// Update camera BOLEH untuk operator, tapi field-nya dibatasi di handleCameras
	// (hanya device_name, location_name, address, status).
	if !h.hasPermission(reqWithRole("operator"), PermUpdateCamera) {
		t.Error("operator harusnya boleh update camera (terbatas field)")
	}
}
