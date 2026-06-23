const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "config.env") });
const pool = require("../db/pool");

async function ensureMigrationsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function hasMigrationRun(filename) {
  const res = await pool.query(
    "SELECT 1 FROM schema_migrations WHERE filename = $1",
    [filename]
  );
  return res.rowCount > 0;
}

async function markMigrationRun(filename) {
  await pool.query(
    "INSERT INTO schema_migrations (filename) VALUES ($1)",
    [filename]
  );
}

async function run() {
  const migrationsDir = path.join(__dirname, "..", "db", "migrations");
  const files = fs.readdirSync(migrationsDir).sort(); // 001_, 002_, ...

  await ensureMigrationsTable();

  for (const filename of files) {
    if (!filename.endsWith(".sql")) continue;

    const alreadyRan = await hasMigrationRun(filename);
    if (alreadyRan) {
      console.log(`✓ Skipping ${filename} (already applied)`);
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, filename), "utf8");

    console.log(`→ Applying ${filename}`);
    await pool.query("BEGIN");
    try {
      await pool.query(sql);
      await markMigrationRun(filename);
      await pool.query("COMMIT");
      console.log(`✓ Applied ${filename}`);
    } catch (err) {
      await pool.query("ROLLBACK");
      console.error(`✗ Failed ${filename}`);
      throw err;
    }
  }

  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});