// ===== Lost and found reports: /api/items/... =====
const express = require("express");
const { query } = require("../db");
const { requireLogin, shortName } = require("../middleware/auth");
const { receivePhoto, removePhoto, photoUrl } = require("../middleware/upload");
const { reportLimiter, editLimiter, chatLimiter } = require("../middleware/limits");
const {
    createItemSchema, updateItemSchema, listQuerySchema, idSchema, validate
} = require("../validation/schemas");

const router = express.Router();
const PAGE_SIZE = 12;

// The columns every item answer uses. to_char keeps the date as "2026-12-14",
// so no time zone can shift it to the day before.
const ITEM_COLUMNS = `
    i.id, i.user_id, i.type, i.title, i.category, i.description, i.location,
    to_char(i.happened_on, 'YYYY-MM-DD') AS happened_on, i.photo, i.status,
    i.created_at, i.updated_at, u.name AS owner_name`;
const ITEM_FROM = "FROM items i JOIN users u ON u.id = i.user_id";
const SELECT_ITEM = `SELECT ${ITEM_COLUMNS} ${ITEM_FROM}`;

// What the browser gets for one item. The owner's email and id are never sent.
function toItem(row, viewer) {
    return {
        id: row.id,
        type: row.type,
        title: row.title,
        category: row.category,
        description: row.description,
        location: row.location,
        happened_on: row.happened_on,
        photo_url: photoUrl(row.photo),
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
        owner: { name: shortName(row.owner_name) },
        is_owner: Boolean(viewer && viewer.id === row.user_id)
    };
}

// % and _ are wildcards in ILIKE; a search for "50%" should mean the text "50%"
function likePattern(text) {
    return "%" + text.replace(/[\\%_]/g, char => "\\" + char) + "%";
}

async function findItem(id) {
    const result = await query(`${SELECT_ITEM} WHERE i.id = $1`, [id]);
    return result.rows[0] || null;
}

function parseId(req, res) {
    const parsed = idSchema.safeParse(req.params.id);
    if (!parsed.success) {
        res.status(404).json({ error: "Report not found." });
        return null;
    }
    return parsed.data;
}

// GET /api/items?type=found&q=wallet&category=wallet&status=open&page=1
router.get("/", async (req, res) => {
    const { data, error } = validate(listQuerySchema, req.query);
    if (error) return res.status(400).json(error);

    const where = ["i.type = $1"];
    const params = [data.type];
    if (data.status !== "all") {
        params.push(data.status);
        where.push(`i.status = $${params.length}`);
    }
    if (data.category !== "all") {
        params.push(data.category);
        where.push(`i.category = $${params.length}`);
    }
    if (data.q) {
        params.push(likePattern(data.q));
        const p = `$${params.length}`;
        where.push(`(i.title ILIKE ${p} OR i.description ILIKE ${p} OR i.location ILIKE ${p})`);
    }
    const whereSql = where.join(" AND ");

    const count = await query(`SELECT count(*)::int AS total FROM items i WHERE ${whereSql}`, params);
    const total = count.rows[0].total;

    const offset = (data.page - 1) * PAGE_SIZE;
    const rows = await query(
        `${SELECT_ITEM} WHERE ${whereSql}
         ORDER BY i.created_at DESC, i.id DESC
         LIMIT ${PAGE_SIZE} OFFSET ${offset}`,          // both are numbers we computed ourselves
        params
    );

    res.json({
        items: rows.rows.map(row => toItem(row, req.user)),
        page: data.page,
        page_size: PAGE_SIZE,
        total,
        has_more: offset + rows.rows.length < total
    });
});

// GET /api/items/:id
router.get("/:id", async (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const row = await findItem(id);
    if (!row) return res.status(404).json({ error: "Report not found." });
    res.json({ item: toItem(row, req.user) });
});

// POST /api/items  (a form with an optional photo)
router.post("/", requireLogin, reportLimiter, receivePhoto, async (req, res) => {
    const photo = req.file ? req.file.filename : null;
    const { data, error } = validate(createItemSchema, req.body);
    if (error) {
        removePhoto(photo);   // don't keep photos of reports that were never saved
        return res.status(400).json(error);
    }

    const inserted = await query(
        `INSERT INTO items (user_id, type, title, category, description, location, happened_on, photo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [req.user.id, data.type, data.title, data.category, data.description,
            data.location, data.happened_on, photo]
    );
    const row = await findItem(inserted.rows[0].id);
    res.status(201).json({ item: toItem(row, req.user) });
});

// PATCH /api/items/:id  (owner only: edit fields, change photo, mark returned)
router.patch("/:id", requireLogin, editLimiter, receivePhoto, async (req, res) => {
    const newPhoto = req.file ? req.file.filename : null;
    const reject = (status, body) => {
        removePhoto(newPhoto);
        return res.status(status).json(body);
    };

    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return reject(404, { error: "Report not found." });
    const row = await findItem(id.data);
    if (!row) return reject(404, { error: "Report not found." });
    if (row.user_id !== req.user.id) return reject(403, { error: "You can only edit your own reports." });

    const { data, error } = validate(updateItemSchema, req.body);
    if (error) return reject(400, error);

    const sets = [];
    const params = [];
    for (const field of ["title", "category", "description", "location", "happened_on", "status"]) {
        if (data[field] !== undefined) {
            params.push(data[field]);
            sets.push(`${field} = $${params.length}`);   // field names come from the list above
        }
    }
    let oldPhotoToRemove = null;
    if (newPhoto) {
        params.push(newPhoto);
        sets.push(`photo = $${params.length}`);
        oldPhotoToRemove = row.photo;
    } else if (data.remove_photo === "true" && row.photo) {
        sets.push("photo = NULL");
        oldPhotoToRemove = row.photo;
    }

    if (sets.length > 0) {
        params.push(row.id);
        await query(
            `UPDATE items SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`,
            params
        );
        removePhoto(oldPhotoToRemove);
    }

    res.json({ item: toItem(await findItem(row.id), req.user) });
});

// DELETE /api/items/:id  (owner, or an admin removing spam)
router.delete("/:id", requireLogin, async (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const row = await findItem(id);
    if (!row) return res.status(404).json({ error: "Report not found." });
    if (row.user_id !== req.user.id && !req.user.is_admin) {
        return res.status(403).json({ error: "You can only delete your own reports." });
    }

    await query("DELETE FROM items WHERE id = $1", [row.id]);   // its chats are deleted with it
    removePhoto(row.photo);
    res.status(204).end();
});

// GET /api/items/:id/matches  (owner only: open reports from the other list that look similar)
router.get("/:id/matches", requireLogin, async (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const row = await findItem(id);
    if (!row) return res.status(404).json({ error: "Report not found." });
    if (row.user_id !== req.user.id) return res.status(403).json({ error: "Only the owner can see matches." });

    const opposite = row.type === "lost" ? "found" : "lost";
    const params = [opposite, req.user.id, row.category, row.location, row.happened_on];

    // Up to 5 words of 3+ letters from the title, e.g. "Black leather wallet"
    const words = [...new Set(row.title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])].slice(0, 5);
    const wordTests = words.map(word => {
        params.push(likePattern(word));
        return `(CASE WHEN i.title ILIKE $${params.length} THEN 1 ELSE 0 END)`;
    });
    const wordScore = wordTests.length ? wordTests.join(" + ") : "0";

    // Score: same category = 2, same place = 1, each shared title word = 1. Show score 2 and up.
    const result = await query(
        `SELECT * FROM (
             SELECT ${ITEM_COLUMNS},
                    (CASE WHEN i.category = $3 THEN 2 ELSE 0 END)
                  + (CASE WHEN lower(i.location) = lower($4) THEN 1 ELSE 0 END)
                  + ${wordScore} AS score
             ${ITEM_FROM}
             WHERE i.type = $1 AND i.status = 'open' AND i.user_id <> $2
         ) m
         WHERE m.score >= 2
         ORDER BY m.score DESC, abs(m.happened_on::date - $5::date), m.created_at DESC
         LIMIT 6`,
        params
    );

    res.json({ items: result.rows.map(match => toItem(match, req.user)) });
});

// POST /api/items/:id/conversations  -> open (or reuse) a private chat with the reporter
router.post("/:id/conversations", requireLogin, chatLimiter, async (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const row = await findItem(id);
    if (!row) return res.status(404).json({ error: "Report not found." });
    if (row.user_id === req.user.id) {
        return res.status(400).json({ error: "This is your own report." });
    }

    const existing = await query(
        "SELECT id FROM conversations WHERE item_id = $1 AND starter_id = $2",
        [row.id, req.user.id]
    );
    if (existing.rows[0]) return res.json({ conversation: { id: existing.rows[0].id } });

    if (row.status !== "open") {
        return res.status(400).json({ error: "This item has already been returned." });
    }
    const created = await query(
        `INSERT INTO conversations (item_id, starter_id) VALUES ($1, $2)
         ON CONFLICT (item_id, starter_id) DO UPDATE SET item_id = EXCLUDED.item_id
         RETURNING id`,
        [row.id, req.user.id]
    );
    res.status(201).json({ conversation: { id: created.rows[0].id } });
});

module.exports = { router, toItem, SELECT_ITEM };
