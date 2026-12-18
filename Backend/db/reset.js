// ===== Delete ALL tables and create them again =====
// For development only. Run with: npm run db:reset -- --yes
const fs = require("fs");
const path = require("path");
const { query, initDb, closeDb } = require("./index");
const { UPLOADS_DIR } = require("../middleware/upload");

const TABLES = ["messages", "conversations", "items", "sessions", "password_reset_codes", "users"];

async function resetDatabase() {
    if (!process.argv.includes("--yes")) {
        console.error("This deletes every user, report and message. Run again with: npm run db:reset -- --yes");
        process.exitCode = 1;
        return;
    }
    if (process.env.NODE_ENV === "production") {
        console.error("Refusing to reset a production database.");
        process.exitCode = 1;
        return;
    }

    try {
        for (const table of TABLES) {
            await query(`DROP TABLE IF EXISTS ${table} CASCADE`);   // fixed names, not user input
        }
        await initDb();

        // Uploaded photos belonged to the deleted reports
        if (fs.existsSync(UPLOADS_DIR)) {
            for (const file of fs.readdirSync(UPLOADS_DIR)) fs.rmSync(path.join(UPLOADS_DIR, file), { force: true });
        }
        console.log("Database reset: all tables are new and empty.");
    } catch (error) {
        console.error("Reset failed:", error.message);
        process.exitCode = 1;
    } finally {
        await closeDb();
    }
}

resetDatabase();
