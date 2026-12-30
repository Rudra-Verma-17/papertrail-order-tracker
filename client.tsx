import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  CalendarDays,
  ArrowUpRight,
  ChevronRight,
  Sunrise,
  Search,
  X,
  ArrowRight,
  Pause,
  CheckCircle2,
  Clock3,
  TriangleAlert,
  Inbox,
} from "lucide-react";
import { TODAY, stages, morning, type Row, type Stage } from "./rules";
import "./client.css";

const services = {
  POLICE_CERT: "Police certificate",
  APOSTILLE: "Apostille",
  FINGERPRINT: "Fingerprinting",
};
const labels = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Documents checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On hold",
};
const details = {
  RECEIVED: "We have your order. Next, we’ll review your documents.",
  DOCS_CHECKED:
    "We’ve checked your documents and will submit your application next.",
  SUBMITTED:
    "Your application is with the issuing office. We’re waiting for their response.",
  ISSUED: "Your document is ready. We’re arranging delivery.",
  DELIVERED: "Your document has been delivered.",
  ON_HOLD:
    "Your order is paused. Please contact PaperTrail with your reference to check what’s needed.",
};
const date = (d: string) =>
  new Date(d + "T00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...(d.slice(0, 4) !== TODAY.slice(0, 4) ? { year: "numeric" } : {}),
  });
async function api(url: string, body?: object) {
  const res = await fetch(
    "/api/" + url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
function Customer() {
  const [order, set] = useState<Pick<Row, "reference" | "service" | "stage">>();
  const [error, fail] = useState("");
  return (
    <main className="customer">
      <h1>Track your order</h1>
      <p>Use the details from your confirmation email.</p>
      <form
        onChange={() => {
          set(undefined);
          fail("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            set(
              await api(
                "status",
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            );
          } catch (err) {
            fail((err as Error).message);
          }
        }}
      >
        <label>
          Order reference
          <input required name="reference" placeholder="PT-1234" />
        </label>
        <label>
          Email address
          <input
            required
            type="email"
            name="email"
            placeholder="you@example.com"
          />
        </label>
        <button className="primary">
          Check status <ArrowRight />
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {order && (
        <section aria-live="polite">
          <b>
            {order.reference} · {services[order.service]}
          </b>
          <h2>{labels[order.stage]}</h2>
          {details[order.stage]}
        </section>
      )}
    </main>
  );
}

type EventRow = {
  id: number;
  previous: Stage;
  current: Stage;
  actor: string;
  reason: string | null;
  at: string;
};
function Drawer({
  o,
  close,
  reload,
}: {
  o: Row;
  close: () => void;
  reload: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [actor, name] = useState(sessionStorage.actor || "");
  const [reason, explain] = useState("");
  const [holding, hold] = useState(false);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [events, history] = useState<EventRow[]>([]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    api("orders/" + o.reference + "/history")
      .then(history)
      .catch(() => fail("History unavailable"));
  }, [o.version]);
  async function change() {
    wait(true);
    fail("");
    try {
      await api("orders/" + o.reference, {
        actor,
        version: o.version,
        action: holding ? "hold" : o.stage === "ON_HOLD" ? "resume" : "advance",
        reason,
      });
      sessionStorage.actor = actor;
      hold(false);
      explain("");
      await reload();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close}>
      <div className="line">
        <b>{o.reference}</b>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <h2>{o.customerName}</h2>
      <p>
        {services[o.service]} · Received {date(o.receivedOn)}
      </p>
      <section>
        <b>{labels[o.stage]}</b> since {date(o.stageSince)}
        <p>
          Due {date(o.due)} · {o.risk}
        </p>
        {o.neededBy && <p>Customer needs it by {date(o.neededBy)}</p>}
        {o.heldFrom && (
          <>
            Paused at {labels[o.heldFrom]}
            <p>
              {o.holdReason ||
                "Reason missing in import. Follow up with staff."}
            </p>
          </>
        )}
      </section>
      {o.stage !== "DELIVERED" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change();
          }}
        >
          <label>
            Your name
            <input
              value={actor}
              maxLength={80}
              onChange={(e) => name(e.target.value)}
              required
              placeholder="For the activity log"
            />
          </label>
          {holding && (
            <label>
              Hold reason
              <input
                required
                maxLength={500}
                value={reason}
                onChange={(e) => explain(e.target.value)}
              />
            </label>
          )}
          <div className="actions">
            <button className="primary" disabled={busy}>
              {holding
                ? "Confirm hold"
                : o.heldFrom
                  ? "Resume at " + labels[o.heldFrom]
                  : "Move to " +
                    labels[
                      stages[
                        stages.indexOf(o.stage as (typeof stages)[number]) + 1
                      ]
                    ]}
            </button>
            {!o.heldFrom && (
              <button
                type="button"
                disabled={busy}
                onClick={() => hold(!holding)}
              >
                {holding ? "Cancel" : "Put on hold"}
              </button>
            )}
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>Order history</h3>
      {events.map((e) => (
        <article key={e.id}>
          <b>
            {labels[e.previous]} → {labels[e.current]}
          </b>
          {e.reason && <div>{e.reason}</div>}
          <p>
            {e.actor} · {new Date(e.at).toLocaleString()}
          </p>
        </article>
      ))}
      {!events.length && <p>No changes since import.</p>}
    </dialog>
  );
}

function Operations() {
  const [orders, set] = useState<Row[]>([]);
  const [error, fail] = useState("");
  const [ref, open] = useState("");
  const [stage, filter] = useState("");
  const [risk, select] = useState("");
  const [query, search] = useState("");
  const [top, toggle] = useState(false);
  async function reload() {
    set(await api("orders"));
    fail("");
  }
  useEffect(() => {
    reload().catch(() => fail("Could not load orders. Please refresh."));
  }, []);
  const chosen = orders.find((o) => o.reference === ref);
  const rows = (top ? morning(orders) : orders).filter(
    (o) =>
      (!stage || stage === o.stage) &&
      (!risk || risk === o.risk) &&
      (o.customerName + " " + o.reference)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function reset() {
    select("");
    filter("");
    search("");
  }
  const cards = [
    [
      "Open orders",
      orders.filter((o) => o.stage !== "DELIVERED").length,
      Inbox,
    ],
    ["Late", orders.filter((o) => o.risk === "Late").length, TriangleAlert],
    ["At risk", orders.filter((o) => o.risk === "At risk").length, Clock3],
    ["On hold", orders.filter((o) => o.stage === "ON_HOLD").length, Pause],
  ] as const;
  return (
    <main>
      <div className="line">
        <h1>Order desk</h1>
        <span className="date">
          <CalendarDays />
          {new Date(TODAY).toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="cards">
        {cards.map(([label, count, Icon]) => (
          <div key={label}>
            <i>
              <Icon />
            </i>
            <div>
              {label}
              <strong>{count}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="tabs">
        <button
          aria-pressed={!top}
          onClick={() => {
            reset();
            toggle(false);
          }}
        >
          All orders
        </button>
        <button
          aria-pressed={top}
          onClick={() => {
            reset();
            toggle(true);
          }}
        >
          <Sunrise />
          Morning 10
        </button>
      </div>
      {top && (
        <section>
          Open orders ranked by the earlier of customer need and service due
          date. Older stages break ties. Follow up on holds.
        </section>
      )}
      <div className="tools">
        <div className="search">
          <Search />
          <input
            aria-label="Search orders"
            placeholder="Search name or reference"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <select
          aria-label="Stage"
          value={stage}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All stages</option>
          {Object.entries(labels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="Timing"
          value={risk}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All timings</option>
          {["Late", "At risk", "On track", "Complete"].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        {(stage || risk || query) && <button onClick={reset}>Clear</button>}
        <small>{rows.length} shown</small>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                top ? "Rank / Ref" : "Reference",
                "Customer",
                "Service",
                "Stage",
                "Due date",
                "Timing",
                top ? "Priority driver" : "Needed by",
                "",
              ].map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.reference} onClick={() => open(o.reference)}>
                <td>
                  <button>
                    {top &&
                      morning(orders).findIndex(
                        (x) => x.reference === o.reference,
                      ) +
                        1 +
                        " · "}
                    {o.reference}
                  </button>
                </td>
                <td>{o.customerName}</td>
                <td>{services[o.service]}</td>
                <td>
                  <span className={o.stage}>{labels[o.stage]}</span>
                </td>
                <td>{date(o.due)}</td>
                <td>
                  <b className={"badge " + o.risk.split(" ")[0]}>{o.risk}</b>
                </td>
                <td>
                  {top
                    ? o.priorityReason + " · " + date(o.priorityDate)
                    : o.neededBy
                      ? date(o.neededBy)
                      : "—"}
                </td>
                <td>
                  <ChevronRight />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>No matching orders.</p>}
      </div>
      {chosen && <Drawer o={chosen} close={() => open("")} reload={reload} />}
    </main>
  );
}
const staff = location.port === "3100";
createRoot(document.getElementById("root")!).render(
  <>
    <header>
      <nav>
        <Layers size={28} />
        PaperTrail
        {staff && (
          <>
            <span>Operations</span>
            <a href="http://127.0.0.1:3101/" target="_blank" rel="noreferrer">
              Customer portal <ArrowUpRight />
            </a>
          </>
        )}
      </nav>
    </header>
    {staff ? <Operations /> : <Customer />}
  </>,
);
