/** Roster times are local, so SIN to SFO lands "earlier" on the clock the same day. Only a landing in the early hours (before 06:00) after a departure earlier in the day counts as the next day. */
export function landsAfterMidnight(depart: string | null | undefined, arrive: string | null | undefined): boolean {
  return !!depart && !!arrive && arrive < '0600' && depart > arrive;
}
