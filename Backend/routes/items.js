// ===== Items API: lost and found reports =====
// server.js attaches this router at /api, so "/:type" here means /api/lost or /api/found.
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const router = express.Router();

// ===== Folder paths =====
// This file is in Backend/routes, so ".." goes up to Backend
const UPLOADS_DIR = path.join(__dirname, "..", "uploads");
const DATA_DIR = path.join(__dirname, "..", "data");

// ===== The only item types we accept =====
const TYPES = ["lost", "found"];

// ===== Make sure the folders exist =====
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

// ===== Multer: saves uploaded photos into uploads/ =====
// We choose the file name ourselves: a random id + the original ending (.jpg, .png).
// The uploader's own name can contain strange characters, or "../" tricks.
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => cb(null, uuidv4() + path.extname(file.originalname).toLowerCase())
});
const upload = multer({ storage });

// ===== Read all items of one type (or [] if the file doesn't exist yet) =====
function readItems(type) {
    const file = path.join(DATA_DIR, `${type}.json`);
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

// ===== Add one item to its file =====
function saveItem(type, item) {
    const items = readItems(type);
    items.push(item);
    fs.writeFileSync(path.join(DATA_DIR, `${type}.json`), JSON.stringify(items, null, 2));
}

// ===== Middleware: stop early if the type isn't "lost" or "found" =====
function checkType(req, res, next) {
    if (!TYPES.includes(req.params.type)) {
        return res.status(404).json({ error: "Unknown item type" });
    }
    next();
}

// ===== GET /api/lost and /api/found: list all reports of that type =====
router.get("/:type", checkType, (req, res) => {
    res.json(readItems(req.params.type));
});

// ===== POST /api/lost and /api/found: save a new report =====
router.post("/:type", checkType, upload.single("photo"), (req, res) => {
    const type = req.params.type;
    const { name, phone, itemName, location, description } = req.body;

    const item = {
        id: uuidv4(),
        name,
        phone,
        itemName,
        location,
        description,
        photo: req.file ? req.file.filename : null,
        time: Date.now()
    };

    // Lost reports send dateLost, found reports send dateFound
    if (type === "lost") {
        item.dateLost = req.body.dateLost;
    } else {
        item.dateFound = req.body.dateFound;
    }

    saveItem(type, item);
    res.json({ status: "success", item });
});

module.exports = router;
