// =========================================================
// Forgot your password?
// Step 1: type your email and we send a 6-digit code.
// Step 2: type the code and a new password. You're logged in afterwards.
// =========================================================

let email = "";
let resendTimer = null;

function showStep(step) {
    document.getElementById("step-email").hidden = step !== "email";
    document.getElementById("step-code").hidden = step !== "code";
}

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

async function requestCode() {
    const result = await api.post("/auth/forgot-password", { email });
    startResendCountdown(result.retry_after || 60);
}

async function setUpResetPassword() {
    const user = await initPage({ active: "" });
    if (user) {
        location.replace("/pages/browse.html");   // already logged in
        return;
    }
    document.getElementById("dev-note").hidden = emailDelivery !== "console";

    // Step 1
    const emailForm = document.getElementById("email-form");
    const send = document.getElementById("send");
    emailForm.addEventListener("submit", async event => {
        event.preventDefault();
        clearFormErrors(emailForm);
        setBusy(send, true);
        email = emailForm.email.value.trim();
        try {
            await requestCode();
            document.getElementById("sent-to").textContent = email;
            showStep("code");
            document.getElementById("code").focus();
        } catch (error) {
            showFormErrors(emailForm, error);
        } finally {
            setBusy(send, false);
        }
    });

    // Step 2
    const resetForm = document.getElementById("reset-form");
    const codeInput = document.getElementById("code");
    const save = document.getElementById("save");

    // Only digits; a pasted "123 456" works too
    codeInput.addEventListener("input", () => {
        codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
    });

    const toggle = resetForm.querySelector(".password-toggle");
    toggle.addEventListener("click", () => {
        const input = document.getElementById("password");
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        toggle.textContent = show ? "Hide" : "Show";
    });

    resetForm.addEventListener("submit", async event => {
        event.preventDefault();
        clearFormErrors(resetForm);
        setBusy(save, true);
        try {
            await api.post("/auth/reset-password", {
                email,
                code: codeInput.value,
                password: resetForm.password.value
            });
            toast("Password changed. You're logged in.");
            setTimeout(() => location.assign("/pages/browse.html"), 600);
        } catch (error) {
            showFormErrors(resetForm, error);
            setBusy(save, false);
        }
    });

    document.getElementById("resend").addEventListener("click", async () => {
        const button = document.getElementById("resend");
        button.disabled = true;
        try {
            await requestCode();
            toast(emailDelivery === "console" ? "New code printed in the server terminal." : `New code sent to ${email}.`);
            codeInput.value = "";
            codeInput.focus();
        } catch (error) {
            toast(error.message, { error: true });
            button.disabled = false;
        }
    });

    document.getElementById("change-email").addEventListener("click", () => {
        clearInterval(resendTimer);
        document.getElementById("resend").disabled = false;
        document.getElementById("resend-note").textContent = "";
        clearFormErrors(resetForm);
        resetForm.reset();
        showStep("email");
        emailForm.email.focus();
    });

    emailForm.email.focus();
}

document.addEventListener("DOMContentLoaded", setUpResetPassword);
