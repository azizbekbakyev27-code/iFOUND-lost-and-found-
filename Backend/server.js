// ===== iFOUND Backend Server =====
// This file only sets the app up. The API routes live in the routes/ folder.
const express = require("express");
const path = require("path");
const itemsRouter = require("./routes/items");

const app = express();
const PORT = process.env.PORT || 3000;

// Read JSON that the browser sends
app.use(express.json());

// Uploaded photos, e.g. /api/uploads/3f2a...jpg
app.use("/api/uploads", express.static(path.join(__dirname, "uploads")));

// The API: /api/lost and /api/found
app.use("/api", itemsRouter);

// The website: every file in the Frontend folder
app.use(express.static(path.join(__dirname, "..", "Frontend")));

// ===== Start Server =====
app.listen(PORT, () => console.log(`iFound server running on http://localhost:${PORT}`));
