// ===== Accounts: /api/auth/... =====
const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../db");
const {
    signupSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema, validate
} = require("../validation/schemas");
const { deliveryMode } = require("../services/mailer");
const { checkEmailDomain } = require("../services/email-check");
const {
    sendResetCode, secondsUntilResend, useCode, RESEND_WAIT_SECONDS
} = require("../services/password-reset");

const router = express.Router();
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 10;
const SESSION_COOKIE = "ifound.sid";

// Compared against when the email doesn't exist, so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const limiter = (minutes, limit, error) => rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error }
});

// Slow down people who guess passwords. Successful logins don't count.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many failed logins. Please wait 15 minutes and try again." }
});

const signupLimiter = limiter(60, Number(process.env.SIGNUP_RATE_LIMIT) || 20,
    "Too many sign-ups from this network. Please try again later.");

// Each reset email costs money and lands in someone's inbox: keep it to a few per network
const forgotLimiter = limiter(60, Number(process.env.FORGOT_RATE_LIMIT) || 10,
    "Too many reset emails from this network. Please try again later.");

// Guessing a 6-digit code: limited per code (5 tries) and here per network as well
const resetLimiter = limiter(15, Number(process.env.RESET_RATE_LIMIT) || 30,
    "Too many attempts. Please wait 15 minutes and try again.");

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

    // Does the part after the @ exist and take email? If DNS doesn't answer, let them in.
    const domain = await checkEmailDomain(data.email);
    if (domain === "no_domain") {
        const message = `"${data.email.split("@")[1]}" can't receive email. Check the address for typos.`;
        return res.status(400).json({ error: "Please check the highlighted fields.", fields: { email: message } });
    }
    if (domain === "unknown") {
        console.warn(`Could not check the email domain of a new sign-up (DNS didn't answer). Allowed it.`);
    }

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
            "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, is_admin",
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

// POST /api/auth/forgot-password  { email }  -> emails a 6-digit code if that account exists
// The answer is the same whether or not it exists, so nobody can test which emails have accounts.
router.post("/forgot-password", forgotLimiter, async (req, res) => {
    const { data, error } = validate(forgotPasswordSchema, req.body);
    if (error) return res.status(400).json(error);

    const result = await query("SELECT id, name, email FROM users WHERE email = $1", [data.email]);
    const user = result.rows[0];
    // Asked again within a minute: the code already sent still works, so just don't send another
    if (user && (await secondsUntilResend(user.id)) === 0) {
        try {
            await sendResetCode(user);
        } catch (err) {
            console.error("Could not send the password reset email:", err.message);
            return res.status(502).json({ error: "We couldn't send the email right now. Please try again in a minute." });
        }
    }
    res.json({ sent: true, retry_after: RESEND_WAIT_SECONDS });
});

// POST /api/auth/reset-password  { email, code, password }  -> new password, and you're logged in
router.post("/reset-password", resetLimiter, async (req, res) => {
    const { data, error } = validate(resetPasswordSchema, req.body);
    if (error) return res.status(400).json(error);

    const result = await query("SELECT id, name, email, is_admin FROM users WHERE email = $1", [data.email]);
    const user = result.rows[0];
    const outcome = user ? await useCode(user.id, data.code) : "wrong";

    const problems = {
        wrong: [400, "That code isn't right. Check the email and try again."],
        expired: [400, "This code has expired. Send yourself a new one."],
        too_many: [429, "Too many wrong codes. Send yourself a new one."],
        missing: [400, "That code isn't right. Check the email and try again."]
    };
    if (outcome !== "ok") {
        const [status, message] = problems[outcome];
        return res.status(status).json({ error: message, fields: { code: message }, reason: outcome });
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, user.id]);
    // Log out every other device: whoever knew the old password is out now
    await query("DELETE FROM sessions WHERE (sess->>'userId')::int = $1", [user.id]);
    await startSession(req, user.id);
    res.json({ user: publicUser(user) });
});

// GET /api/auth/me  -> { user } or { user: null }
// email_delivery says whether reset codes are really emailed or printed in the terminal (development)
router.get("/me", (req, res) => {
    res.json({ user: req.user ? publicUser(req.user) : null, email_delivery: deliveryMode() });
});

module.exports = { router, SESSION_COOKIE };
