// ===== Database connection =====
// Two ways to run, same SQL for both:
//   - DATABASE_URL is set  -> a real PostgreSQL server (Neon), through the "pg" package
//   - DATABASE_URL is empty -> PGlite: a full Postgres that runs inside Node and keeps
//     its data in a local folder. Nothing to install or sign up for.
// Every other file only uses query() from here, so it doesn't care which one is running.
const fs = require("fs");
const os = require("os");
const path = require("path");

const SCHEMA_FILE = path.join(__dirname, "schema.sql");

// The local database lives OUTSIDE the project on purpose. Projects are often inside
// OneDrive or Dropbox, which swap files for "cloud placeholders" that a database can't
// open, and syncing a database while it's writing can damage it.
// Windows: C:\Users\<you>\AppData\Local\ifound\pglite   Mac/Linux: ~/.local/share/ifound/pglite
function defaultPgliteDir() {
    const base = process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
    return path.join(base, "ifound", "pglite");
}

function localDatabaseDir() {
    return process.env.PGLITE_DIR || defaultPgliteDir();
}

let connecting = null;   // a promise, so two early queries don't open two databases

function connect() {
    if (!connecting) connecting = openDatabase();
    return connecting;
}

async function openDatabase() {
    if (process.env.DATABASE_URL) {
        const { Pool } = require("pg");
        const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

        // Neon closes idle connections when it sleeps. Without this listener Node would crash.
        pool.on("error", err => console.error("Idle database connection error:", err.message));

        return {
            kind: "postgres",
            query: (text, params) => pool.query(text, params),
            exec: sql => pool.query(sql),
            close: () => pool.end()
        };
    }

    // PGlite ships as an ES module, so it is loaded with import() instead of require()
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = localDatabaseDir();
    let db;
    try {
        if (dir === "memory") {
            db = new PGlite();                 // tests: nothing is written to disk
        } else {
            fs.mkdirSync(dir, { recursive: true });
            db = new PGlite(dir);
        }
        await db.waitReady;
    } catch (error) {
        throw new Error(
            `Could not open the local database in ${dir} (${error.message}). ` +
            "If that folder is inside OneDrive or Dropbox, set PGLITE_DIR in .env to a folder outside it. " +
            "If it holds nothing you need, delete the folder and start again to get a fresh database."
        );
    }

    return {
        kind: "pglite",
        query: (text, params) => db.query(text, params),
        exec: sql => db.exec(sql),             // PGlite runs several statements with exec()
        close: () => db.close()
    };
}

// Run one SQL statement. Always pass values as $1, $2 ... in params, never inside the text.
async function query(text, params = []) {
    const db = await connect();
    return db.query(text, params);
}

// Create the tables if they are missing. Called once when the server starts.
async function initDb() {
    const db = await connect();

    // The first test version of the items table (Phase 1, step 2) had different columns.
    // Stop with a clear message instead of failing later in a confusing way.
    const old = await db.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_name = 'items' AND column_name = 'reporter_phone'`
    );
    if (old.rows.length > 0) {
        throw new Error(
            "This database still has the old test 'items' table. " +
            "Run `npm run db:reset -- --yes` once to replace it (this deletes all data in it)."
        );
    }

    await db.exec(fs.readFileSync(SCHEMA_FILE, "utf8"));
    return db.kind;
}

async function closeDb() {
    if (!connecting) return;
    const db = await connecting;
    connecting = null;
    await db.close();
}

async function databaseKind() {
    return (await connect()).kind;
}

// For messages: where the data lives, in words
function describeDatabase(kind) {
    return kind === "postgres" ? "PostgreSQL from DATABASE_URL" : `local database in ${localDatabaseDir()}`;
}

module.exports = { query, initDb, closeDb, databaseKind, describeDatabase };
