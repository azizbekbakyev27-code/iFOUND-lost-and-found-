// ===== Can I reach my database? =====
// Run with: npm run db:check
const { query, closeDb, databaseKind, describeDatabase } = require("./index");

async function checkDatabase() {
    try {
        const kind = await databaseKind();
        const result = await query('SELECT now() AS time, current_database() AS "database"');
        const where = describeDatabase(kind);
        console.log(`Connected to ${result.rows[0].database} on ${where} at ${result.rows[0].time}`);
    } catch (error) {
        console.error("Could not connect:", error.message);
        process.exitCode = 1;
    } finally {
        await closeDb();
    }
}

checkDatabase();
