const pool = require("./pool");

async function checkDatabase() {
    try {
       const result = await pool.query(
    'SELECT now() AS time, current_database() AS "database"'
);
        console.log(
            `Connected to ${result.rows[0].database} at ${result.rows[0].time}`
        );

    } catch (error) {
        console.error("Could not connect:", error.message);
        process.exitCode = 1;

    } finally {
        await pool.end();
    }
}

checkDatabase();