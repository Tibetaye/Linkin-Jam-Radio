import { db } from "./db";
import { addDays, startOfWeek, weekday } from "./dates";
import { BREAKS, POSITIONS, SHOWS, parseShows, showForWeekday, type ShowCode } from "./shows";
import { queuePartnerMessage } from "./messages";
import { COMPANY } from "./company";

export async function bookSlot(input: {
  contractId: string;
  airDate: string;
  breakNo: number;
  position: number;
  adTitle?: string;
}) {
  const contract = await db.contract.findUniqueOrThrow({ where: { id: input.contractId } });
  const show = showForWeekday(weekday(input.airDate));
  if (!show) return { error: "No show airs on that day." };
  if (input.airDate < contract.startDate || input.airDate > contract.endDate) {
    return { error: "That date is outside the contract." };
  }
  if (!parseShows(contract.shows).includes(show)) {
    return { error: "This contract doesn't include that show." };
  }
  const taken = await db.booking.findUnique({
    where: { airDate_breakNo_position: { airDate: input.airDate, breakNo: input.breakNo, position: input.position } },
  });
  if (taken) return { error: "That slot is already booked." };
  await db.booking.create({
    data: {
      partnerId: contract.partnerId,
      contractId: contract.id,
      airDate: input.airDate,
      show,
      breakNo: input.breakNo,
      position: input.position,
      adTitle: input.adTitle || null,
    },
  });
  return { ok: true };
}

// Books `spotsPerWeek` spots in each week from `from` to `to`, spreading them across the
// contract's shows and across breaks, using only free slots. Returns how many were booked.
export async function autoBook(contractId: string, from: string, to: string, adTitle?: string) {
  const contract = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  const shows = parseShows(contract.shows);
  const start = from < contract.startDate ? contract.startDate : from;
  const end = to > contract.endDate ? contract.endDate : to;
  let booked = 0;
  let packageLeft = Infinity;
  if (contract.pricingModel === "PACKAGE") {
    const used = await db.booking.count({ where: { contractId, status: { not: "MISSED" } } });
    packageLeft = contract.packageSpots - used;
  }

  for (let week = startOfWeek(start); week <= end; week = addDays(week, 7)) {
    const days = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => addDays(week, i))
      .filter((d) => d >= start && d <= end)
      .filter((d) => {
        const s = showForWeekday(weekday(d));
        return s !== null && shows.includes(s);
      });
    if (days.length === 0) continue;
    const already = await db.booking.count({
      where: { contractId, airDate: { gte: week, lte: addDays(week, 6) } },
    });
    let need = Math.min(contract.spotsPerWeek - already, packageLeft);
    let round = 0;
    // Round-robin over days, moving to a later break each round so spots are spread out.
    while (need > 0 && round < BREAKS.length * POSITIONS.length) {
      let placedThisRound = false;
      for (const day of days) {
        if (need <= 0) break;
        const taken = await db.booking.findMany({ where: { airDate: day } });
        const mineToday = taken.filter((b) => b.contractId === contractId).map((b) => b.breakNo);
        const free = BREAKS.flatMap((br) => POSITIONS.map((p) => ({ br, p })))
          .filter(({ br, p }) => !taken.some((b) => b.breakNo === br && b.position === p))
          .sort((a, b) => {
            // prefer breaks this contract isn't in yet, then rotate the starting break
            const am = mineToday.includes(a.br) ? 1 : 0;
            const bm = mineToday.includes(b.br) ? 1 : 0;
            if (am !== bm) return am - bm;
            const ar = (a.br - 1 - round + 4) % 4;
            const brr = (b.br - 1 - round + 4) % 4;
            return ar - brr || a.p - b.p;
          });
        const slot = free.at(0);
        if (!slot) continue;
        await db.booking.create({
          data: {
            partnerId: contract.partnerId,
            contractId,
            airDate: day,
            show: showForWeekday(weekday(day))!,
            breakNo: slot.br,
            position: slot.p,
            adTitle: adTitle || null,
          },
        });
        need--;
        packageLeft--;
        booked++;
        placedThisRound = true;
      }
      if (!placedThisRound) break;
      round++;
    }
  }
  return booked;
}

export async function markAired(bookingId: string, airedTime?: string) {
  const b = await db.booking.update({
    where: { id: bookingId },
    data: { status: "AIRED", airedTime: airedTime || null },
    include: { contract: true, partner: true },
  });
  const showName = SHOWS[b.show as ShowCode].name;
  const body =
    `Hello ${b.partner.name}, your advertisement${b.adTitle ? ` "${b.adTitle}"` : ""} aired on ${b.airDate}` +
    `${b.airedTime ? ` at ${b.airedTime}` : ""} during ${COMPANY.program} (${showName}) on ${COMPANY.station}. ` +
    `Thank you for advertising with ${COMPANY.name}.`;
  await queuePartnerMessage(b.partnerId, "AIRED", body);

  if (b.contract.pricingModel === "PACKAGE") {
    const used = await db.booking.count({ where: { contractId: b.contractId, status: "AIRED" } });
    const left = b.contract.packageSpots - used;
    if (left === 5 || left === 0) {
      await queuePartnerMessage(
        b.partnerId,
        "PACKAGE_LOW",
        left === 0
          ? `Your package "${b.contract.title}" has now aired in full. Contact us on ${COMPANY.phones[0]} to renew.`
          : `Your package "${b.contract.title}" has 5 spots left. Contact us on ${COMPANY.phones[0]} to top up.`,
      );
    }
  }
}
