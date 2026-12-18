// =========================================================
// Talking to the iFOUND API
// Every page uses api.get / api.post / api.patch / api.del.
// Errors come back as an ApiError with a message for people,
// and (for forms) one message per field.
// =========================================================

class ApiError extends Error {
    constructor(status, body) {
        super((body && body.error) || "Something went wrong. Please try again.");
        this.status = status;
        this.fields = (body && body.fields) || {};
    }
}

async function apiRequest(method, path, body) {
    const options = { method, headers: { Accept: "application/json" }, credentials: "same-origin" };
    if (body instanceof FormData) {
        options.body = body;                       // the browser sets the multipart header itself
    } else if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch("/api" + path, options);
    } catch {
        throw new ApiError(0, { error: "Can't reach the server. Check your connection and try again." });
    }

    if (response.status === 204) return null;
    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }
    // Something that needs a confirmed email: go to the code page, then come back here
    if (response.status === 403 && data && data.code === "EMAIL_NOT_VERIFIED") {
        location.assign("/pages/verify.html?next=" + encodeURIComponent(location.pathname + location.search));
    }
    if (!response.ok) throw new ApiError(response.status, data);
    return data;
}

const api = {
    get: path => apiRequest("GET", path),
    post: (path, body) => apiRequest("POST", path, body),
    patch: (path, body) => apiRequest("PATCH", path, body),
    del: path => apiRequest("DELETE", path)
};
