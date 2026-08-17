const form    = document.querySelector("#form");
const status  = document.querySelector("#status");
const btn     = document.querySelector(".btn");
const boxes   = Array.from(document.querySelectorAll(".pin-box"));
const stageId = form.dataset.stage;

// ── Copy protection ──────────────────────────────────────────────

// Bloqueia menu de contexto e atalhos de cópia na área do enigma
const enigma = document.querySelector(".enigma");
if (enigma) {
  enigma.addEventListener("contextmenu", (e) => e.preventDefault());
  enigma.addEventListener("copy",        (e) => e.preventDefault());

  // Embaralha o DOM de cada palavra: letras em ordem aleatória no HTML,
  // reordenadas para a posição correta via CSS `order`
  const scrambleNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text   = node.textContent;
      const parent = node.parentNode;
      const frag   = document.createDocumentFragment();

      // Divide em tokens (palavras e espaços/quebras)
      const tokens = text.split(/(\s+)/);
      tokens.forEach((token) => {
        if (/^\s+$/.test(token)) {
          frag.appendChild(document.createTextNode(token));
          return;
        }
        if (!token) return;

        // Cria as letras com order correto, mas insere no DOM em ordem embaralhada
        const chars  = token.split("");
        const order  = chars.map((_, i) => i);
        // Fisher-Yates shuffle
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }

        const word = document.createElement("span");
        word.className = "w";

        // Monta spans em ordem embaralhada, CSS order define posição visual
        const spans = chars.map((ch, i) => {
          const s = document.createElement("span");
          s.className = "c";
          s.textContent = ch;
          s.style.order = i;     // posição visual correta
          return s;
        });

        // Insere na ordem embaralhada (DOM ≠ visual)
        order.forEach((originalIdx) => word.appendChild(spans[originalIdx]));
        frag.appendChild(word);
      });

      parent.replaceChild(frag, node);

    } else if (node.nodeType === Node.ELEMENT_NODE) {
      Array.from(node.childNodes).forEach(scrambleNode);
    }
  };

  scrambleNode(enigma);
}

// ── Focus trap ───────────────────────────────────────────────────
const focusable = [...boxes, btn];
document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last.focus(); } }
  else            { if (document.activeElement === last)  { e.preventDefault(); first.focus(); } }
});

// ── Audio ────────────────────────────────────────────────────────
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const beep = (freq = 800, duration = 80, type = "square", volume = 0.15) => {
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration / 1000);
  osc.start(audioCtx.currentTime); osc.stop(audioCtx.currentTime + duration / 1000);
};
const beepKey     = () => beep(600, 40, "square", 0.08);
const beepFocus   = () => beep(750, 35, "square", 0.06);
const beepSubmit  = () => { beep(880, 60); setTimeout(() => beep(1100, 80), 80); };
const beepError   = () => { beep(400, 120); setTimeout(() => beep(250, 180), 130); };
const beepSuccess = () => {
  beep(660, 80); setTimeout(() => beep(880, 80), 100); setTimeout(() => beep(1320, 120), 200);
};

btn.addEventListener("focus",      beepFocus);
btn.addEventListener("mouseenter", beepFocus);

// ── PIN boxes ────────────────────────────────────────────────────
const getCode = () => boxes.map(b => b.value).join("");

const clearBoxes = () => {
  boxes.forEach(b => { b.value = ""; b.classList.remove("filled"); });
  boxes[0].focus();
};

boxes.forEach((box, i) => {
  box.addEventListener("keydown", (e) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (box.value) { box.value = ""; box.classList.remove("filled"); }
      else if (i > 0) { boxes[i-1].value = ""; boxes[i-1].classList.remove("filled"); boxes[i-1].focus(); }
      return;
    }
    if (e.key === "ArrowLeft"  && i > 0)              { e.preventDefault(); boxes[i-1].focus(); return; }
    if (e.key === "ArrowRight" && i < boxes.length-1) { e.preventDefault(); boxes[i+1].focus(); return; }
    if (!/^\d$/.test(e.key)) return;
    e.preventDefault();
    box.value = e.key; box.classList.add("filled"); beepKey();
    if (i < boxes.length - 1) boxes[i+1].focus(); else btn.focus();
  });

  // Mobile: sanitiza qualquer valor não-dígito que o teclado virtual possa inserir
  box.addEventListener("input", () => {
    const digit = box.value.replace(/\D/g, "").slice(-1);
    if (box.value !== digit) {
      box.value = digit;
    }
    if (digit) {
      box.classList.add("filled");
      if (i < boxes.length - 1) boxes[i+1].focus(); else btn.focus();
    } else {
      box.classList.remove("filled");
    }
  });
  box.addEventListener("paste", (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g,"").slice(0,6);
    pasted.split("").forEach((char, j) => { if (boxes[j]) { boxes[j].value = char; boxes[j].classList.add("filled"); } });
    boxes[Math.min(pasted.length, boxes.length-1)].focus();
  });
});

// ── Helpers ──────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let dotsInterval = null;
const startDots = (label) => {
  let n = 0; status.className = "status"; status.textContent = label;
  dotsInterval = setInterval(() => { n = (n+1)%4; status.textContent = label + ".".repeat(n); }, 380);
};
const stopDots = () => { clearInterval(dotsInterval); dotsInterval = null; };
const pressBtn = async () => { btn.classList.add("pressed"); await sleep(120); btn.classList.remove("pressed"); };

// ── Clock ────────────────────────────────────────────────────────
const clockEl = document.getElementById("clock");
const tick = () => { clockEl.textContent = new Date().toLocaleTimeString("en-US", { hour12: false }); };
tick(); setInterval(tick, 1000);

// ── Submit ───────────────────────────────────────────────────────
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = getCode();

  if (code.length !== 6) {
    beepError(); status.className = "status error"; status.textContent = "ERROR: INVALID CODE"; return;
  }

  beepSubmit(); await pressBtn();
  btn.disabled = true; boxes.forEach(b => b.disabled = true);

  startDots("PROCESSING");
  await sleep(700 + Math.random() * 500);
  stopDots();

  startDots("VERIFYING");

  let response, result;
  try {
    response = await fetch(`/stage/${stageId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    result = await response.json().catch(() => ({}));
  } catch {
    stopDots();
    status.className = "status error"; status.textContent = "COMMUNICATION ERROR";
    btn.disabled = false; boxes.forEach(b => b.disabled = false); clearBoxes(); return;
  }

  stopDots();
  await sleep(300 + Math.random() * 200);

  if (response.ok && result.valid) {
    beepSuccess();
    status.className = "status success"; status.textContent = "CODE ACCEPTED — ADVANCING...";
    await sleep(1200);
    window.location.href = result.next;
    return;
  }

  beepError();
  status.className = "status error";
  status.textContent = response.status === 429 ? (result.error ?? "TOO MANY ATTEMPTS. PLEASE WAIT.") : "INCORRECT CODE";
  btn.disabled = false; boxes.forEach(b => b.disabled = false); clearBoxes();
});
