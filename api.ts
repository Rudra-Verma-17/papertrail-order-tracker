import express from "express";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { assess, transition, RuleError, TODAY, type Order } from "./rules";

export function database(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS orders(
 reference TEXT PRIMARY KEY,customerName TEXT,email TEXT,service TEXT,
 receivedOn TEXT,stage TEXT,stageSince TEXT,neededBy TEXT,heldFrom TEXT,holdReason TEXT,version INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS history(
 id INTEGER PRIMARY KEY,reference TEXT REFERENCES orders(reference),
 previous TEXT,current TEXT,reason TEXT,actor TEXT,at TEXT)`);
  const seed = db.prepare(
    "INSERT OR IGNORE INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,0)",
  );
  const samples: Order[] = JSON.parse(readFileSync("orders.json", "utf8"));
  for (const o of samples)
    seed.run(
      o.reference,
      o.customerName,
      o.email.trim().toLowerCase(),
      o.service,
      o.receivedOn,
      o.stage,
      o.stageSince,
      o.neededBy,
      o.heldFrom,
      o.holdReason,
    );
  return db;
}
const changes = z.strictObject({
  actor: z.string().trim().min(1).max(80),
  version: z.number().int().nonnegative(),
  action: z.enum(["advance", "hold", "resume"]),
  reason: z.string().trim().max(500).optional(),
});
const lookup = z.object({
  reference: z.string().trim().toUpperCase(),
  email: z.string().trim().toLowerCase(),
});
export function application(db: DatabaseSync, staff: boolean) {
  const app = express();
  app.use(express.json({ limit: "8kb" }));
  app.use("/api", (_, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.static("dist"));
  app.get("/", (_, res) => res.sendFile("index.html", { root: process.cwd() }));
  app.post("/api/status", (req, res) => {
    const input = lookup.safeParse(req.body);
    const result =
      input.success &&
      db
        .prepare(
          "SELECT reference,service,stage FROM orders WHERE reference=? AND email=?",
        )
        .get(input.data.reference, input.data.email);
    if (!result)
      return res
        .status(404)
        .json({ error: "Check your reference and email and try again." });
    res.json(result);
  });
  if (!staff) return app;
  app.get("/api/orders", (_, res) => {
    const rows = db
      .prepare("SELECT * FROM orders ORDER BY reference")
      .all() as Order[];
    res.json(rows.map((o) => assess(o)));
  });
  app.get("/api/orders/:ref/history", (req, res) => {
    res.json(
      db
        .prepare("SELECT * FROM history WHERE reference=? ORDER BY id DESC")
        .all(req.params.ref),
    );
  });
  app.post("/api/orders/:ref", (req, res) => {
    const data = changes.safeParse(req.body);
    if (!data.success)
      return res
        .status(400)
        .json({ error: "Check your name, action and version." });
    const { action, actor, version, reason } = data.data;
    const ref = req.params.ref;
    db.exec("BEGIN IMMEDIATE");
    try {
      const order = db
        .prepare("SELECT * FROM orders WHERE reference=?")
        .get(ref) as Order | undefined;
      if (!order) throw new RuleError("Unknown reference.");
      if (version !== order.version)
        throw new RuleError("Order changed. Refresh before retrying.");
      const next = transition(order, action, reason);
      db.prepare(
        "UPDATE orders SET stage=?,stageSince=?,heldFrom=?,holdReason=?,version=version+1 WHERE reference=?",
      ).run(next.stage, TODAY, next.heldFrom, next.holdReason, ref);
      db.prepare(
        "INSERT INTO history(reference,previous,current,reason,actor,at) VALUES(?,?,?,?,?,?)",
      ).run(
        ref,
        order.stage,
        next.stage,
        next.holdReason,
        actor,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
      res.json({ ok: true });
    } catch (error) {
      db.exec("ROLLBACK");
      if (error instanceof RuleError)
        return res.status(409).json({ error: error.message });
      throw error;
    }
  });
  return app;
}
