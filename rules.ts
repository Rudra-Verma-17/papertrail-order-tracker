export const TODAY = "2027-01-11";
export const targets = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 };
export const stages = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
] as const;
export type Stage = (typeof stages)[number] | "ON_HOLD";
export type Order = {
  reference: string;
  customerName: string;
  email: string;
  service: keyof typeof targets;
  receivedOn: string;
  stage: Stage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: Exclude<Stage, "ON_HOLD" | "DELIVERED"> | null;
  holdReason: string | null;
  version: number;
};

export function addWorkingDays(start: string, days: number) {
  const day = new Date(start + "T00:00:00Z");
  while (days > 0) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() % 6 !== 0) days--;
  }
  return day.toISOString().slice(0, 10);
}

export function assess(order: Order, today = TODAY) {
  const due = addWorkingDays(order.receivedOn, targets[order.service]);
  const risk =
    order.stage === "DELIVERED"
      ? "Complete"
      : due < today
        ? "Late"
        : due <= addWorkingDays(today, 2)
          ? "At risk"
          : "On track";
  const earlier = order.neededBy && order.neededBy < due;
  return {
    ...order,
    due,
    risk,
    priorityDate: earlier ? order.neededBy! : due,
    priorityReason: earlier ? "Customer needs it" : "Service due",
  };
}
export type Row = ReturnType<typeof assess>;
export function morning(rows: Row[]) {
  return rows
    .filter((o) => o.stage !== "DELIVERED")
    .sort(
      (a, b) =>
        a.priorityDate.localeCompare(b.priorityDate) ||
        a.stageSince.localeCompare(b.stageSince) ||
        a.reference.localeCompare(b.reference),
    )
    .slice(0, 10);
}

export class RuleError extends Error {}
export function transition(
  order: Order,
  action: string,
  reason?: string,
): Pick<Order, "stage" | "heldFrom" | "holdReason"> {
  const { stage, heldFrom } = order;
  if (stage === "DELIVERED")
    throw new RuleError("Delivered orders are closed.");
  if (stage === "ON_HOLD") {
    if (action !== "resume" || !heldFrom)
      throw new RuleError("Resume this order first.");
    return { stage: heldFrom, heldFrom: null, holdReason: null };
  }
  if (action === "hold") {
    if (!reason?.trim()) throw new RuleError("Give a reason for the hold.");
    return { stage: "ON_HOLD", heldFrom: stage, holdReason: reason.trim() };
  }
  if (action !== "advance")
    throw new RuleError("Invalid action for this stage.");
  return {
    stage: stages[stages.indexOf(stage) + 1],
    heldFrom: null,
    holdReason: null,
  };
}
