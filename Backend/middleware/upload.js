// ===== Photo uploads (multer) =====
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads");
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;   // 5 MB

// Only real image types. The file ending comes from the type, never from the uploader's name.
const EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif"
};

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, UPLOADS_DIR),
        filename: (req, file, cb) => cb(null, crypto.randomUUID() + EXTENSIONS[file.mimetype])
    }),
    limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 20 },
    fileFilter: (req, file, cb) => {
        if (EXTENSIONS[file.mimetype]) return cb(null, true);
        const error = new Error("The photo must be a JPG, PNG, WEBP or GIF image.");
        error.status = 400;
        error.field = "photo";
        cb(error);
    }
});

// Delete a saved photo, e.g. when the form had errors or the report is deleted
function removePhoto(fileName) {
    if (!fileName) return;
    const file = path.join(UPLOADS_DIR, path.basename(fileName));   // basename: stay inside uploads/
    try {
        fs.rmSync(file, { force: true });
    } catch (err) {
        console.error("Could not delete photo", fileName, err.message);
    }
}

function photoUrl(fileName) {
    return fileName ? `/uploads/${encodeURIComponent(fileName)}` : null;
}

module.exports = { upload, removePhoto, photoUrl, UPLOADS_DIR, MAX_PHOTO_BYTES };
