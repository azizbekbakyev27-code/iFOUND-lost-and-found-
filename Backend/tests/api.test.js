// ===== API tests =====
// Run with: npm test
// Uses a fresh in-memory database and a temporary uploads folder, so nothing real is touched.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.PGLITE_DIR = "memory";
process.env.SESSION_SECRET = "test-secret";
process.env.BCRYPT_ROUNDS = "4";                 // fast hashing, only for tests
process.env.LOGIN_RATE_LIMIT = "1000";
process.env.SIGNUP_RATE_LIMIT = "1000";
process.env.FORGOT_RATE_LIMIT = "1000";
process.env.RESET_RATE_LIMIT = "1000";
delete process.env.DATABASE_URL;
const UPLOADS = fs.mkdtempSync(path.join(os.tmpdir(), "ifound-uploads-"));
process.env.UPLOADS_DIR = UPLOADS;

const request = require("supertest");
const sharp = require("sharp");
const { createApp } = require("../app");
const { initDb, closeDb, query } = require("../db");
const { outbox } = require("../services/mailer");
const { useResolver } = require("../services/email-check");

// A pretend DNS, so the tests don't need the internet. Every other domain doesn't exist.
function dnsError(code) {
    return Object.assign(new Error(code), { code });
}
useResolver({
    async resolveMx(domain) {
        if (domain === "example.test") return [{ exchange: "mx.example.test", priority: 10 }];
        if (domain === "no-mail.test") return [{ exchange: "", priority: 0 }];   // "never takes email"
        if (domain === "dns-down.test") throw dnsError("ETIMEOUT");
        if (domain === "a-only.test") throw dnsError("ENODATA");
        throw dnsError("ENOTFOUND");
    },
    async resolve4(domain) {
        if (domain === "a-only.test") return ["192.0.2.10"];
        throw dnsError("ENOTFOUND");
    },
    async resolve6() {
        throw dnsError("ENOTFOUND");
    }
});

// The smallest valid PNG: 1x1 pixel
const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
);

let app;
before(async () => {
    await initDb();
    app = createApp();
});
after(async () => {
    await closeDb();
    fs.rmSync(UPLOADS, { recursive: true, force: true });
});

// The newest code emailed to this address (tests keep emails in the mailer's outbox)
function lastCodeFor(email) {
    const mail = [...outbox].reverse().find(m => m.to === email.toLowerCase());
    assert.ok(mail, `no email was sent to ${email}`);
    return mail.subject.match(/(\d{6})$/)[1];
}

async function signUp(name, email) {
    const agent = request.agent(app);   // an agent keeps the login cookie, like a browser
    const res = await agent.post("/api/auth/signup").send({ name, email, password: "correct horse 1" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return agent;
}

function report(agent, fields, withPhoto = false) {
    const req = agent.post("/api/items");
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    if (withPhoto) req.attach("photo", PNG, { filename: "../../evil name.png", contentType: "image/png" });
    return req;
}

const WALLET_FOUND = {
    type: "found", title: "Black leather wallet", category: "wallet",
    description: "Found on a bench near the ticket machines.", location: "Central Station",
    happened_on: "2026-11-30"
};
const WALLET_LOST = {
    type: "lost", title: "Lost my black wallet", category: "wallet",
    description: "Black wallet with a bus pass inside.", location: "Central Station",
    happened_on: "2026-11-29"
};

let sam, aziz, lena;
let foundId, lostId, conversationId;

test("visitors are not logged in", async () => {
    const res = await request(app).get("/api/auth/me");
    assert.equal(res.status, 200);
    assert.equal(res.body.user, null);
});

test("sign-up checks every field", async () => {
    const res = await request(app).post("/api/auth/signup").send({ name: "A", email: "nope", password: "short" });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.name);
    assert.ok(res.body.fields.email);
    assert.ok(res.body.fields.password);
});

test("sign-up logs you in, and an email can only be used once", async () => {
    sam = await signUp("Sam Rivera", "Sam@Example.test");
    const me = await sam.get("/api/auth/me");
    assert.equal(me.body.user.name, "Sam Rivera");
    assert.equal(me.body.user.email, "sam@example.test", "emails are stored in lower case");
    assert.equal(me.body.user.password_hash, undefined);

    const again = await request(app).post("/api/auth/signup")
        .send({ name: "Sam Again", email: "sam@example.test", password: "another pass 2" });
    assert.equal(again.status, 409);

    aziz = await signUp("Aziz Karimov", "aziz@example.test");
    lena = await signUp("Lena", "lena@example.test");
});

test("sign-up refuses email addresses whose domain can't receive email", async () => {
    const before = outbox.length;
    const signUpWith = email => request(app).post("/api/auth/signup")
        .send({ name: "Mia Lopez", email, password: "correct horse 1" });

    for (const email of ["mia@made-up-domain.test", "mia@no-mail.test"]) {
        const res = await signUpWith(email);
        assert.equal(res.status, 400, email);
        assert.match(res.body.fields.email, /can't receive email/);
    }
    // A domain with no MX record but its own address still takes email (RFC 5321)
    await signUpWith("mia@a-only.test").expect(201);
    // If DNS doesn't answer, nobody is locked out
    await signUpWith("mia@dns-down.test").expect(201);

    assert.equal(outbox.length, before, "sign-up sends no email and asks for no code");
});

test("log out, then log in with the right password only", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "lena@example.test", password: "correct horse 1" }).expect(200);
    assert.equal((await agent.get("/api/auth/me")).body.user.name, "Lena");

    await agent.post("/api/auth/logout").expect(204);
    assert.equal((await agent.get("/api/auth/me")).body.user, null);

    const wrong = await agent.post("/api/auth/login").send({ email: "lena@example.test", password: "wrong" });
    assert.equal(wrong.status, 401);
    const unknown = await agent.post("/api/auth/login").send({ email: "who@example.test", password: "wrong" });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error, wrong.body.error, "same message: don't reveal which emails exist");
});


test("forgot password: a code from the inbox sets a new password and logs out other devices", async () => {
    const mia = await signUp("Mia Lopez", "mia@example.test");   // her logged-in phone
    const browser = request.agent(app);                           // a computer where she forgot it

    // Unknown emails get the same answer, but no email is sent
    const before = outbox.length;
    const unknown = await browser.post("/api/auth/forgot-password").send({ email: "nobody@example.test" });
    assert.equal(unknown.status, 200);
    assert.equal(outbox.length, before);
    await browser.post("/api/auth/forgot-password").send({ email: "not an email" }).expect(400);

    await browser.post("/api/auth/forgot-password").send({ email: "Mia@Example.test" }).expect(200);
    const firstCode = lastCodeFor("mia@example.test");
    const mail = outbox[outbox.length - 1];
    assert.match(mail.text, new RegExp(firstCode));
    assert.match(mail.html, new RegExp(firstCode));

    // Asking again straight away doesn't send another email
    await browser.post("/api/auth/forgot-password").send({ email: "mia@example.test" }).expect(200);
    assert.equal(lastCodeFor("mia@example.test"), firstCode);
    assert.equal(outbox.length, before + 1);

    const reset = body => browser.post("/api/auth/reset-password")
        .send({ email: "mia@example.test", password: "brand new pass 3", ...body });

    // A bad new password is refused without using up a try
    const short = await reset({ code: firstCode, password: "short" });
    assert.equal(short.status, 400);
    assert.ok(short.body.fields.password);

    // Wrong codes: a few are allowed, the fifth locks this code
    const wrongCode = String((Number(firstCode) + 1) % 1000000).padStart(6, "0");
    await reset({ code: "12345" }).expect(400);   // not 6 digits
    for (let i = 1; i <= 4; i++) {
        const wrong = await reset({ code: wrongCode });
        assert.equal(wrong.status, 400);
        assert.equal(wrong.body.reason, "wrong");
    }
    assert.equal((await reset({ code: wrongCode })).status, 429);
    assert.equal((await reset({ code: firstCode })).status, 429, "even the right code is refused once the code is locked");

    // A minute later a new code can be sent, and the old one no longer works
    await query("UPDATE password_reset_codes SET sent_at = now() - interval '2 minutes'");
    await browser.post("/api/auth/forgot-password").send({ email: "mia@example.test" }).expect(200);
    const secondCode = lastCodeFor("mia@example.test");
    if (secondCode !== firstCode) await reset({ code: firstCode }).expect(400);

    // A code for one account doesn't work for another
    await browser.post("/api/auth/reset-password")
        .send({ email: "lena@example.test", code: secondCode, password: "brand new pass 3" }).expect(400);

    const ok = await reset({ code: ` ${secondCode.slice(0, 3)} ${secondCode.slice(3)} ` });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await browser.get("/api/auth/me")).body.user.email, "mia@example.test", "logged in afterwards");
    assert.equal((await mia.get("/api/auth/me")).body.user, null, "the other device is logged out");

    // The code is used up, the old password is gone, the new one works
    await reset({ code: secondCode }).expect(400);
    const stored = await query("SELECT count(*)::int AS n FROM password_reset_codes");
    assert.equal(stored.rows[0].n, 0, "used codes are deleted");
    await request(app).post("/api/auth/login").send({ email: "mia@example.test", password: "correct horse 1" }).expect(401);
    await request(app).post("/api/auth/login").send({ email: "mia@example.test", password: "brand new pass 3" }).expect(200);
});

test("only logged-in people can report, and no photo is kept for a refused report", async () => {
    const anonymous = await report(request(app), WALLET_FOUND, true);
    assert.equal(anonymous.status, 401);

    const bad = await report(aziz, { ...WALLET_FOUND, title: "", happened_on: "2999-01-01" }, true);
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.title);
    assert.ok(bad.body.fields.happened_on);
    assert.equal(fs.readdirSync(UPLOADS).length, 0);
});

test("a photo must be an image", async () => {
    const res = await aziz.post("/api/items")
        .field("type", "found")
        .attach("photo", Buffer.from("not an image"), { filename: "notes.txt", contentType: "text/plain" });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.photo);
});

test("a file that only claims to be an image is refused", async () => {
    const before = fs.readdirSync(UPLOADS).length;
    const res = await report(sam, WALLET_FOUND)
        .attach("photo", Buffer.from("<script>alert(1)</script>"), { filename: "a.jpg", contentType: "image/jpeg" });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.photo);
    assert.equal(fs.readdirSync(UPLOADS).length, before, "nothing is saved");
});

test("saved photos lose their GPS location, stay the right way up and keep their format", async () => {
    const pat = await signUp("Pat Doe", "pat@example.test");
    const upload = async (buffer, type) => {
        const res = await report(pat, WALLET_LOST).attach("photo", buffer, { filename: "photo", contentType: type });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        const url = res.body.item.photo_url;
        const saved = fs.readFileSync(path.join(UPLOADS, path.basename(url)));
        await pat.delete(`/api/items/${res.body.item.id}`).expect(204);
        return { url, saved, meta: await sharp(saved).metadata() };
    };
    const blank = (width, height) => sharp({ create: { width, height, channels: 3, background: "red" } });

    // Like a phone photo: lying on its side, with a location and the phone's name inside
    const exif = { IFD0: { Model: "SecretPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 18/1 0/1" } };
    for (const format of ["jpeg", "png", "webp"]) {
        const original = await blank(2400, 1200).withMetadata({ orientation: 6 }).withExifMerge(exif).toFormat(format).toBuffer();
        assert.ok((await sharp(original).metadata()).exif, `${format}: the test photo really has hidden details`);
        assert.ok(original.includes("SecretPhone"));

        const { url, saved, meta } = await upload(original, `image/${format}`);
        assert.equal(meta.exif, undefined, `${format}: hidden details are gone`);
        assert.equal(saved.includes("SecretPhone"), false);
        assert.equal(meta.format, format);
        assert.ok(url.endsWith(format === "jpeg" ? ".jpg" : `.${format}`));
        assert.deepEqual([meta.width, meta.height], [1000, 2000], "turned upright and scaled down");
    }

    // Moving GIFs keep moving
    const frames = await Promise.all(["red", "blue"].map(background =>
        sharp({ create: { width: 20, height: 10, channels: 3, background } }).png().toBuffer()));
    const gif = await sharp(frames, { join: { animated: true } }).gif().toBuffer();
    const animated = await upload(gif, "image/gif");
    assert.equal(animated.meta.format, "gif");
    assert.equal(animated.meta.pages, 2);
});

test("one account can't flood the site with reports or messages", async () => {
    const spammer = await signUp("Spam Bot", "spam@example.test");
    const ids = [];
    for (let i = 0; i < 20; i++) {
        const res = await report(spammer, { ...WALLET_LOST, title: `Spam ${i}` });
        assert.equal(res.status, 201);
        ids.push(res.body.item.id);
    }
    const blocked = await report(spammer, WALLET_LOST);
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.error, /a lot of reports/);

    // Only that account is slowed down, even on the same network
    const other = await signUp("Nora", "nora@example.test");
    const allowed = await report(other, WALLET_LOST);
    assert.equal(allowed.status, 201);

    const chat = await spammer.post(`/api/items/${allowed.body.item.id}/conversations`).expect(201);
    const messages = `/api/conversations/${chat.body.conversation.id}/messages`;
    for (let i = 0; i < 60; i++) await spammer.post(messages).send({ body: "buy now" }).expect(201);
    await spammer.post(messages).send({ body: "buy now" }).expect(429);
    await other.post(messages).send({ body: "Please stop." }).expect(201);

    // Leave the lists as the next tests expect them
    for (const id of ids) await spammer.delete(`/api/items/${id}`).expect(204);
    await other.delete(`/api/items/${allowed.body.item.id}`).expect(204);
});

test("reporting a found item with a photo", async () => {
    const res = await report(aziz, WALLET_FOUND, true);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const item = res.body.item;
    foundId = item.id;
    assert.equal(item.status, "open");
    assert.equal(item.happened_on, "2026-11-30");
    assert.equal(item.owner.name, "Aziz K.", "others only see first name and initial");
    assert.equal(item.is_owner, true);
    assert.match(item.photo_url, /^\/uploads\/[0-9a-f-]{36}\.png$/, "the server picks a safe file name");

    const photo = await request(app).get(item.photo_url);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers["content-type"], "image/png");
});

test("browsing, searching and filtering", async () => {
    const lost = await report(sam, WALLET_LOST);
    assert.equal(lost.status, 201);
    lostId = lost.body.item.id;
    await report(sam, { ...WALLET_LOST, title: "Red umbrella", category: "other", location: "Metro Line 2" }).expect(201);

    const found = await request(app).get("/api/items?type=found");
    assert.equal(found.body.total, 1);
    assert.equal(found.body.items[0].is_owner, false);

    const lostList = await request(app).get("/api/items?type=lost");
    assert.equal(lostList.body.total, 2);
    assert.equal(lostList.body.items[0].title, "Red umbrella", "newest first");

    const search = await request(app).get("/api/items?type=lost&q=umbrella");
    assert.deepEqual(search.body.items.map(i => i.title), ["Red umbrella"]);
    const byPlace = await request(app).get("/api/items?type=lost&q=metro");
    assert.equal(byPlace.body.total, 1);
    const wildcard = await request(app).get("/api/items?type=lost&q=%25");
    assert.equal(wildcard.body.total, 0, "% is searched as text, not as a wildcard");

    const byCategory = await request(app).get("/api/items?type=lost&category=wallet");
    assert.equal(byCategory.body.total, 1);

    const invalid = await request(app).get("/api/items?type=banana");
    assert.equal(invalid.status, 400);
});

test("one report, or a clear 404", async () => {
    const res = await request(app).get(`/api/items/${foundId}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.item.title, "Black leather wallet");
    assert.equal(res.body.item.email, undefined);
    await request(app).get("/api/items/99999").expect(404);
    await request(app).get("/api/items/abc").expect(404);
});

test("only the owner can edit; marking returned hides it from the open list", async () => {
    const stranger = await sam.patch(`/api/items/${foundId}`).send({ title: "Mine now" });
    assert.equal(stranger.status, 403);

    const edit = await aziz.patch(`/api/items/${foundId}`).send({ location: "Central Station, platform 3" });
    assert.equal(edit.status, 200);
    assert.equal(edit.body.item.location, "Central Station, platform 3");

    const bad = await aziz.patch(`/api/items/${foundId}`).send({ status: "maybe" });
    assert.equal(bad.status, 400);
});

test("possible matches come from the other list", async () => {
    const res = await sam.get(`/api/items/${lostId}/matches`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items.map(i => i.id), [foundId]);

    await aziz.get(`/api/items/${lostId}/matches`).expect(403);
});

test("a private chat between the owner and the finder", async () => {
    await aziz.post(`/api/items/${foundId}/conversations`).expect(400);   // your own report

    const start = await sam.post(`/api/items/${foundId}/conversations`);
    assert.equal(start.status, 201);
    conversationId = start.body.conversation.id;
    const again = await sam.post(`/api/items/${foundId}/conversations`);
    assert.equal(again.body.conversation.id, conversationId, "one chat per item and person");

    await sam.post(`/api/conversations/${conversationId}/messages`).send({ body: "  " }).expect(400);
    const first = await sam.post(`/api/conversations/${conversationId}/messages`).send({ body: "Hi, I think that's my wallet." });
    assert.equal(first.status, 201);
    assert.equal(first.body.message.mine, true);

    // The owner sees one unread message
    assert.equal((await aziz.get("/api/me/unread")).body.count, 1);
    const list = await aziz.get("/api/conversations");
    assert.equal(list.body.conversations.length, 1);
    assert.equal(list.body.conversations[0].other.name, "Sam R.");
    assert.equal(list.body.conversations[0].unread, 1);
    assert.equal(list.body.conversations[0].i_am_owner, true);

    // Reading the messages marks them read
    const thread = await aziz.get(`/api/conversations/${conversationId}/messages`);
    assert.deepEqual(thread.body.messages.map(m => [m.body, m.mine]), [["Hi, I think that's my wallet.", false]]);
    assert.equal((await aziz.get("/api/me/unread")).body.count, 0);

    const reply = await aziz.post(`/api/conversations/${conversationId}/messages`).send({ body: "What's inside it?" });
    const newer = await sam.get(`/api/conversations/${conversationId}/messages?after=${first.body.message.id}`);
    assert.deepEqual(newer.body.messages.map(m => m.id), [reply.body.message.id]);

    // Nobody else can read it, or even tell it exists
    await lena.get(`/api/conversations/${conversationId}`).expect(404);
    await lena.get(`/api/conversations/${conversationId}/messages`).expect(404);
    await lena.post(`/api/conversations/${conversationId}/messages`).send({ body: "hello" }).expect(404);
    await request(app).get("/api/conversations").expect(401);
});

test("my reports show unread messages", async () => {
    await sam.post(`/api/conversations/${conversationId}/messages`).send({ body: "A bus pass and a photo of a dog." });
    const mine = await aziz.get("/api/me/items");
    assert.equal(mine.status, 200);
    assert.equal(mine.body.items.length, 1);
    assert.equal(mine.body.items[0].unread, 1);
    assert.equal(mine.body.items[0].chats, 1);
});

test("marking returned closes the report to new chats", async () => {
    const res = await aziz.patch(`/api/items/${foundId}`).send({ status: "returned" });
    assert.equal(res.body.item.status, "returned");
    const open = await request(app).get("/api/items?type=found");
    assert.equal(open.body.total, 0);
    const all = await request(app).get("/api/items?type=found&status=all");
    assert.equal(all.body.total, 1);
    await lena.post(`/api/items/${foundId}/conversations`).expect(400);
});

test("only the owner can delete, and the photo goes with it", async () => {
    const photoName = path.basename(decodeURIComponent((await request(app).get(`/api/items/${foundId}`)).body.item.photo_url));
    await sam.delete(`/api/items/${foundId}`).expect(403);
    await aziz.delete(`/api/items/${foundId}`).expect(204);
    await request(app).get(`/api/items/${foundId}`).expect(404);
    await sam.get(`/api/conversations/${conversationId}`).expect(404);
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(fs.existsSync(path.join(UPLOADS, photoName)), false);
});

test("addresses that don't exist, old pages and security headers", async () => {
    const api = await request(app).get("/api/nothing-here");
    assert.equal(api.status, 404);
    assert.ok(api.body.error);

    const page = await request(app).get("/pages/nothing-here.html");
    assert.equal(page.status, 404);
    assert.match(page.headers["content-type"], /html/);

    const old = await request(app).get("/pages/recent-lost.html");
    assert.equal(old.status, 301);
    assert.equal(old.headers.location, "/pages/browse.html?type=lost");

    const home = await request(app).get("/");
    assert.equal(home.status, 200);
    assert.match(home.headers["content-security-policy"], /default-src 'self'/);
    assert.equal(home.headers["x-powered-by"], undefined);
});
