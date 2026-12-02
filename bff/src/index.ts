import express from "express";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth, pgPool } from "./auth";

const app = express();

// blok sign-up publik: akun hanya boleh dibuat lewat seeder admin dari .env
app.all("/api/auth/sign-up/*", (_req, res) => {
  res.status(403).json({ error: "sign-up disabled" });
});

app.all("/api/auth/*", toNodeHandler(auth));
app.use(express.json());

const GO_API = process.env.GO_API_URL || "http://localhost:8080";
const ROLE_HEADER = "X-User-Role";
const CLIENT_HEADER = "X-Client-Id";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "";

const ALLOWED_ROLES = ["admin", "operator", "client"];

// role utama diambil dari tabel `users` (Go). Bila tidak ketemu, fallback ke
// ADMIN_EMAIL (admin) atau operator. Operator = role paling terbatas.
async function resolveRole(email?: string | null): Promise<string> {
  if (!email) return "operator";
  try {
    const { rows } = await pgPool.query<any>(
      `SELECT role FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    if (rows.length > 0 && rows[0].role) {
      const role = String(rows[0].role).toLowerCase();
      if (ALLOWED_ROLES.includes(role)) return role;
    }
  } catch {
    // tabel users mungkin belum siap
  }
  return email === ADMIN_EMAIL ? "admin" : "operator";
}

// resolveAccess = role + ikatan client (client_id) dari tabel users (Go).
// client_id hanya relevan untuk role client: dikirim ke Go sebagai header
// X-Client-Id agar data difilter per-baris (hanya milik client tersebut).
async function resolveAccess(email?: string | null): Promise<{ role: string; clientId: number }> {
  const role = await resolveRole(email);
  let clientId = 0;
  if (role === "client") {
    try {
      const { rows } = await pgPool.query<any>(
        `SELECT COALESCE(client_id, 0) AS cid FROM users WHERE email = $1 LIMIT 1`,
        [email],
      );
      clientId = Number(rows[0]?.cid || 0);
    } catch {
      // kolom client_id mungkin belum ada
    }
  }
  return { role, clientId };
}

// cari akun better-auth berdasarkan email (untuk admin plugin: ban/unban/delete/set password)
async function findBetterAuthUserByEmail(email?: string | null): Promise<{ id: string; email: string } | null> {
  if (!email) return null;
  try {
    const { rows } = await pgPool.query<any>(`SELECT id, email FROM "user" WHERE email = $1 LIMIT 1`, [email]);
    return rows.length > 0 ? rows[0] : null;
  } catch {
    return null;
  }
}

// cek sesi better-auth + wajib role tertentu (default: login saja)
async function applyAuth(
  req: express.Request,
  res: express.Response,
  requiredRole?: string,
): Promise<{ email: string; name: string; role: string; clientId: number } | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session?.user) {
    res.status(401).json({ error: "unauthorized" });
    return null;
  }
  const { role, clientId } = await resolveAccess(session.user.email);
  if (requiredRole && role !== requiredRole) {
    res.status(403).json({ error: "forbidden: butuh role " + requiredRole });
    return null;
  }
  return { email: session.user.email, name: session.user.name, role, clientId };
}

// siapa saya (email + role) untuk kebutuhan UI (badge role, gating tombol)
app.get("/api/me", async (req, res) => {
  const u = await applyAuth(req, res);
  if (!u) return;
  res.json(u);
});

// daftar pengguna (admin hanya)
app.get("/api/users", async (req, res) => {
  if (!(await applyAuth(req, res, "admin"))) return;
  try {
    const { rows } = await pgPool.query(
      `SELECT u.id, u.username, COALESCE(u.email,'') AS email, COALESCE(u.name,'') AS name,
              u.role, u.is_active, u.created_at,
              COALESCE(u.client_id,0) AS client_id, COALESCE(cl.name,'') AS client_name
         FROM users u LEFT JOIN clients cl ON cl.id = u.client_id
        ORDER BY u.id`,
    );
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "query users gagal" });
  }
});

// buat user operator: tabel `users` (Go, password human-readable) + akun
// better-auth agar bisa login ke FE. Hanya admin.
app.post("/api/users", async (req, res) => {
  const me = await applyAuth(req, res, "admin");
  if (!me) return;

  const body = req.body || {};
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim();
  const role = String(body.role || "operator").trim().toLowerCase() === "client" ? "client" : "operator";
  const client_id = Number(body.client_id || 0);

  if (!username || !email) {
    return res.status(400).json({ error: "username dan email wajib diisi" });
  }
  if (role === "client" && (!client_id || Number.isNaN(client_id))) {
    return res.status(400).json({ error: "client_id wajib dipilih untuk role client" });
  }

  // cegah duplikat akun better-auth
  try {
    const exists: any = await pgPool.query(`SELECT id FROM "user" WHERE email = $1 LIMIT 1`, [email]);
    if (exists.rows.length > 0) {
      return res.status(409).json({ error: "email sudah terdaftar" });
    }
  } catch {
    // tabel "user" better-auth belum ada -> biarkan Go menolak duplikat username
  }

  // Go yang generate password human-readable untuk role operator/client
  let upstream: Response;
  try {
    upstream = await fetch(GO_API + "/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [ROLE_HEADER]: "admin",
        "X-User-Email": me.email,
      },
      body: JSON.stringify({ username, email, name, role, client_id }),
    });
  } catch (e: any) {
    return res.status(502).json({ error: e?.message || "bad gateway ke Go API" });
  }

  let data: any = {};
  try {
    data = await upstream.json();
  } catch {
    data = {};
  }
  if (!upstream.ok) {
    return res.status(upstream.status).json(data);
  }

  // buat akun better-auth agar operator bisa login; kalau gagal, rollback row Go
  try {
    await auth.api.signUpEmail({
      body: { email, password: data.password, name: name || username },
    });
  } catch (e: any) {
    await pgPool.query(`DELETE FROM users WHERE id = $1`, [data.id]).catch(() => {});
    const msg = String(e?.message || e?.statusText || e);
    return res.status(409).json({ error: "gagal buat akun login: " + msg });
  }

  res.status(201).json(data);
});

// detail satu pengguna (admin saja) — dipakai sebelum delete/status
app.get("/api/users/:id", async (req, res) => {
  if (!(await applyAuth(req, res, "admin"))) return;
  const id = Number(req.params.id);
  if (!id || Number.isNaN(id)) return res.status(400).json({ error: "id required" });
  try {
    const upstream = await fetch(GO_API + "/users/" + id, {
      headers: { [ROLE_HEADER]: "admin" },
    });
    const data = await upstream.json().catch(() => ({}));
    res.status(upstream.status).json(data);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || "bad gateway ke Go API" });
  }
});

// reset password operator: Go generate password human-readable + update hash,
// lalu better-auth ikut diperbarui agar login FE memakai password baru.
app.post("/api/users/:id/reset-password", async (req, res) => {
  const me = await applyAuth(req, res, "admin");
  if (!me) return;
  const id = Number(req.params.id);
  if (!id || Number.isNaN(id)) return res.status(400).json({ error: "id required" });

  let data: any = {};
  let upstream: Response;
  try {
    upstream = await fetch(GO_API + "/users/" + id + "/reset-password", {
      method: "POST",
      headers: { [ROLE_HEADER]: "admin" },
    });
    data = await upstream.json().catch(() => ({}));
  } catch (e: any) {
    return res.status(502).json({ error: e?.message || "bad gateway ke Go API" });
  }
  if (!upstream.ok) return res.status(upstream.status).json(data);

  // sinkronkan password ke akun better-auth agar bisa dipakai login
  if (data.email && data.password) {
    const authUser = await findBetterAuthUserByEmail(data.email);
    if (authUser) {
      try {
        await auth.api.setUserPassword({
          headers: fromNodeHeaders(req.headers),
          body: { userId: authUser.id, newPassword: data.password },
        });
      } catch (e: any) {
        const msg = String(e?.message || e?.statusText || e);
        return res.status(500).json({ error: "password Go terbarui tapi gagal sinkron login: " + msg });
      }
    }
  }

  res.json(data);
});

// aktif/nonaktifkan operator: tabel Go + ban/unban akun better-auth.
// Saat dinonaktifkan, sesi operator langsung dicabut & login ditolak.
app.post("/api/users/:id/status", async (req, res) => {
  const me = await applyAuth(req, res, "admin");
  if (!me) return;
  const id = Number(req.params.id);
  if (!id || Number.isNaN(id)) return res.status(400).json({ error: "id required" });

  const is_active = !!(req.body || {}).is_active;

  let data: any = {};
  let upstream: Response;
  try {
    upstream = await fetch(GO_API + "/users/" + id + "/status", {
      method: "POST",
      headers: { "Content-Type": "application/json", [ROLE_HEADER]: "admin" },
      body: JSON.stringify({ is_active }),
    });
    data = await upstream.json().catch(() => ({}));
  } catch (e: any) {
    return res.status(502).json({ error: e?.message || "bad gateway ke Go API" });
  }
  if (!upstream.ok) return res.status(upstream.status).json(data);

  // sinkronkan status login ke better-auth admin plugin
  if (data.email) {
    const authUser = await findBetterAuthUserByEmail(data.email);
    if (authUser && String(data.email).toLowerCase() !== me.email.toLowerCase()) {
      try {
        if (!is_active) {
          await auth.api.banUser({
            headers: fromNodeHeaders(req.headers),
            body: { userId: authUser.id, banReason: "Dinonaktifkan oleh admin" },
          });
        } else {
          await auth.api.unbanUser({
            headers: fromNodeHeaders(req.headers),
            body: { userId: authUser.id },
          });
        }
      } catch {
        // status Go tetap diterapkan; ban/unban gagal tidak menggagalkan status
      }
    }
  }

  res.json(data);
});

// hapus operator: akun better-auth (delete cascades sessions/accounts) + baris Go
app.delete("/api/users/:id", async (req, res) => {
  const me = await applyAuth(req, res, "admin");
  if (!me) return;
  const id = Number(req.params.id);
  if (!id || Number.isNaN(id)) return res.status(400).json({ error: "id required" });

  // info user dulu (email dibutuhkan untuk hapus akun better-auth)
  let userInfo: any = null;
  try {
    const r = await fetch(GO_API + "/users/" + id, { headers: { [ROLE_HEADER]: "admin" } });
    userInfo = await r.json().catch(() => null);
  } catch {
    userInfo = null;
  }
  if (userInfo?.email && String(userInfo.email).toLowerCase() === me.email.toLowerCase()) {
    return res.status(400).json({ error: "Tidak bisa menghapus akun sendiri" });
  }

  if (userInfo?.email) {
    const authUser = await findBetterAuthUserByEmail(userInfo.email);
    if (authUser) {
      try {
        await auth.api.removeUser({
          headers: fromNodeHeaders(req.headers),
          body: { userId: authUser.id },
        });
      } catch (e: any) {
        return res.status(500).json({ error: "gagal hapus akun login: " + String(e?.message || e?.statusText || e) });
      }
    }
  }

  try {
    const upstream = await fetch(GO_API + "/users/" + id, {
      method: "DELETE",
      headers: { [ROLE_HEADER]: "admin" },
    });
    const data = await upstream.json().catch(() => ({}));
    res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || "bad gateway ke Go API" });
  }
});

// semua panggilan data FE dilewatkan ke Go backend, HARUS sudah login (better-auth)
app.use("/api/data", async (req, res) => {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const { role, clientId } = await resolveAccess(session.user?.email);
  const url = GO_API + req.originalUrl.replace(/^\/api\/data/, "");
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body);
  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        [ROLE_HEADER]: role,
        [CLIENT_HEADER]: String(clientId),
      },
      body,
    });
    const text = await upstream.text();
    res.status(upstream.status);
    const ct = upstream.headers.get("content-type");
    if (ct) res.setHeader("Content-Type", ct);
    res.send(text);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || "bad gateway" });
  }
});

const PORT = Number(process.env.BFF_PORT || 3000);
app.listen(PORT, () => console.log(`[bff] better-auth + proxy on :${PORT}`));