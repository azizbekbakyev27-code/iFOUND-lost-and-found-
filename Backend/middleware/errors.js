// ===== Turning errors into answers =====
const path = require("path");
const multer = require("multer");

const NOT_FOUND_PAGE = path.join(__dirname, "..", "..", "Frontend", "404.html");

// /api/anything-that-doesnt-exist
function apiNotFound(req, res) {
    res.status(404).json({ error: "This API address doesn't exist." });
}

// Any other unknown address gets the friendly 404 page
function pageNotFound(req, res) {
    res.status(404).sendFile(NOT_FOUND_PAGE);
}

// Express calls this when something throws. It must have all four parameters.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    if (err instanceof multer.MulterError) {
        const message = err.code === "LIMIT_FILE_SIZE"
            ? "The photo is too big. The limit is 5 MB."
            : "There was a problem with the uploaded photo.";
        return res.status(400).json({ error: message, fields: { photo: message } });
    }
    if (err.status === 400 && err.field) {
        return res.status(400).json({ error: err.message, fields: { [err.field]: err.message } });
    }
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ error: "The request body isn't valid JSON." });
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({ error: "The request is too large." });
    }

    console.error(err);
    const wantsJson = req.originalUrl.startsWith("/api/");
    if (wantsJson) return res.status(500).json({ error: "Something went wrong on our side. Please try again." });
    res.status(500).send("Something went wrong on our side. Please try again.");
}

module.exports = { apiNotFound, pageNotFound, errorHandler };
