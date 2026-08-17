// ── Boot sequence ───────────────────────────────────────────────
const bootLines = [
  { text: 'BIOS v2.1.4',               status: 'OK',          delay: 0    },
  { text: 'LOADING SECURITY MODULES',  status: 'OK',          delay: 900  },
  { text: 'CHECKING INTEGRITY',        status: 'PASS',        delay: 2100 },
  { text: 'STARTING TOTP PROTOCOL',    status: 'ACTIVE',      delay: 3500 },
  { text: 'ENCRYPTED CHANNEL',         status: 'ESTABLISHED', delay: 5000 },
];

const log = document.getElementById("boot-log");
const sep = document.getElementById("sep");

bootLines.forEach(({ text, status, delay }) => {
  setTimeout(() => {
    const span = document.createElement("span");
    span.className = "boot-line";
    span.innerHTML = `<span class="boot-label">${text}</span><span class="boot-dots"></span><span class="ok">${status}</span>`;
    log.appendChild(span);
    requestAnimationFrame(() => span.classList.add("visible"));
  }, delay);
});

setTimeout(() => {
  sep.style.transition = "opacity 0.6s";
  sep.style.opacity = "1";
}, 6200);

// ── Relógio no footer ───────────────────────────────────────────
const clockEl = document.getElementById("clock");
const tick = () => {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString("en-US", { hour12: false });
};
tick();
setInterval(tick, 1000);