// Unit tests for slot generation / availability — the source of bug #2:
// "the list of available slots sometimes shows times that are clearly in the past."
//
// These run with no server: `npx tsx --test server/slots.test.ts`
import assert from "node:assert/strict";
import { test } from "node:test";
import { generateSlots, availableSlots } from "./index.ts";

const HOUR = 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// generateSlots is correct *at the moment it is called*. These pass — and on
// their own they give false confidence, because the real bug is that the slot
// list is generated ONCE at startup and never refreshed (index.ts:30).
// ---------------------------------------------------------------------------

test("generateSlots: every slot is in the future relative to `now`", () => {
  const now = new Date("2026-06-16T10:17:23.456Z");
  const slots = generateSlots(now);
  for (const s of slots) {
    assert.ok(
      Date.parse(s.startsAt) > now.getTime(),
      `slot ${s.id} (${s.startsAt}) is not after now`,
    );
  }
});

test("generateSlots: first slot is the next full UTC hour, slots are hourly", () => {
  const now = new Date("2026-06-16T10:17:23.456Z");
  const slots = generateSlots(now);
  assert.equal(slots.length, 24);
  assert.equal(slots[0].startsAt, "2026-06-16T11:00:00.000Z");
  for (let i = 1; i < slots.length; i++) {
    assert.equal(
      Date.parse(slots[i].startsAt) - Date.parse(slots[i - 1].startsAt),
      HOUR,
    );
  }
});

// ---------------------------------------------------------------------------
// The actual bug #2 reproduction: the list is generated at server-start and
// cached. As real time advances past those times, the cached slots go stale.
// ---------------------------------------------------------------------------

test("cached slots go stale: a list generated earlier contains past times", () => {
  const serverStart = new Date("2026-06-16T08:00:00.000Z");
  const cached = generateSlots(serverStart); // what index.ts holds in `slots`

  const threeHoursLater = serverStart.getTime() + 3 * HOUR;
  const stale = cached.filter((s) => Date.parse(s.startsAt) <= threeHoursLater);

  // This is exactly the symptom users reported: stale, in-the-past entries.
  assert.ok(stale.length > 0, "expected the cached list to contain past slots");
});

test("availableSlots never returns a slot in the past (this is the guard)", () => {
  const serverStart = new Date("2026-06-16T08:00:00.000Z");
  const cached = generateSlots(serverStart);

  const nowMs = serverStart.getTime() + 3 * HOUR; // 3h after startup
  const visible = availableSlots(cached, nowMs, new Set(), new Set());

  assert.ok(visible.length > 0, "should still surface upcoming slots");
  for (const s of visible) {
    assert.ok(
      Date.parse(s.startsAt) > nowMs,
      `availableSlots leaked a past slot: ${s.id} (${s.startsAt})`,
    );
  }
});

test("availableSlots flags taken and pending slots", () => {
  const now = new Date("2026-06-16T10:00:00.000Z");
  const slots = generateSlots(now);
  const visible = availableSlots(
    slots,
    now.getTime(),
    new Set([slots[0].id]),
    new Set([slots[1].id]),
  );
  assert.equal(visible.find((s) => s.id === slots[0].id)?.taken, true);
  assert.equal(visible.find((s) => s.id === slots[1].id)?.taken, true);
  assert.equal(visible.find((s) => s.id === slots[2].id)?.taken, false);
});
