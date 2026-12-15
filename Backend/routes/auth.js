// ===== Accounts: /api/auth/... =====
const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../db");
const { signupSchema, loginSchema, validate } = require("../validation/schemas");

const router = express.Router();
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 10;
const SESSION_COOKIE = "ifound.sid";

// Compared against when the email doesn't exist, so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

// Slow down people who guess passwords. Successful logins don't count.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many failed logins. Please wait 15 minutes and try again." }
});

const signupLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: Number(process.env.SIGNUP_RATE_LIMIT) || 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many sign-ups from this network. Please try again later." }
});

function publicUser(user) {
    return { id: user.id, name: user.name, email: user.email, is_admin: user.is_admin };
}

// A fresh session id on login stops someone reusing an id they planted earlier
function startSession(req, userId) {
    return new Promise((resolve, reject) => {
        req.session.regenerate(err => {
            if (err) return reject(err);
            req.session.userId = userId;
            req.session.save(saveErr => (saveErr ? reject(saveErr) : resolve()));
        });
    });
}

// POST /api/auth/signup  { name, email, password }
router.post("/signup", signupLimiter, async (req, res) => {
    const { data, error } = validate(signupSchema, req.body);
    if (error) return res.status(400).json(error);

    const taken = await query("SELECT 1 FROM users WHERE email = $1", [data.email]);
    if (taken.rows.length > 0) {
        return res.status(409).json({
            error: "An account with this email already exists.",
            fields: { email: "An account with this email already exists. Try logging in." }
        });
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    let user;
    try {
        const result = await query(
            `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
             RETURNING id, name, email, is_admin`,
            [data.name, data.email, passwordHash]
        );
        user = result.rows[0];
    } catch (err) {
        if (err.code === "23505") {   // unique email: two sign-ups at the same moment
            return res.status(409).json({ error: "An account with this email already exists." });
        }
        throw err;
    }

    await startSession(req, user.id);
    res.status(201).json({ user: publicUser(user) });
});

// POST /api/auth/login  { email, password }
router.post("/login", loginLimiter, async (req, res) => {
    const { data, error } = validate(loginSchema, req.body);
    if (error) return res.status(400).json(error);

    const result = await query(
        "SELECT id, name, email, is_admin, password_hash FROM users WHERE email = $1",
        [data.email]
    );
    const user = result.rows[0];
    const passwordOk = await bcrypt.compare(data.password, user ? user.password_hash : DUMMY_HASH);

    if (!user || !passwordOk) {
        // The same message for both, so nobody can find out which emails have accounts
        return res.status(401).json({ error: "Email or password is wrong." });
    }

    await startSession(req, user.id);
    res.json({ user: publicUser(user) });
});

// POST /api/auth/logout
router.post("/logout", (req, res, next) => {
    req.session.destroy(err => {
        if (err) return next(err);
        res.clearCookie(SESSION_COOKIE);
        res.status(204).end();
    });
});

// GET /api/auth/me  -> { user } or { user: null }
router.get("/me", (req, res) => {
    res.json({ user: req.user ? publicUser(req.user) : null });
});

module.exports = { router, SESSION_COOKIE };
