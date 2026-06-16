// Unit tests for formatSlot — the source of bug #3:
// "the booking confirmation shows the wrong time for users in a different
//  timezone than the office."
//
// The server sends UTC ISO strings (e.g. "2026-06-16T14:00:00.000Z").
// formatSlot must interpret them as UTC and render them in the *viewer's*
// local timezone. The old bug sliced off the trailing "Z", which made Date
// parse the time as local — so everyone saw the office's wall-clock time.
//
// These run with no server. We pin TZ to a non-UTC zone so the bug is
// observable regardless of the machine's real timezone:
//   TZ=America/New_York npx tsx --test client/bookingApi.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSlot } from "./bookingApi.ts";

// America/New_York is UTC-4 in June (EDT), so a 14:00Z slot is 10:00 local.
// Force it here so the test is deterministic on any host.
process.env.TZ = "America/New_York";

const ISO = "2026-06-16T14:00:00.000Z";

test("formatSlot renders the UTC instant in the viewer's local timezone", () => {
  // The full ISO string (with Z) is the correct UTC instant; toLocaleString
  // then converts it to the active timezone.
  assert.equal(formatSlot(ISO), new Date(ISO).toLocaleString());
});

test("formatSlot does NOT treat the slot's wall-clock time as local (bug #3)", () => {
  // The historical bug stripped the "Z" and parsed the result as local time,
  // showing the office's 14:00 to everyone regardless of timezone.
  const buggyLocalParse = new Date(ISO.slice(0, 19)).toLocaleString();
  assert.notEqual(
    formatSlot(ISO),
    buggyLocalParse,
    "formatSlot is parsing the time as local — the Z is being dropped",
  );
});

test("formatSlot shifts the displayed hour by the UTC offset", () => {
  // 14:00 UTC in America/New_York (EDT, UTC-4) must display as the 10 o'clock
  // hour, not 14:00 / 2 PM.
  const out = formatSlot(ISO);
  assert.match(out, /10:00/, `expected 10:00 local, got "${out}"`);
  assert.doesNotMatch(out, /14:00|2:00:00 PM/, `still showing office time: "${out}"`);
});

test("formatSlot accepts ISO strings without milliseconds", () => {
  // Defensive: the parser should not depend on the millisecond component.
  assert.equal(
    formatSlot("2026-06-16T14:00:00Z"),
    new Date("2026-06-16T14:00:00Z").toLocaleString(),
  );
});
