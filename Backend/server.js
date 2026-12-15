// ===== iFOUND Backend Server =====
// Prepares the database, then starts the app from app.js.
const { createApp } = require("./app");
const { initDb } = require("./db");

const PORT = process.env.PORT || 3000;

async function start() {
    const kind = await initDb();
    const where = kind === "postgres" ? "PostgreSQL (DATABASE_URL)" : "local database in Backend/.data";
    createApp().listen(PORT, () => {
        console.log(`iFound server running on http://localhost:${PORT}  [${where}]`);
    });
}

start().catch(error => {
    console.error("Could not start the server:", error.message);
    process.exit(1);
});
