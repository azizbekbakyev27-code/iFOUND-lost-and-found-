// =========================================
// Small helpers shared by several pages.
// Load config.js before this file.
// =========================================

// Make user-typed text safe to put inside innerHTML.
function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Full URL of an item's uploaded photo, or null if it has none.
function photoUrl(item) {
    return item.photo ? `${API_URL}/uploads/${encodeURIComponent(item.photo)}` : null;
}

// Load every "lost" or "found" item from the backend.
async function fetchItems(type) {
    const res = await fetch(`${API_URL}/${type}`);
    if (!res.ok) throw new Error(`Server answered ${res.status}`);
    return res.json();
}
