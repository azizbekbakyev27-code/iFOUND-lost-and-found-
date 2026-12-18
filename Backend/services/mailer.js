// ===== Sending emails =====
// Three ways, picked automatically:
//   - BREVO_API_KEY is set  -> real emails through Brevo's API (brevo.com)
//   - no key (development)  -> the email is printed in the server's terminal instead
//   - NODE_ENV=test         -> kept in `outbox` so the tests can read the code
// Swapping Brevo for another service only means changing sendWithBrevo().

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const outbox = [];

function deliveryMode() {
    if (process.env.NODE_ENV === "test") return "test";
    return process.env.BREVO_API_KEY ? "brevo" : "console";
}

// Called once at start-up: stop early with a clear message if the settings don't make sense
function checkEmailSettings() {
    const mode = deliveryMode();
    if (mode === "brevo" && !process.env.EMAIL_FROM) {
        throw new Error("BREVO_API_KEY is set but EMAIL_FROM is missing. Add the sender address you confirmed in Brevo to .env.");
    }
    if (mode === "console" && process.env.NODE_ENV === "production") {
        throw new Error("BREVO_API_KEY is missing. The real site must be able to send password reset emails.");
    }
    return mode === "brevo"
        ? `sent with Brevo from ${process.env.EMAIL_FROM}`
        : "printed in this terminal (set BREVO_API_KEY in .env to send real emails)";
}

async function sendWithBrevo({ to, toName, subject, text, html }) {
    const response = await fetch(BREVO_URL, {
        method: "POST",
        headers: {
            "api-key": process.env.BREVO_API_KEY,
            "content-type": "application/json",
            accept: "application/json"
        },
        body: JSON.stringify({
            sender: { name: process.env.EMAIL_FROM_NAME || "iFOUND", email: process.env.EMAIL_FROM },
            to: [{ email: to, name: toName || to }],
            subject,
            textContent: text,
            htmlContent: html
        }),
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new Error(`Brevo refused the email (HTTP ${response.status}): ${detail}`);
    }
}

async function sendEmail(message) {
    const mode = deliveryMode();
    if (mode === "test") {
        outbox.push(message);
        return;
    }
    if (mode === "console") {
        console.log(`\n----- Email (not sent: no BREVO_API_KEY) -----\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n----------------------------------------------\n`);
        return;
    }
    await sendWithBrevo(message);
}

module.exports = { sendEmail, deliveryMode, checkEmailSettings, outbox };
