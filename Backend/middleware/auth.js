// ===== Who is logged in? =====
const { query } = require("../db");

// Runs on every /api request: if the session has a user id, load that user into req.user
async function loadUser(req, res, next) {
    req.user = null;
    const userId = req.session && req.session.userId;
    if (!userId) return next();

    const result = await query(
        "SELECT id, name, email, is_admin, email_verified_at IS NOT NULL AS email_verified FROM users WHERE id = $1",
        [userId]
    );
    if (result.rows[0]) {
        req.user = result.rows[0];
    } else {
        delete req.session.userId;   // the account was deleted
    }
    next();
}

// Put this in front of any route that needs an account
function requireLogin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: "Please log in first." });
    }
    next();
}

// Put this after requireLogin on anything that needs a confirmed email
// (reporting items, messaging). Fake email addresses never get past it.
function requireVerified(req, res, next) {
    if (!req.user.email_verified) {
        return res.status(403).json({ error: "Please confirm your email first.", code: "EMAIL_NOT_VERIFIED" });
    }
    next();
}

// "Sam Rivera" -> "Sam R." : the only part of a name other people see
function shortName(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "Someone";
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

module.exports = { loadUser, requireLogin, requireVerified, shortName };
