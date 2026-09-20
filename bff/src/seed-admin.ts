import bcrypt from "bcryptjs";
import { auth, pgPool } from "./auth";

async function main() {
  const email = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "Admin";
  if (!email || !password) {
    console.error("ADMIN_EMAIL / ADMIN_PASSWORD belum di-set di .env");
    process.exit(1);
  }
  const username = email.split("@")[0];

  // pastikan DB & better-auth sudah siap
  await new Promise((r) => setTimeout(r, 500));

  // 1. Akun better-auth (untuk login FE)
  try {
    const res: any = await auth.api.signUpEmail({
      body: { email, password, name },
    });
    console.log("admin dibuat:", res?.user?.email || email);
  } catch (e: any) {
    const msg = String(e?.message || e?.statusText || e);
    if (/already|exists|sudah/i.test(msg)) {
      console.log("admin sudah ada:", email);
    } else {
      console.error("gagal buat admin:", msg);
      process.exit(1);
    }
  }

  // pastikan role admin di tabel better-auth user (agar bisa pakai admin plugin)
  try {
    const { rows } = await pgPool.query(`SELECT id FROM "user" WHERE email = $1`, [email]);
    if (rows.length > 0) {
      await pgPool.query(`UPDATE "user" SET "role" = 'admin' WHERE id = $1`, [rows[0].id]);
      console.log("role admin diperbarui di better-auth user");
    }
  } catch (e: any) {
    console.error("peringatan: gagal update role admin di better-auth:", e?.message);
  }

  // 2. Profil/role di tabel users (Go) — dipakai untuk RBAC (X-User-Role)
  try {
    const hash = bcrypt.hashSync(password, 10);
    await pgPool.query(
      `INSERT INTO users(username, email, password_hash, name, role, is_active)
       VALUES($1, $2, $3, $4, 'admin', true)
       ON CONFLICT (email) DO UPDATE
         SET role = 'admin',
             name = EXCLUDED.name,
             password_hash = EXCLUDED.password_hash,
             is_active = true,
             updated_at = NOW()`,
      [username, email, hash, name],
    );
    console.log("role admin tersimpan di tabel users:", username);
  } catch (e: any) {
    console.error("gagal menyimpan role admin di tabel users:", e?.message);
  }

  process.exit(0);
}

main();