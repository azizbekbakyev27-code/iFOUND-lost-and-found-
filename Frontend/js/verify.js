// =========================================================
// Confirm your email: type the 6-digit code from the email.
// After success you go on to the page you were heading to (?next=...).
// =========================================================

let resendTimer = null;

function startResendCountdown(seconds) {
    const button = document.getElementById("resend");
    const note = document.getElementById("resend-note");
    clearInterval(resendTimer);
    let left = seconds;
    const tick = () => {
        if (left <= 0) {
            clearInterval(resendTimer);
            button.disabled = false;
            note.textContent = "";
            return;
        }
        button.disabled = true;
        note.textContent = `You can ask again in ${left}s.`;
        left -= 1;
    };
    tick();
    resendTimer = setInterval(tick, 1000);
}

async function setUpVerify() {
    const user = await initPage({ active: "", requireLogin: true });
    const next = safeNext(params().get("next"));

    if (user.email_verified) {
        location.replace(next);
        return;
    }

    document.getElementById("verify-email").textContent = user.email;
    document.getElementById("dev-note").hidden = emailDelivery !== "console";

    const form = document.getElementById("verify-form");
    const input = document.getElementById("code");
    const confirm = document.getElementById("confirm");

    // Only digits; a pasted "123 456" works too
    input.addEventListener("input", () => {
        input.value = input.value.replace(/\D/g, "").slice(0, 6);
        if (input.value.length === 6) form.requestSubmit();
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        clearFormErrors(form);
        if (input.value.length !== 6) {
            showFormErrors(form, { message: "Please check the code.", fields: { code: "Enter all 6 digits from the email." } });
            return;
        }
        setBusy(confirm, true);
        try {
            await api.post("/auth/verify-email", { code: input.value });
            toast("Email confirmed. Welcome to iFOUND!");
            setTimeout(() => location.assign(next), 600);
        } catch (error) {
            showFormErrors(form, error);
            setBusy(confirm, false);
            input.select();
        }
    });

    document.getElementById("resend").addEventListener("click", async () => {
        const button = document.getElementById("resend");
        button.disabled = true;
        try {
            const result = await api.post("/auth/resend-code");
            toast(emailDelivery === "console" ? "New code printed in the server terminal." : `New code sent to ${user.email}.`);
            startResendCountdown(result.retry_after || 60);
            input.value = "";
            input.focus();
        } catch (error) {
            toast(error.message, { error: true });
            if (error.status === 429) {
                const wait = Number((error.message.match(/(\d+) seconds/) || [])[1]) || 60;
                startResendCountdown(wait);
            } else {
                button.disabled = false;
            }
        }
    });

    document.getElementById("logout").addEventListener("click", async () => {
        try {
            await api.post("/auth/logout");
        } finally {
            location.assign("/pages/signup.html");
        }
    });

    input.focus();
}

document.addEventListener("DOMContentLoaded", setUpVerify);
