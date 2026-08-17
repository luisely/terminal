const form    = document.querySelector("#form");
const status  = document.querySelector("#status");
const btn     = document.querySelector(".btn");
const boxes   = Array.from(document.querySelectorAll(".pin-box"));

// ── Focus trap — Tab fica dentro do formulário ───────────────────
const focusable = [...boxes, btn, document.querySelector(".btn-secondary")];

document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const first = focusable[0];
  const last  = focusable[focusable.length - 1];
  if (e.shiftKey) {
    if (document.activeElement === first) { e.preventDefault(); last.focus(); }
  } else {
    if (document.activeElement === last)  { e.preventDefault(); first.focus(); }
  }
});

// ── Audio — PC speaker retro ─────────────────────────────────────
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

const beep = (freq = 800, duration = 80, type = "square", volume = 0.15) => {
  const osc  = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type            = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration / 1000);
  osc.start(audioCtx.currentTime);
  osc.stop(audioCtx.currentTime + duration / 1000);
};

const beepKey     = () => beep(600, 40, "square", 0.08);
const beepFocus   = () => beep(750, 35, "square", 0.06);
const beepSubmit  = () => { beep(880, 60); setTimeout(() => beep(1100, 80), 80); };
const beepError   = () => { beep(400, 120); setTimeout(() => beep(250, 180), 130); };
const beepSuccess = () => {
  beep(660,  80);
  setTimeout(() => beep(880,  80),  100);
  setTimeout(() => beep(1320, 120), 200);
};

btn.addEventListener("focus",      beepFocus);
btn.addEventListener("mouseenter", beepFocus);

// ── PIN boxes logic ──────────────────────────────────────────────

const getCode = () => boxes.map(b => b.value).join("");

const clearBoxes = () => {
  boxes.forEach(b => { b.value = ""; b.classList.remove("filled"); });
  boxes[0].focus();
};

boxes.forEach((box, i) => {
  // Só aceita dígito e avança para o próximo
  box.addEventListener("keydown", (e) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (box.value) {
        box.value = "";
        box.classList.remove("filled");
      } else if (i > 0) {
        boxes[i - 1].value = "";
        boxes[i - 1].classList.remove("filled");
        boxes[i - 1].focus();
      }
      return;
    }

    if (e.key === "ArrowLeft"  && i > 0)              { e.preventDefault(); boxes[i - 1].focus(); return; }
    if (e.key === "ArrowRight" && i < boxes.length-1) { e.preventDefault(); boxes[i + 1].focus(); return; }

    // Ignora não-dígitos (exceto Tab/Enter tratados elsewhere)
    if (!/^\d$/.test(e.key)) return;

    e.preventDefault();
    box.value = e.key;
    box.classList.add("filled");
    beepKey();

    if (i < boxes.length - 1) {
      boxes[i + 1].focus();
    } else {
      // Último dígito preenchido — foca o botão
      btn.focus();
    }
  });

  // Suporte a colar (paste) o código inteiro em qualquer box
  box.addEventListener("paste", (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData || window.clipboardData)
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    pasted.split("").forEach((char, j) => {
      if (boxes[j]) {
        boxes[j].value = char;
        boxes[j].classList.add("filled");
      }
    });
    const next = Math.min(pasted.length, boxes.length - 1);
    boxes[next].focus();
  });

  // Mobile: sanitiza qualquer valor não-dígito que o teclado virtual possa inserir
  box.addEventListener("input", () => {
    const digit = box.value.replace(/\D/g, "").slice(-1);
    if (box.value !== digit) box.value = digit;
    if (digit) {
      box.classList.add("filled");
      if (i < boxes.length - 1) boxes[i + 1].focus(); else btn.focus();
    } else {
      box.classList.remove("filled");
    }
  });
});

// ── Helpers ─────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let dotsInterval = null;
const startDots = (label) => {
  let n = 0;
  status.className = "status";
  status.textContent = label;
  dotsInterval = setInterval(() => {
    n = (n + 1) % 4;
    status.textContent = label + ".".repeat(n);
  }, 380);
};
const stopDots = () => { clearInterval(dotsInterval); dotsInterval = null; };

const pressBtn = async () => {
  btn.classList.add("pressed");
  await sleep(120);
  btn.classList.remove("pressed");
};

// ── Submit ───────────────────────────────────────────────────────

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const code = getCode();

  if (code.length !== 6) {
    beepError();
    status.className = "status error";
    status.textContent = "ERROR: INVALID CODE";
    return;
  }

  beepSubmit();
  await pressBtn();

  btn.disabled = true;
  boxes.forEach(b => b.disabled = true);

  startDots("RECEIVING");
  await sleep(600 + Math.random() * 400);
  stopDots();

  startDots("PROCESSING");
  await sleep(800 + Math.random() * 600);
  stopDots();

  startDots("VERIFYING");

  let response, result;
  try {
    response = await fetch("/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    result = await response.json().catch(() => ({}));
  } catch {
    stopDots();
    status.className = "status error";
    status.textContent = "COMMUNICATION ERROR";
    btn.disabled = false;
    boxes.forEach(b => b.disabled = false);
    clearBoxes();
    return;
  }

  stopDots();
  await sleep(300 + Math.random() * 200);

  if (response.ok && result.valid) {
    beepSuccess();
    status.className = "status success";
    status.textContent = "ACCESS GRANTED";
    await sleep(800);
    window.location.href = "/premio";
    return;
  }

  beepError();
  if (response.status === 429) {
    status.className = "status error";
    status.textContent = result.error ?? "TOO MANY ATTEMPTS. PLEASE WAIT.";
  } else {
    status.className = "status error";
    status.textContent = "ACCESS DENIED";
  }

  btn.disabled = false;
  boxes.forEach(b => b.disabled = false);
  clearBoxes();
});
