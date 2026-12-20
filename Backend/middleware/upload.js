// ===== Photo uploads =====
// multer receives the photo in memory, then sharp makes a clean copy, and only that copy is
// saved. Phone photos carry hidden details such as the GPS location where they were taken;
// a photo taken at home would tell everyone where that is. The clean copy has none of it.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const sharp = require("sharp");

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads");
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;   // 5 MB
const MAX_PHOTO_PIXELS = 60 * 1000 * 1000; // a small file can unpack into a huge image and fill the memory
const MAX_PHOTO_SIDE = 2000;               // bigger photos are scaled down to this

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// The file ending comes from what the photo really is, never from the uploader's name
const EXTENSIONS = { jpeg: ".jpg", png: ".png", webp: ".webp", gif: ".gif" };

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function photoError(message) {
    return Object.assign(new Error(message), { status: 400, field: "photo" });
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 20 },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
        cb(photoError("The photo must be a JPG, PNG, WEBP or GIF image."));
    }
});

// Returns { data, extension }: the same picture without any hidden details
async function cleanPhoto(original) {
    try {
        const { data, info } = await sharp(original, { animated: true, limitInputPixels: MAX_PHOTO_PIXELS })
            .autoOrient()     // turn it the right way up first: that setting is removed as well
            .resize({ width: MAX_PHOTO_SIDE, height: MAX_PHOTO_SIDE, fit: "inside", withoutEnlargement: true })
            .toBuffer({ resolveWithObject: true });   // sharp leaves hidden details out by default
        if (EXTENSIONS[info.format]) return { data, extension: EXTENSIONS[info.format] };
    } catch {
        // not an image, damaged, or far too large: same answer below
    }
    throw photoError("We couldn't read that photo. Please try a different one.");
}

async function savePhoto(req, res, next) {
    if (!req.file) return next();
    const { data, extension } = await cleanPhoto(req.file.buffer);
    const fileName = crypto.randomUUID() + extension;
    await fs.promises.writeFile(path.join(UPLOADS_DIR, fileName), data);
    req.file.filename = fileName;
    next();
}

// Use this on routes whose form has an optional photo. Afterwards req.file.filename is the saved copy.
const receivePhoto = [upload.single("photo"), savePhoto];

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

module.exports = { receivePhoto, removePhoto, photoUrl, UPLOADS_DIR, MAX_PHOTO_BYTES };
