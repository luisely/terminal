// Terminal Audio Player — waveform + playhead integrados

const audio = document.getElementById("audio");
if (audio) {
  const playBtn       = document.getElementById("playBtn");
  const currentTimeEl = document.getElementById("currentTime");
  const durationEl    = document.getElementById("duration");
  const canvas        = document.getElementById("waveform");
  const playhead      = document.getElementById("playhead");
  const waveformWrap  = document.getElementById("waveformWrap");
  const ctx2d         = canvas.getContext("2d");

  // ── Web Audio ────────────────────────────────────────────────
  const audioCtxViz = new (window.AudioContext || window.webkitAudioContext)();
  const analyser    = audioCtxViz.createAnalyser();
  const source      = audioCtxViz.createMediaElementSource(audio);
  source.connect(analyser);
  analyser.connect(audioCtxViz.destination);
  analyser.fftSize   = 256;
  const bufferLength = analyser.frequencyBinCount;
  const dataArray    = new Uint8Array(bufferLength);

  // ── Helpers ──────────────────────────────────────────────────
  const fmt = (s) => {
    const m   = Math.floor(s / 60);
    const sec = Math.floor(s % 60).toString().padStart(2, "0");
    return `${m}:${sec}`;
  };

  const resizeCanvas = () => {
    canvas.width  = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
  };
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  // ── Waveform draw ────────────────────────────────────────────
  let animId    = null;
  let isPlaying = false;

  const drawBars = () => {
    animId = requestAnimationFrame(drawBars);
    analyser.getByteFrequencyData(dataArray);

    const W = canvas.width, H = canvas.height;
    const center = H / 2;
    const barW   = W / bufferLength;

    ctx2d.clearRect(0, 0, W, H);

    // Porcentagem do progresso para colorir barras já tocadas
    const pct = audio.duration ? audio.currentTime / audio.duration : 0;
    const playedX = pct * W;

    for (let i = 0; i < bufferLength; i++) {
      const val  = dataArray[i] / 255;
      const barH = val * center * 0.95;
      const x    = i * barW;
      // Barras à esquerda da playhead: mais brilhantes
      const alpha = x < playedX
        ? (0.6 + val * 0.4).toFixed(2)
        : (0.15 + val * 0.35).toFixed(2);
      ctx2d.fillStyle = `rgba(0,255,65,${alpha})`;
      ctx2d.fillRect(x, center - barH, barW - 1, barH * 2);
    }

    ctx2d.fillStyle = "rgba(0,255,65,0.15)";
    ctx2d.fillRect(0, center - 0.5, W, 1);
  };

  const drawIdle = () => {
    const W = canvas.width, H = canvas.height;
    ctx2d.clearRect(0, 0, W, H);
    ctx2d.fillStyle = "rgba(0,255,65,0.15)";
    ctx2d.fillRect(0, H / 2 - 0.5, W, 1);
    const barW = W / bufferLength;
    for (let i = 0; i < bufferLength; i++) {
      const h = Math.random() * 2 + 1;
      ctx2d.fillStyle = "rgba(0,255,65,0.1)";
      ctx2d.fillRect(i * barW, H / 2 - h, barW - 1, h * 2);
    }
  };

  drawIdle();

  // ── Play / Pause ─────────────────────────────────────────────
  const play = () => {
    if (audioCtxViz.state === "suspended") audioCtxViz.resume();
    audio.play();
    isPlaying = true;
    playBtn.innerHTML = "&#9646;&#9646;";
    if (!animId) drawBars();
  };

  const pause = () => {
    audio.pause();
    isPlaying = false;
    playBtn.innerHTML = "&#9654;";
    cancelAnimationFrame(animId);
    animId = null;
    drawIdle();
  };

  playBtn.addEventListener("click", () => isPlaying ? pause() : play());
  canvas.addEventListener("click",   () => isPlaying ? pause() : play());

  // ── Progress / Playhead ──────────────────────────────────────
  audio.addEventListener("loadedmetadata", () => {
    durationEl.textContent = fmt(audio.duration);
  });

  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    const pct = (audio.currentTime / audio.duration) * 100;
    playhead.style.left       = pct + "%";
    currentTimeEl.textContent = fmt(audio.currentTime);
  });

  audio.addEventListener("ended", () => {
    isPlaying = false;
    playBtn.innerHTML = "&#9654;";
    cancelAnimationFrame(animId);
    animId = null;
    drawIdle();
    playhead.style.left   = "0%";
    audio.currentTime = 0;
    currentTimeEl.textContent = "0:00";
  });

  // Seek clicando no waveform
  waveformWrap.addEventListener("click", (e) => {
    const rect = waveformWrap.getBoundingClientRect();
    audio.currentTime = ((e.clientX - rect.left) / rect.width) * audio.duration;
    if (!isPlaying) play();
  });
}
