import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes/index.js";
import { logger } from "./lib/logger.js";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { errorHandler } from "./middlewares/errorHandler.js";
import { isOriginAllowed, verifyCsrfOrigin } from "./middlewares/security.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
import "dotenv/config";
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (
    process.env.NODE_ENV === "production" &&
    (req.secure || req.get("x-forwarded-proto") === "https")
  ) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
           method: req.method,
           url: req.url?.split("?")[0],
         };
       },
       res(res) {
         return {
           statusCode: res.statusCode,
         };
       },
     },
   }),
 );
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (!origin) return next();
  if (isOriginAllowed(origin, req)) {
    return cors({ origin, credentials: true })(req, res, next);
  }
  return res.status(403).json({ error: "Origin not allowed" });
});
app.use(express.json({
  limit: "1mb",
  verify: (req, _res, buf) => {
    if (req.originalUrl?.startsWith("/api/payments/webhook")) {
      req.rawBody = buf;
    }
  },
}));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());
app.use("/api", verifyCsrfOrigin);

mongoose.set("bufferCommands", false);

const OFFLINE_DEMO_PRODUCTS = [
  {
    _id: "demo-lumen",
    name: "Lumen",
    category: "Creative",
    tagline: "Your ideas, in their best light.",
    description:
      "A visual thinking space for turning scattered references into clear, living direction. Lumen gives the messy middle of a project a place to breathe.",
    price: 38,
    creator: "Studio Parallel",
    initials: "SP",
    rating: 4.9,
    reviews: 128,
    install: "macOS · Windows",
    art: "art-lumen",
    accent: "#ee9d83",
    badge: "Editor's pick",
    features: [
      "Spatial canvases for references and notes",
      "Instant moodboard extraction",
      "Presentation mode with one clean link",
    ],
  },
  {
    _id: "demo-kairo",
    name: "Kairo",
    category: "Focus",
    tagline: "A quieter way to get things done.",
    description:
      "Kairo turns time into something you can feel. A focused daily studio that pairs intentional sessions with a calm record of your best work.",
    price: 24,
    creator: "Mina Okafor",
    initials: "MO",
    rating: 4.8,
    reviews: 84,
    install: "macOS · iOS",
    art: "art-kairo",
    accent: "#a9d0b8",
    features: [
      "Ritual-based focus sessions",
      "Ambient soundscapes that never distract",
      "Weekly reflection, beautifully surfaced",
    ],
  },
  {
    _id: "demo-drift",
    name: "Drift",
    category: "Finance",
    tagline: "See where your money is going.",
    description:
      "A lucid personal finance studio for people who want the signal without the spreadsheet. Drift makes patterns visible and next steps obvious.",
    price: 29,
    creator: "Northstar Works",
    initials: "NW",
    rating: 4.7,
    reviews: 61,
    install: "macOS · Windows · Linux",
    art: "art-drift",
    accent: "#cf9f71",
    badge: "New",
    features: [
      "Private, local-first ledger",
      "Flexible rules for recurring spending",
      "Monthly story instead of monthly panic",
    ],
  },
  {
    _id: "demo-arc",
    name: "Arc",
    category: "Utilities",
    tagline: "The small command center for your day.",
    description:
      "Arc gathers the tiny tools you reach for all day into one precise, surprisingly delightful workspace. Less tab-hunting. More momentum.",
    price: 19,
    creator: "Eli & Co.",
    initials: "EC",
    rating: 4.9,
    reviews: 42,
    install: "macOS",
    art: "art-arc",
    accent: "#cf897b",
    features: [
      "Universal command palette",
      "Clipboard history with context",
      "Quick capture for anything",
    ],
  },
  {
    _id: "demo-lumina",
    name: "Lumina",
    category: "Creative",
    tagline: "Lighting design for modern creators.",
    description:
      "A professional lighting studio for product photography and video. Control colors, intensity, and mood with an intuitive interface designed for creators who care about every frame.",
    price: 45,
    creator: "Lumina Labs",
    initials: "LL",
    rating: 4.6,
    reviews: 35,
    install: "macOS · Windows",
    art: "art-lumina",
    accent: "#d4a5ff",
    features: [
      "Real-time lighting simulation",
      "HDR export support",
      "Scene library with 200+ presets",
    ],
  },
  {
    _id: "demo-vault",
    name: "Vault",
    category: "Utilities",
    tagline: "Your digital safety deposit box.",
    description:
      "End-to-end encrypted password manager and secure notes. Zero-knowledge architecture means only you hold the keys. Beautiful, fast, and built for the modern web.",
    price: 12,
    creator: "SecureStack",
    initials: "SS",
    rating: 4.8,
    reviews: 210,
    install: "macOS · Windows · Linux · iOS",
    art: "art-vault",
    accent: "#6ec6f0",
    badge: "Popular",
    features: [
      "Zero-knowledge encryption",
      "Biometric unlock",
      "Secure sharing",
    ],
  },
];

app.use("/api", (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  if (req.method === "GET" && (req.path === "/products" || req.path === "/products/")) {
    return res.json(OFFLINE_DEMO_PRODUCTS);
  }
  if (req.method === "GET" && req.path.startsWith("/products/")) {
    const id = req.path.slice("/products/".length);
    const found = OFFLINE_DEMO_PRODUCTS.find((p) => p._id === id);
    if (found) return res.json(found);
    return res.status(404).json({ error: "Product not found" });
  }
  next();
});

app.use("/api", router);

app.use((err, req, res, next) => {
  const msg = err?.message || "";
  const dbErrorNames = new Set([
    "MongooseError",
    "MongoNetworkError",
    "MongoNetworkTimeoutError",
    "MongoServerSelectionError",
    "MongoNotConnectedError",
    "MongoTimeoutError",
    "MongoTopologyClosedError",
    "MongoParseError",
    "MongoExpiredSessionError",
  ]);
  if (
    dbErrorNames.has(err?.name) ||
    msg.includes("buffering timed out") ||
    msg.includes("before initial connection is complete") ||
    msg.includes("Client must be connected") ||
    msg.includes("ECONNREFUSED")
  ) {
    logger.warn({ path: req.path, err: msg }, "Database offline — returning fallback response");
    if (req.method === "GET") {
      return res.json(req.path.endsWith("s") || req.path.endsWith("s/") ? [] : {});
    }
    return res.status(503).json({ error: "Service temporarily unavailable (database offline)" });
  }
  next(err);
});

app.use(errorHandler);

const connectDB = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!mongoUri) {
    logger.warn("MONGODB_URI not set. Running without database connection.");
    return;
  }
  try {
    await mongoose.connect(mongoUri);
    logger.info("Connected to MongoDB");
  } catch (err) {
    logger.warn({ err: err?.message }, "MongoDB not connected — running with offline fallback");
  }
};

connectDB();

const clientDist = join(__dirname, "..", "..", "app-marketplace", "dist", "public");
app.use(express.static(clientDist));

app.get("/{*path}", (req, res) => {
  res.sendFile(join(clientDist, "index.html"));
});

export default app;
