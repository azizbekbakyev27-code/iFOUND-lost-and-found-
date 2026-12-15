// ===== Create the database tables =====
// Run with: npm run db:setup
// The server also does this by itself on start, so you rarely need it.
const { query, initDb, closeDb, describeDatabase } = require("./index");

async function setupDatabase() {
    try {
        const kind = await initDb();
        console.log(`Schema applied to the ${describeDatabase(kind)}.`);

        const result = await query(`
            SELECT table_name, count(*)::int AS columns
            FROM information_schema.columns
            WHERE table_schema = 'public'
            GROUP BY table_name
            ORDER BY table_name
        `);
        console.table(result.rows);
    } catch (error) {
        console.error("Setup failed:", error.message);
        process.exitCode = 1;
    } finally {
        await closeDb();
    }
}

setupDatabase();
