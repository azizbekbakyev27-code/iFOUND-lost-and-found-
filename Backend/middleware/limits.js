// ===== Spam limits for logged-in people =====
// Counted per account, not per network: many people share one station's Wi-Fi.
// Put these after requireLogin, because they need to know who is asking.
const { rateLimit } = require("express-rate-limit");

function perPerson(minutes, limit, error) {
    return rateLimit({
        windowMs: minutes * 60 * 1000,
        limit,
        keyGenerator: req => `user:${req.user.id}`,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: { error }
    });
}

const reportLimiter = perPerson(60, Number(process.env.REPORT_RATE_LIMIT) || 20,
    "You've posted a lot of reports in the last hour. Please try again later.");

const editLimiter = perPerson(60, Number(process.env.EDIT_RATE_LIMIT) || 60,
    "You've made a lot of changes in the last hour. Please try again later.");

const chatLimiter = perPerson(60, Number(process.env.CHAT_RATE_LIMIT) || 20,
    "You've started a lot of chats in the last hour. Please try again later.");

const messageLimiter = perPerson(10, Number(process.env.MESSAGE_RATE_LIMIT) || 60,
    "You're sending messages very quickly. Please wait a few minutes and try again.");

module.exports = { reportLimiter, editLimiter, chatLimiter, messageLimiter };
