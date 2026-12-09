// ===== Create the database tables =====
// Run with: npm run db:setup
const fs = require("fs");
const path = require("path");
const pool = require("./pool");

async function setupDatabase() {
    try {
        // 1. Read the SQL file into one big string
        const schemaPath = path.join(__dirname, "schema.sql");
        const schema = fs.readFileSync(schemaPath, "utf8");

        // 2. Send it to the database
        await pool.query(schema);
        console.log("Schema applied.");

        // 3. Ask the database to describe the table, to prove it worked
        const result = await pool.query(`
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns
            WHERE table_name = 'items'
            ORDER BY ordinal_position
        `);
        console.table(result.rows);
    } catch (error) {
        console.error("Setup failed:", error.message);
        process.exitCode = 1;
    } finally {
        // Always close the pool, or the script never ends
        await pool.end();
    }
}

setupDatabase();
