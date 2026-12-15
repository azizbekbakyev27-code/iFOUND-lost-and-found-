// ===== Accounts: /api/auth/... =====
const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../db");
const { requireLogin } = require("../middleware/auth");
const { signupSchema, loginSchema, verifyCodeSchema, validate } = require("../validation/schemas");
const { deliveryMode } = require("../services/mailer");
const {
    sendVerificationCode, secondsUntilResend, checkCode, RESEND_WAIT_SECONDS
} = require("../services/email-verification");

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

// Guessing a 6-digit code: limited per code (5 tries) and here per network as well
const verifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.VERIFY_RATE_LIMIT) || 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Please wait 15 minutes and try again." }
});

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        is_admin: user.is_admin,
        email_verified: Boolean(user.email_verified)
    };
}

// Send the code, but never let an email problem break sign-up: the person can ask again
async function trySendCode(user) {
    try {
        await sendVerificationCode(user);
        return true;
    } catch (err) {
        console.error("Could not send the verification email:", err.message);
        return false;
    }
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
             RETURNING id, name, email, is_admin, false AS email_verified`,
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
    const emailSent = await trySendCode(user);
    res.status(201).json({ user: publicUser(user), email_sent: emailSent });
});

// POST /api/auth/login  { email, password }
router.post("/login", loginLimiter, async (req, res) => {
    const { data, error } = validate(loginSchema, req.body);
    if (error) return res.status(400).json(error);

    const result = await query(
        `SELECT id, name, email, is_admin, password_hash, email_verified_at IS NOT NULL AS email_verified
         FROM users WHERE email = $1`,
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

// POST /api/auth/verify-email  { code }  -> confirms the email with the 6-digit code
router.post("/verify-email", requireLogin, verifyLimiter, async (req, res) => {
    if (req.user.email_verified) return res.json({ user: publicUser(req.user) });

    const { data, error } = validate(verifyCodeSchema, req.body);
    if (error) return res.status(400).json(error);

    const outcome = await checkCode(req.user.id, data.code);
    const problems = {
        wrong: [400, "That code isn't right. Check the email and try again."],
        expired: [400, "This code has expired. Send yourself a new one."],
        too_many: [429, "Too many wrong codes. Send yourself a new one."],
        missing: [400, "There's no code waiting for this account. Send yourself a new one."]
    };
    if (outcome !== "ok") {
        const [status, message] = problems[outcome];
        return res.status(status).json({ error: message, fields: { code: message }, reason: outcome });
    }
    res.json({ user: publicUser({ ...req.user, email_verified: true }) });
});

// POST /api/auth/resend-code  -> emails a new code (at most once a minute)
router.post("/resend-code", requireLogin, async (req, res) => {
    if (req.user.email_verified) {
        return res.status(400).json({ error: "Your email is already confirmed." });
    }
    const wait = await secondsUntilResend(req.user.id);
    if (wait > 0) {
        return res.status(429).json({ error: `Please wait ${wait} seconds before asking for a new code.`, retry_after: wait });
    }
    const sent = await trySendCode(req.user);
    if (!sent) {
        return res.status(502).json({ error: "We couldn't send the email right now. Please try again in a minute." });
    }
    res.json({ sent: true, retry_after: RESEND_WAIT_SECONDS });
});

// GET /api/auth/me  -> { user } or { user: null }
// email_delivery says whether codes are really emailed or printed in the terminal (development)
router.get("/me", (req, res) => {
    res.json({ user: req.user ? publicUser(req.user) : null, email_delivery: deliveryMode() });
});

module.exports = { router, SESSION_COOKIE };
