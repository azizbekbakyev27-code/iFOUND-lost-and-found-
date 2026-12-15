// ===== Login sessions stored in the database =====
// express-session keeps a cookie in the browser with a random session id (sid),
// and asks a "store" to remember what belongs to that id (for us: the user's id).
// This store keeps them in the sessions table, so logins survive a server restart.
const session = require("express-session");
const { query } = require("./index");

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

class DatabaseSessionStore extends session.Store {
    // Callback style is what express-session expects: cb(error, result)
    get(sid, cb) {
        query("SELECT sess FROM sessions WHERE sid = $1 AND expire > now()", [sid])
            .then(result => cb(null, result.rows[0] ? result.rows[0].sess : null))
            .catch(cb);
    }

    set(sid, sess, cb) {
        query(
            `INSERT INTO sessions (sid, sess, expire) VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire`,
            [sid, JSON.stringify(sess), expiryOf(sess)]
        )
            .then(() => {
                // Now and then, remove sessions that have run out
                if (Math.random() < 0.02) {
                    query("DELETE FROM sessions WHERE expire < now()").catch(() => {});
                }
                cb(null);
            })
            .catch(cb);
    }

    touch(sid, sess, cb) {
        query("UPDATE sessions SET expire = $2 WHERE sid = $1", [sid, expiryOf(sess)])
            .then(() => cb(null))
            .catch(cb);
    }

    destroy(sid, cb) {
        query("DELETE FROM sessions WHERE sid = $1", [sid])
            .then(() => cb(null))
            .catch(cb);
    }
}

function expiryOf(sess) {
    const expires = sess && sess.cookie && sess.cookie.expires;
    return expires ? new Date(expires) : new Date(Date.now() + ONE_DAY_MS);
}

module.exports = { DatabaseSessionStore };
