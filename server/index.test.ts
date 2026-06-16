// Happy-path smoke tests for the booking server.
// These tests currently pass. That doesn't mean the service is correct.
//
// Run after `npm run dev:server` is up:
//   npx tsx server/index.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

type SlotSummary = { id: string; taken: boolean };

async function getSlots(): Promise<SlotSummary[]> {
  const r = await fetch(`${BASE}/api/slots`);
  assert.equal(r.status, 200);
  const body = (await r.json()) as { slots: SlotSummary[] };
  return body.slots;
}

async function getFreeSlotId(): Promise<string> {
  const slots = await getSlots();
  const free = slots.find((s) => !s.taken);
  assert.ok(free, "expected at least one free slot to test against");
  return free.id;
}

async function createBooking(slotId: string, customerEmail: string) {
  return fetch(`${BASE}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId,
      customerName: "Test User",
      customerEmail,
      customerPhone: "+1 555 0100",
    }),
  });
}

async function waitForSlotToBeTaken(slotId: string, timeoutMs = 180): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const slots = await getSlots();
    const slot = slots.find((s) => s.id === slotId);
    if (slot?.taken) return true;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return false;
}

test("GET /api/slots returns a list", async () => {
  const r = await fetch(`${BASE}/api/slots`);
  assert.equal(r.status, 200);
  const body = await r.json() as { slots: unknown[] };
  assert.ok(Array.isArray(body.slots));
});

test("POST /api/bookings on a free slot returns 201", async () => {
  const slotId = await getFreeSlotId();
  const r = await createBooking(slotId, "happy@example.com");
  assert.equal(r.status, 201);
  const booking = await r.json();
  assert.ok(booking.id);
  assert.equal(booking.slotId, slotId);
});

test("POST /api/bookings rejects a concurrent duplicate booking", async () => {
  const slotId = await getFreeSlotId();

  // Fire two requests for the same slot without awaiting either first.
  const [r1, r2] = await Promise.all([
    createBooking(slotId, "race-a@example.com"),
    createBooking(slotId, "race-b@example.com"),
  ]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);

  assert.deepEqual(statuses, [201, 409]);

  // Once one booking is committed, all later attempts must be rejected.
  const r3 = await createBooking(slotId, "race-c@example.com");
  assert.equal(r3.status, 409);
});

test("GET /api/slots marks slot taken while booking write is pending", async () => {
  const slotId = await getFreeSlotId();

  // Start request and observe the slot during the artificial DB delay.
  const bookingRequest = createBooking(slotId, "pending@example.com");
  const becameTakenBeforeCommit = await waitForSlotToBeTaken(slotId);

  assert.equal(becameTakenBeforeCommit, true);

  const bookingResponse = await bookingRequest;
  assert.equal(bookingResponse.status, 201);
});
