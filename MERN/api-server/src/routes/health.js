import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/healthz", (_req, res) => {
  res.json({ status: "ok" });
});

router.get("/readyz", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  return res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "degraded",
    db: ready ? "connected" : "disconnected",
  });
});

export default router;
