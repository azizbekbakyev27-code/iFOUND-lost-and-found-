// ===== Is this a real email address? =====
// At sign-up we ask the internet (DNS) whether the part after the @ can receive email.
// "anna@gmail.com" passes; "anna@gmail.cmo" or "anna@asdfgh.xyz" don't.
// This catches typos and made-up domains without sending anything. It can't tell
// whether the mailbox itself exists: only an email could prove that, and we only
// send one when someone forgets their password.
const dns = require("dns");

// Tests swap this for a fake, so they don't need the internet
let resolver = new dns.promises.Resolver({ timeout: 3000, tries: 2 });

// Answers that mean "this name doesn't exist" or "it has nothing for email"
const NOT_FOUND = new Set([dns.NOTFOUND, dns.NODATA]);

async function has(lookup) {
    try {
        const records = await lookup();
        return records.length > 0 ? "yes" : "no";
    } catch (err) {
        return NOT_FOUND.has(err.code) ? "no" : "unknown";
    }
}

// Returns "ok", "no_domain" (it doesn't exist or can't take email) or "unknown" (DNS didn't answer)
async function checkEmailDomain(email) {
    const domain = String(email).split("@").pop().toLowerCase();

    let mx;
    try {
        mx = await resolver.resolveMx(domain);
    } catch (err) {
        if (!NOT_FOUND.has(err.code)) return "unknown";
        mx = [];
    }
    // A single MX record pointing at "." means "this domain never takes email" (RFC 7505)
    if (mx.length === 1 && mx[0].exchange === "") return "no_domain";
    if (mx.length > 0) return "ok";

    // No MX record: email still goes to the domain's own address, if it has one (RFC 5321)
    const ipv4 = await has(() => resolver.resolve4(domain));
    if (ipv4 === "yes") return "ok";
    const ipv6 = await has(() => resolver.resolve6(domain));
    if (ipv6 === "yes") return "ok";
    return ipv4 === "unknown" || ipv6 === "unknown" ? "unknown" : "no_domain";
}

function useResolver(fake) {
    resolver = fake;
}

module.exports = { checkEmailDomain, useResolver };
