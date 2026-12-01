// =========================================
// Landing page (index.html)
// Fades sections in as they scroll into view.
// =========================================
const REVEAL_OFFSET = 120; // px above the bottom of the screen

function revealOnScroll() {
    document.querySelectorAll(".reveal").forEach(el => {
        if (el.getBoundingClientRect().top < window.innerHeight - REVEAL_OFFSET) {
            el.classList.add("active");
        }
    });
}

window.addEventListener("scroll", revealOnScroll);
revealOnScroll();
