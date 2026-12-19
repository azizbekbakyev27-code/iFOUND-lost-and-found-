// ===== Private chats between an owner and a finder: /api/conversations/... =====
// A conversation belongs to one item and two people: the item's owner and the person
// who started it. Nobody else can read it, and nobody's phone or email is ever shown.
const express = require("express");
const { query } = require("../db");
const { requireLogin, shortName } = require("../middleware/auth");
const { photoUrl } = require("../middleware/upload");
const { messageLimiter } = require("../middleware/limits");
const { idSchema, messageSchema, validate } = require("../validation/schemas");

const router = express.Router();
router.use(requireLogin);

// Returns the conversation only if this user is one of its two people
async function loadConversation(rawId, user) {
    const id = idSchema.safeParse(rawId);
    if (!id.success) return null;
    const result = await query(
        `SELECT c.id, c.item_id, c.starter_id, c.created_at,
                i.user_id AS owner_id, i.title AS item_title, i.type AS item_type,
                i.status AS item_status, i.photo AS item_photo,
                owner.name AS owner_name, starter.name AS starter_name
         FROM conversations c
         JOIN items i ON i.id = c.item_id
         JOIN users owner ON owner.id = i.user_id
         JOIN users starter ON starter.id = c.starter_id
         WHERE c.id = $1`,
        [id.data]
    );
    const row = result.rows[0];
    if (!row || (row.starter_id !== user.id && row.owner_id !== user.id)) return null;
    return row;
}

function toConversation(row, user) {
    const iAmOwner = row.owner_id === user.id;
    return {
        id: row.id,
        item: {
            id: row.item_id,
            title: row.item_title,
            type: row.item_type,
            status: row.item_status,
            photo_url: photoUrl(row.item_photo)
        },
        other: { name: shortName(iAmOwner ? row.starter_name : row.owner_name) },
        i_am_owner: iAmOwner
    };
}

function toMessage(row, user) {
    return { id: row.id, body: row.body, created_at: row.created_at, mine: row.sender_id === user.id };
}

// GET /api/conversations  -> my chats, most recent activity first
router.get("/", async (req, res) => {
    const me = req.user.id;
    const result = await query(
        `SELECT c.id, c.item_id, c.starter_id, c.created_at,
                i.user_id AS owner_id, i.title AS item_title, i.type AS item_type,
                i.status AS item_status, i.photo AS item_photo,
                owner.name AS owner_name, starter.name AS starter_name,
                last.body AS last_body, last.created_at AS last_at, last.sender_id AS last_sender_id,
                (SELECT count(*)::int FROM messages m
                 WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread
         FROM conversations c
         JOIN items i ON i.id = c.item_id
         JOIN users owner ON owner.id = i.user_id
         JOIN users starter ON starter.id = c.starter_id
         LEFT JOIN LATERAL (
             SELECT body, created_at, sender_id FROM messages m
             WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1
         ) last ON true
         WHERE c.starter_id = $1 OR i.user_id = $1
         ORDER BY COALESCE(last.created_at, c.created_at) DESC, c.id DESC`,
        [me]
    );

    res.json({
        conversations: result.rows.map(row => ({
            ...toConversation(row, req.user),
            last_message: row.last_body === null ? null : {
                body: row.last_body,
                created_at: row.last_at,
                mine: row.last_sender_id === me
            },
            unread: row.unread
        }))
    });
});

// GET /api/conversations/:id  -> who and what this chat is about
router.get("/:id", async (req, res) => {
    const row = await loadConversation(req.params.id, req.user);
    if (!row) return res.status(404).json({ error: "Conversation not found." });
    res.json({ conversation: toConversation(row, req.user) });
});

// GET /api/conversations/:id/messages?after=42  -> messages newer than id 42.
// The chat page calls this every few seconds. It also marks the other person's messages read.
router.get("/:id/messages", async (req, res) => {
    const row = await loadConversation(req.params.id, req.user);
    if (!row) return res.status(404).json({ error: "Conversation not found." });

    const after = Number.parseInt(req.query.after, 10);
    const afterId = Number.isFinite(after) && after > 0 ? after : 0;

    const result = await query(
        `SELECT id, sender_id, body, created_at FROM messages
         WHERE conversation_id = $1 AND id > $2
         ORDER BY id ASC
         LIMIT 200`,
        [row.id, afterId]
    );
    await query(
        `UPDATE messages SET read_at = now()
         WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
        [row.id, req.user.id]
    );

    res.json({ messages: result.rows.map(message => toMessage(message, req.user)) });
});

// POST /api/conversations/:id/messages  { body }
router.post("/:id/messages", messageLimiter, async (req, res) => {
    const row = await loadConversation(req.params.id, req.user);
    if (!row) return res.status(404).json({ error: "Conversation not found." });

    const { data, error } = validate(messageSchema, req.body);
    if (error) return res.status(400).json(error);

    const result = await query(
        `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)
         RETURNING id, sender_id, body, created_at`,
        [row.id, req.user.id, data.body]
    );
    res.status(201).json({ message: toMessage(result.rows[0], req.user) });
});

module.exports = { router };
