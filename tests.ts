import test from "node:test";
import assert from "node:assert/strict";
import {
  addWorkingDays,
  assess,
  morning,
  transition,
  stages,
  type Order,
} from "./rules";
import { application, database } from "./api";
import type { AddressInfo } from "node:net";
const db = database(":memory:");
const sample = db.prepare("SELECT * FROM orders").all() as Order[];
const rows = sample.map((o) => assess(o));
test("count from the next weekday, including holidays", () => {
  assert.equal(addWorkingDays("2027-01-02", 10), "2027-01-15");
  assert.equal(addWorkingDays("2026-12-24", 10), "2027-01-07");
  assert.equal(addWorkingDays("2027-01-08", 3), "2027-01-13");
});
test("due today through two weekdays ahead is inclusive", () => {
  const o = rows[6];
  assert.deepEqual(
    ["2027-01-08", "2027-01-11", "2027-01-13", "2027-01-14"].map(
      (d) => assess(o, d).risk,
    ),
    ["On track", "At risk", "At risk", "Late"],
  );
  assert.equal(rows[4].risk, "Complete");
  assert.equal(rows[8].risk, "Late");
  assert.equal(assess(rows[2], "2027-01-08").risk, "At risk");
});
test("keep both references, consider customer deadlines, break ties and cap at ten", () => {
  assert.equal(rows.length, 12);
  const picks = morning([...rows].reverse());
  assert.equal(picks.length, 10);
  assert.equal(picks[0].reference, "PT-1009");
  assert.ok(!picks.some((o) => o.stage === "DELIVERED"));
  assert.deepEqual(
    picks
      .filter((o) => o.customerName === "Priya Nair")
      .map((o) => o.reference),
    ["PT-1007", "PT-1008"],
  );
  assert.equal(rows[10].priorityDate, "2027-01-14");
});
test("hold restores every open stage, advancement is sequential and delivery final", () => {
  for (const [i, stage] of stages.entries()) {
    const o = { ...rows[0], stage };
    if (stage === "DELIVERED") {
      for (const action of ["advance", "resume", "hold"])
        assert.throws(() => transition(o, action, "reason"));
      continue;
    }
    assert.equal(transition(o, "advance").stage, stages[i + 1]);
    assert.throws(() => transition(o, "resume"));
    const held = { ...o, ...transition(o, "hold", " wait ") };
    assert.equal(held.holdReason, "wait");
    assert.throws(() => transition(held, "advance"));
    assert.throws(() => transition(held, "hold", "again"));
    assert.deepEqual(transition(held, "resume"), {
      stage,
      heldFrom: null,
      holdReason: null,
    });
  }
});
function listen(staff: boolean) {
  const server = application(db, staff).listen(0, "127.0.0.1");
  return server;
}
async function withServer(
  staff: boolean,
  run: (
    post: (path: string, data: object) => Promise<Response>,
  ) => Promise<void>,
) {
  const server = listen(staff);
  await new Promise((resolve) => server.once("listening", resolve));
  const url =
    "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/";
  try {
    await run((path, data) =>
      fetch(url + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    );
  } finally {
    server.close();
  }
}
test("public lookup normalizes both sides and returns only safe fields", () =>
  withServer(false, async (post) => {
    const input = { reference: " pt-1003 ", email: " MEI.tanaka@example.com " };
    assert.deepEqual(await (await post("status", input)).json(), {
      reference: "PT-1003",
      service: "FINGERPRINT",
      stage: "RECEIVED",
    });
    assert.equal(
      (await post("status", { ...input, email: "wrong@example.com" })).status,
      404,
    );
    assert.equal((await post("orders/PT-1003", {})).status, 404);
  }));
test("reject forged moves and stale updates without writing history", () =>
  withServer(true, async (post) => {
    const path = "orders/PT-1003";
    const data = { actor: "Alex", action: "advance", version: 0 };
    for (const extra of [
      { actor: " " },
      { stage: "DELIVERED" },
      { action: "skip" },
      { action: "hold", reason: "   " },
      { action: "resume" },
    ]) {
      assert.ok(!(await post(path, { ...data, ...extra })).ok);
    }
    assert.ok((await post(path, data)).ok);
    assert.equal((await post(path, data)).status, 409);
    const changes = db.prepare("SELECT * FROM history").all();
    assert.equal(changes.length, 1);
    assert.equal(changes[0].actor, "Alex");
    assert.equal(changes[0].current, "DOCS_CHECKED");
  }));
