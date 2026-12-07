// ===== One shared database connection pool =====
// A pool keeps a few connections to Neon open and reuses them.
// Every file that talks to the database does: const pool = require("../db/pool");
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing. Add it to your .env file (see .env.example).");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = pool;
