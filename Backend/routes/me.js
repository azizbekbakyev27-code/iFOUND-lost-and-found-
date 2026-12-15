// ===== Things about the logged-in person: /api/me/... =====
const express = require("express");
const { query } = require("../db");
const { requireLogin } = require("../middleware/auth");
const { toItem, SELECT_ITEM } = require("./items");

const router = express.Router();
router.use(requireLogin);

// GET /api/me/items  -> my reports, newest first, with how many unread messages each has
router.get("/items", async (req, res) => {
    const result = await query(
        `SELECT r.*,
                (SELECT count(*)::int
                 FROM messages m JOIN conversations c ON c.id = m.conversation_id
                 WHERE c.item_id = r.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread,
                (SELECT count(*)::int FROM conversations c WHERE c.item_id = r.id) AS chats
         FROM (${SELECT_ITEM} WHERE i.user_id = $1) r
         ORDER BY r.created_at DESC, r.id DESC`,
        [req.user.id]
    );
    res.json({
        items: result.rows.map(row => ({ ...toItem(row, req.user), unread: row.unread, chats: row.chats }))
    });
});

// GET /api/me/unread  -> { count } for the badge on the Messages tab
router.get("/unread", async (req, res) => {
    const result = await query(
        `SELECT count(*)::int AS count
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         JOIN items i ON i.id = c.item_id
         WHERE (c.starter_id = $1 OR i.user_id = $1)
           AND m.sender_id <> $1
           AND m.read_at IS NULL`,
        [req.user.id]
    );
    res.json({ count: result.rows[0].count });
});

module.exports = { router };
