// ===== iFOUND Backend Server =====
// Prepares the database, then starts the app from app.js.
const { createApp } = require("./app");
const { initDb, closeDb, describeDatabase } = require("./db");
const { checkEmailSettings } = require("./services/mailer");

const PORT = process.env.PORT || 3000;

async function start() {
    const emails = checkEmailSettings();
    const kind = await initDb();
    const server = createApp().listen(PORT, () => {
        console.log(`iFound server running on http://localhost:${PORT}`);
        console.log(`Using the ${describeDatabase(kind)}`);
        console.log(`Password reset emails are ${emails}`);
    });

    // Ctrl+C (or a restart by --watch): close the database properly before leaving
    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        server.close();
        await closeDb().catch(() => {});
        process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
}

start().catch(error => {
    console.error("Could not start the server:", error.message);
    process.exit(1);
});
