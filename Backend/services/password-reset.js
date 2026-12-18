// ===== Forgot your password? =====
// We email a 6-digit code. Typing it in proves the person can read that inbox, so they
// may choose a new password. Codes expire after 15 minutes and allow 5 wrong guesses.
const crypto = require("crypto");
const { query } = require("../db");
const { sendEmail } = require("./mailer");

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_WAIT_SECONDS = 60;

function hashCode(userId, code) {
    return crypto.createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

function newCode() {
    return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

function emailContent(name, code) {
    const first = String(name || "").trim().split(/\s+/)[0] || "there";
    const text =
        `Hi ${first},\n\n` +
        `Your iFOUND password reset code is: ${code}\n\n` +
        `Type it on the "Reset your password" page. It works for ${CODE_MINUTES} minutes.\n\n` +
        "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.";
    const html = `<!DOCTYPE html>
<html><body style="margin:0;background:#f7f5f9;font-family:Arial,Helvetica,sans-serif;color:#1d1526">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;overflow:hidden">
        <tr><td style="background:#1f0a2e;border-bottom:4px solid #ffbe1a;padding:18px 24px;color:#ffffff;font-size:22px;font-weight:800;letter-spacing:1px">iFOUND</td></tr>
        <tr><td style="padding:28px 24px 8px;font-size:16px">Hi ${escapeHtml(first)},</td></tr>
        <tr><td style="padding:0 24px;font-size:16px;line-height:1.5">Here is your code to reset your password:</td></tr>
        <tr><td align="center" style="padding:22px 24px">
          <div style="display:inline-block;background:#f3e8f8;color:#7a009a;border-radius:12px;padding:14px 26px;font-size:34px;font-weight:800;letter-spacing:10px;font-family:'Courier New',monospace">${code}</div>
        </td></tr>
        <tr><td style="padding:0 24px 24px;font-size:14px;line-height:1.5;color:#645a71">It works for ${CODE_MINUTES} minutes. If you didn't ask to reset your password, you can ignore this email. Your password stays the same.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
    return { text, html };
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// How long until this person may ask for another code (0 = now)
async function secondsUntilResend(userId) {
    const result = await query(
        `SELECT GREATEST(0, ceil($2 - extract(epoch FROM now() - sent_at)))::int AS wait
         FROM password_reset_codes WHERE user_id = $1`,
        [userId, RESEND_WAIT_SECONDS]
    );
    return result.rows[0] ? result.rows[0].wait : 0;
}

// Make a fresh code (replacing any old one) and email it
async function sendResetCode(user) {
    const code = newCode();
    await query(
        `INSERT INTO password_reset_codes (user_id, code_hash, expires_at, attempts, sent_at)
         VALUES ($1, $2, now() + make_interval(mins => $3), 0, now())
         ON CONFLICT (user_id) DO UPDATE
             SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at,
                 attempts = 0, sent_at = now()`,
        [user.id, hashCode(user.id, code), CODE_MINUTES]
    );
    const { text, html } = emailContent(user.name, code);
    await sendEmail({ to: user.email, toName: user.name, subject: `Your iFOUND reset code: ${code}`, text, html });
}

// Returns "ok", "wrong", "expired", "too_many" or "missing". A right code is used up.
async function useCode(userId, code) {
    const result = await query(
        "SELECT code_hash, expires_at < now() AS expired, attempts FROM password_reset_codes WHERE user_id = $1",
        [userId]
    );
    const row = result.rows[0];
    if (!row) return "missing";
    if (row.expired) return "expired";
    if (row.attempts >= MAX_ATTEMPTS) return "too_many";

    const matches = crypto.timingSafeEqual(Buffer.from(row.code_hash, "hex"), Buffer.from(hashCode(userId, code), "hex"));
    if (!matches) {
        await query("UPDATE password_reset_codes SET attempts = attempts + 1 WHERE user_id = $1", [userId]);
        return row.attempts + 1 >= MAX_ATTEMPTS ? "too_many" : "wrong";
    }

    await query("DELETE FROM password_reset_codes WHERE user_id = $1", [userId]);
    return "ok";
}

module.exports = { sendResetCode, secondsUntilResend, useCode, MAX_ATTEMPTS, RESEND_WAIT_SECONDS };
