// The three weekly 1-hour programs and their 60-minute clock:
// 4 topics of 10 minutes, each followed by an ad break of up to 3 one-minute spots.

export type ShowCode = "SAT" | "TUE" | "THU";

export const SHOWS: Record<ShowCode, { name: string; nameAm: string; weekday: number }> = {
  SAT: { name: "News interpretation and analysis", nameAm: "የዜና ትንታኔ", weekday: 6 },
  TUE: { name: "Entertainment and culture", nameAm: "መዝናኛ እና ባህል", weekday: 2 },
  THU: { name: "General knowledge", nameAm: "አጠቃላይ ዕውቀት", weekday: 4 },
};

export const SHOW_ORDER: ShowCode[] = ["TUE", "THU", "SAT"];
export const BREAKS = [1, 2, 3, 4] as const;
export const POSITIONS = [1, 2, 3] as const;
export const SLOTS_PER_SHOW = BREAKS.length * POSITIONS.length;

// Minute in the hour at which each break starts (see the program clock in the plan).
export const BREAK_START_MINUTE: Record<number, number> = { 1: 13, 2: 26, 3: 39, 4: 52 };

export function showForWeekday(wd: number): ShowCode | null {
  for (const code of Object.keys(SHOWS) as ShowCode[]) {
    if (SHOWS[code].weekday === wd) return code;
  }
  return null;
}

export function parseShows(s: string): ShowCode[] {
  return s.split(",").map((x) => x.trim()).filter((x): x is ShowCode => x in SHOWS);
}
