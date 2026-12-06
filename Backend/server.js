// ===== iFOUND Backend Server =====
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(cors());
app.use(express.json());
app.use("/uploads", express.static("uploads"));
app.use(express.static(path.join(__dirname, "..", "Frontend")));

// ===== Ensure folders exist =====
if (!fs.existsSync("./uploads")) fs.mkdirSync("./uploads");
if (!fs.existsSync("./data")) fs.mkdirSync("./data");
// ===== Multer for uploading photos =====
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, "uploads/"),
    filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname)
});
const upload = multer({ storage });

// ===== Save data function =====
function saveItem(type, item) {
    const file = `./data/${type}.json`;

    let arr = [];
    if (fs.existsSync(file)) {
        arr = JSON.parse(fs.readFileSync(file));
    }

    arr.push(item);
    fs.writeFileSync(file, JSON.stringify(arr, null, 2));
}

// ====== POST Lost Item ======
app.post("/lost", upload.single("photo"), (req, res) => {
    const { name, phone, itemName, dateLost, location, description } = req.body;

    const newLost = {
        id: uuidv4(),
        name,
        phone,
        itemName,
        location,
        description,
        dateLost,
        photo: req.file ? req.file.filename : null,
        time: Date.now()
    };

    saveItem("lost", newLost);
    res.json({ status: "success", item: newLost });
});

// ====== POST Found Item ======
app.post("/found", upload.single("photo"), (req, res) => {
    const { name, phone, itemName, dateFound, location, description } = req.body;

    const newFound = {
        id: uuidv4(),
        name,
        phone,
        itemName,
        location,
        description,
        dateFound,
        photo: req.file ? req.file.filename : null,
        time: Date.now()
    };

    saveItem("found", newFound);
    res.json({ status: "success", item: newFound });
});

// ====== GET Recent Lost ======
app.get("/lost", (req, res) => {
    const file = "./data/lost.json";
    if (!fs.existsSync(file)) return res.json([]);
    res.json(JSON.parse(fs.readFileSync(file)));
});

// ====== GET Recent Found ======
app.get("/found", (req, res) => {
    const file = "./data/found.json";
    if (!fs.existsSync(file)) return res.json([]);
    res.json(JSON.parse(fs.readFileSync(file)));
});

// ====== Start Server ======
app.listen(3000, () => console.log("iFound server running on http://localhost:3000"));
