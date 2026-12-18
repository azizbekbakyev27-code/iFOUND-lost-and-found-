// =========================================================
// Log in and sign up
// The form's data-mode ("login" or "signup") decides which API it calls.
// After success you go back to the page you came from (?next=...).
// =========================================================

async function setUpAuthPage() {
    const user = await initPage({ active: "" });
    const next = safeNext(params().get("next"));

    // Already logged in? No need to be here.
    if (user) {
        location.replace(user.email_verified ? next : verifyUrl(next));
        return;
    }

    // Keep ?next= when switching between log in and sign up
    const switchLink = document.getElementById("switch-link");
    if (params().get("next")) switchLink.href += "?next=" + encodeURIComponent(next);

    const toggle = document.querySelector(".password-toggle");
    toggle.addEventListener("click", () => {
        const input = document.getElementById("password");
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        toggle.textContent = show ? "Hide" : "Show";
    });

    const form = document.getElementById("auth-form");
    const mode = form.dataset.mode;
    const button = form.querySelector('button[type="submit"]');

    form.addEventListener("submit", async event => {
        event.preventDefault();
        clearFormErrors(form);
        setBusy(button, true);

        const body = Object.fromEntries(new FormData(form));
        try {
            const result = await api.post(mode === "signup" ? "/auth/signup" : "/auth/login", body);
            location.assign(result.user.email_verified ? next : verifyUrl(next));
        } catch (error) {
            showFormErrors(form, error);
            setBusy(button, false);
        }
    });

    form.querySelector("input").focus();
}

document.addEventListener("DOMContentLoaded", setUpAuthPage);
