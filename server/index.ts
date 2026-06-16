import express from "express";
import type { Request, Response } from "express";
import { pathToFileURL } from "node:url";

// ============================================================
//  Booking service — tiny appointment scheduler
// ============================================================
//  GET  /api/slots                — list all slots (with availability)
//  POST /api/bookings             — book a slot
//  GET  /api/bookings/:id         — fetch a booking
// ============================================================

type Slot = {
  id: string;
  // ISO datetime (UTC) when the slot starts
  startsAt: string;
  durationMinutes: number;
};

type Booking = {
  id: string;
  slotId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  createdAt: string;
};

// In-memory data ---------------------------------------------------------

const slots: Slot[] = generateSlots();
const bookings: Booking[] = [];

// Tracks slots that have passed the duplicate check but whose write is still
// in-flight inside the simulated DB delay. Because Node.js is single-threaded,
// adding to this Set before the setTimeout is atomic with respect to any
// other incoming request handler, closing the double-booking race window.
const pendingSlotIds = new Set<string>();

export function generateSlots(now: Date = new Date()): Slot[] {
  // 24 slots, one per hour starting from the next full UTC hour relative to `now`.
  const start = new Date(now);
  start.setUTCMinutes(0, 0, 0);
  start.setUTCHours(start.getUTCHours() + 1);
  const out: Slot[] = [];
  for (let i = 0; i < 24; i++) {
    const dt = new Date(start.getTime() + i * 60 * 60 * 1000);
    out.push({
      id: "s" + (i + 1),
      startsAt: dt.toISOString(),
      durationMinutes: 60,
    });
  }
  return out;
}

// Compute the slots a client should see: drop anything already in the past
// (the source list is generated once at startup and never refreshed, so this
// filter is what actually keeps stale/past slots out of the response), and
// annotate each remaining slot with its taken status.
export function availableSlots(
  allSlots: Slot[],
  nowMs: number,
  taken: Set<string>,
  pending: Set<string>,
): Array<Slot & { taken: boolean }> {
  return allSlots
    .filter((s) => Date.parse(s.startsAt) > nowMs)
    .map((s) => ({ ...s, taken: taken.has(s.id) || pending.has(s.id) }));
}

// Routes -----------------------------------------------------------------

const app = express();
app.use(express.json());

app.get("/api/slots", (_req: Request, res: Response) => {
  const taken = new Set(bookings.map((b) => b.slotId));
  const available = availableSlots(slots, Date.now(), taken, pendingSlotIds);
  res.json({ slots: available });
});

app.post("/api/bookings", (req: Request, res: Response) => {
  const { slotId, customerName, customerEmail, customerPhone } = req.body ?? {};

  console.log("[bookings] new booking request:", JSON.stringify(req.body));

  if (!slotId || !customerEmail) {
    return res.status(400).json({ error: "slotId and customerEmail are required" });
  }

  const slot = slots.find((s) => s.id === slotId);
  if (!slot) return res.status(404).json({ error: "slot not found" });

  // Check both committed bookings and any in-flight writes. This check and
  // the pendingSlotIds.add below run synchronously in the same event-loop
  // tick, so no second request can slip through between them.
  if (bookings.some((b) => b.slotId === slotId) || pendingSlotIds.has(slotId)) {
    return res.status(409).json({ error: "slot already booked" });
  }

  // Reserve the slot before yielding control to the event loop.
  pendingSlotIds.add(slotId);

  // Simulate the latency of writing to a database
  setTimeout(() => {
    pendingSlotIds.delete(slotId);
    const booking: Booking = {
      id: "b" + (bookings.length + 1),
      slotId,
      customerName: customerName ?? "",
      customerEmail,
      customerPhone: customerPhone ?? "",
      createdAt: new Date().toISOString(),
    };
    bookings.push(booking);
    res.status(201).json(booking);
  }, 200);
});

app.get("/api/bookings/:id", (req: Request, res: Response) => {
  const b = bookings.find((x) => x.id === req.params.id);
  return b ? res.json(b) : res.status(404).end();
});

const PORT = 3000;
// Only start listening when run directly (e.g. `tsx server/index.ts`), so unit
// tests can import generateSlots/availableSlots without spinning up the server.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(PORT, () => console.log(`booking server listening on :${PORT}`));
}
