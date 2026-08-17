import "dotenv/config";
import express from "express";
import helmet from "helmet";
import session from "express-session";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { verify, generateSync } from "otplib";
import path from "path";
import { fileURLToPath } from "url";
import os from "os";
import { createHmac } from "crypto";

// ── Configuração ─────────────────────────────────────────────────────────────

const PORT           = process.env.PORT || 3000;
const TOTP_SECRET    = process.env.TOTP_SECRET;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!TOTP_SECRET)    throw new Error("TOTP_SECRET não configurado no .env");
if (!SESSION_SECRET) throw new Error("SESSION_SECRET não configurado no .env");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const VIEWS_DIR  = path.join(__dirname, "views");   // arquivos protegidos — fora do static

const getLocalIP = () => {
  const interfaces = os.networkInterfaces();
  for (const iface of Object.values(interfaces)) {
    for (const addr of iface) {
      if (addr.family === "IPv4" && !addr.internal) return addr.address;
    }
  }
  return "localhost";
};

// ── App ───────────────────────────────────────────────────────────────────────

const app = express();

// Confia no proxy reverso para ler X-Forwarded-For e X-Forwarded-Proto
app.set("trust proxy", 1);

// EJS como template engine para os stages
app.set("view engine", "ejs");
app.set("views", VIEWS_DIR);

// Helmet: cabeçalhos de segurança (CSP, HSTS, X-Frame-Options, etc.)
// HSTS só em produção — em dev/local causaria ERR_SSL_PROTOCOL_ERROR no browser
app.use(helmet({
  hsts: process.env.NODE_ENV === "production",
}));

// Limite de payload — bloqueia payloads gigantes
app.use(express.json({ limit: "2kb" }));
app.use(cookieParser());

// Sessão assinada com cookie httpOnly + sameSite
// Suprime o warning do MemoryStore — uso single-process, comportamento correto
const _warn = console.warn;
console.warn = () => {};
app.use(session({
  secret: SESSION_SECRET,
  name: "__sid",                // nome não-óbvio
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,             // inacessível via JS no browser
    sameSite: "strict",         // bloqueia CSRF
    secure: process.env.NODE_ENV === "production",  // HTTPS obrigatório em prod
    maxAge: 15 * 60 * 1000,    // sessão expira em 15 minutos
  },
}));
console.warn = _warn;

// ── Rate limiting ─────────────────────────────────────────────────────────────

// Máximo de 5 tentativas por IP a cada 2 minutos no /verify
const verifyLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { valid: false, error: "Too many attempts. Please wait and try again." },
  skipSuccessfulRequests: true,   // tentativas bem-sucedidas não consomem cota
});

// ── Replay protection ─────────────────────────────────────────────────────────

// Guarda o time-step exato do último código validado com sucesso.
// Impede que o mesmo código TOTP seja usado mais de uma vez (replay protection).
// Em memória — suficiente para single-process. Troque por Redis em multi-processo.
let lastUsedTimeStep = 0;

// ── Middleware de autenticação ────────────────────────────────────────────────

function requireAuth(req, res, next) {
  if (req.session?.authenticated === true) return next();
  return res.status(401).sendFile(path.join(PUBLIC_DIR, "index.html"));
}

// ── Rotas públicas ────────────────────────────────────────────────────────────

// ── Stages ────────────────────────────────────────────────────────────────────

// ── Stage tokens — prova que o usuário passou pelo stage anterior ─────────────
// Token = "stageN:HMAC(stageN, SESSION_SECRET)" guardado em cookie httpOnly

const makeStageToken = (stageId) => {
  const payload = `stage${stageId}`;
  const sig     = createHmac("sha256", SESSION_SECRET).update(payload).digest("hex");
  return `${payload}:${sig}`;
};

const verifyStageToken = (token, stageId) => {
  if (!token) return false;
  const expected = makeStageToken(stageId);
  return token === expected;
};

const stageCookieName = (id) => `__s${id}`;

// Stage 1 é sempre acessível (ponto de entrada)
// Stages 2+ exigem o cookie do stage anterior
const requireStage = (id) => (req, res, next) => {
  if (id === 1) return next();
  const prevToken = req.cookies?.[stageCookieName(id - 1)];
  if (verifyStageToken(prevToken, id - 1)) return next();
  return res.redirect("/stage/1");
};

// ── Stages — dados e rotas ────────────────────────────────────────────────────

const STAGES = {
  1: { title: "Endless rhythm, dark green", answer: process.env.STAGE1_SEC, next: "/stage/2" },
  2: { title: "Problems", answer: process.env.STAGE2_SEC, next: "/stage/3" },
  // 3..7: adicionar conforme os enigmas forem definidos
};

const TOTAL_STAGES = 8;

const stageLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { valid: false, error: "Too many attempts. Please wait and try again." },
  skipSuccessfulRequests: true,
});

const validStageId = (id) => {
  const n = parseInt(id, 10);
  return Number.isInteger(n) && n >= 1 && n < TOTAL_STAGES ? n : null;
};

app.get("/stage/:id", (req, res) => {
  const id = validStageId(req.params.id);
  if (!id) return res.status(404).send("Not found");

  requireStage(id)(req, res, () => {
    const stage = STAGES[id];
    if (!stage) return res.status(404).send("Not found");

    // Descobre quais stages já foram completados via cookies
    const completed = Array.from({ length: TOTAL_STAGES - 1 }, (_, i) => {
      const n = i + 1;
      return verifyStageToken(req.cookies?.[stageCookieName(n)], n);
    });

    res.render("stage", { id, total: TOTAL_STAGES - 1, title: stage.title, completed });
  });
});

app.post("/stage/:id/verify", stageLimiter, (req, res) => {
  const id = validStageId(req.params.id);
  if (!id) return res.status(404).json({ valid: false });

  if (id > 1) {
    const prevToken = req.cookies?.[stageCookieName(id - 1)];
    if (!verifyStageToken(prevToken, id - 1)) {
      return res.status(403).json({ valid: false });
    }
  }

  const stage = STAGES[id];
  if (!stage) return res.status(404).json({ valid: false });

  const { code } = req.body ?? {};
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ valid: false });
  }
  if (code !== stage.answer) {
    return res.status(401).json({ valid: false });
  }

  res.cookie(stageCookieName(id), makeStageToken(id), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 4 * 60 * 60 * 1000,
  });

  return res.json({ valid: true, next: stage.next });
});

// Arquivos estáticos públicos — depois das rotas acima para não interceptar
app.use(express.static(PUBLIC_DIR));
app.use("/assets", express.static(path.join(__dirname, "assets")));


app.post("/verify", verifyLimiter, async (req, res) => {
  const { code } = req.body ?? {};

  // Valida formato antes de qualquer coisa
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ valid: false });
  }

  let result;
  try {
    result = await verify({
      secret: TOTP_SECRET,
      token: code,
      // Tolera até 30s de diferença de relógio (aceita o passo anterior)
      epochTolerance: 30,
      // afterTimeStep rejeita o código se o time-step já foi usado (replay protection)
      afterTimeStep: lastUsedTimeStep,
    });
  } catch {
    // Erros internos do otplib não vazam detalhes para o cliente
    return res.status(500).json({ valid: false });
  }

  if (!result.valid) {
    return res.status(401).json({ valid: false });
  }

  // Registra o time-step exato do código validado para bloquear só esse reuso
  lastUsedTimeStep = result.timeStep;

  // Emite sessão autenticada no servidor
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ valid: false });
    req.session.authenticated = true;
    req.session.save((err2) => {
      if (err2) return res.status(500).json({ valid: false });
      return res.json({ valid: true });
    });
  });
});

// ── Rota protegida ────────────────────────────────────────────────────────────

app.get("/premio", requireAuth, (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, "premio.html"));
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, "0.0.0.0", () => {
  const isProd = process.env.NODE_ENV === "production";

  console.log(`Terminal ativo em http://localhost:${PORT}`);
  if (isProd) {
    console.log(`Público:         https://node.home.elytech.com.br/`);
  } else {
    console.log(`Rede local:      http://${getLocalIP()}:${PORT}`);

    const logCode = () => {
      const code = generateSync({ secret: TOTP_SECRET });
      const remaining = 30 - (Math.floor(Date.now() / 1000) % 30);
      console.log(`[TOTP] ${code}  (expira em ${remaining}s)`);
    };

    logCode();
    setInterval(logCode, 30000);
  }
});
