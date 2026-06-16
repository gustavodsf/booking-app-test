import type { Slot, Booking } from "./types";

export async function fetchSlots(): Promise<Slot[]> {
  const r = await fetch("/api/slots");
  const data = await r.json();
  return data.slots;
}

export async function createBooking(input: {
  slotId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}): Promise<Booking> {
  const r = await fetch("/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error ?? "booking failed");
  }
  return r.json();
}

export function formatSlot(startsAtIso: string): string {
  // The server sends UTC ISO strings (with a trailing "Z"). Parse the full
  // string so it's interpreted as UTC, then toLocaleString() renders it in the
  // viewer's own timezone. Slicing off the "Z" would make Date treat the time
  // as local, showing the office's wall-clock time to everyone.
  const d = new Date(startsAtIso);
  return d.toLocaleString();
}
