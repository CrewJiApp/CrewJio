// Saves a flight-change plan (shared/src/flight-change.ts). Adds first, updates next, deletes
// last, so a failed save never loses a day. Safe to run again: the plan is worked out from what
// is saved, and a layover night that is already there is not added twice.
import type { FlightChangePlan } from '@crewjio/shared';

import { backend } from '@/lib/backend';

export async function applyFlightChange(userId: string, plan: FlightChangePlan): Promise<void> {
  if (plan.inserts.length > 0) await backend.addDuties(userId, plan.inserts);
  for (const u of plan.updates) await backend.updateDuty(u.id, u.duty);
  for (const id of plan.deletes) await backend.deleteDuty(id);
}
