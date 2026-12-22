import type { Seat } from "./dto/task-config";

export const FIXED_SEAT: Seat = "N";

const RELATIVE_TO_ABSOLUTE: Record<
  "partner" | "lho" | "rho",
  Record<Seat, Seat>
> = {
  partner: { N: "S", S: "N", E: "W", W: "E" },
  lho: { N: "E", E: "S", S: "W", W: "N" },
  rho: { N: "W", W: "S", S: "E", E: "N" },
};

const FILTER_SEAT_NAMES: Record<Seat, "NORTH" | "EAST" | "SOUTH" | "WEST"> = {
  N: "NORTH",
  E: "EAST",
  S: "SOUTH",
  W: "WEST",
};

export function resolveRelativeSeat(
  baseSeat: Seat,
  relative: "partner" | "lho" | "rho",
): Seat {
  return RELATIVE_TO_ABSOLUTE[relative][baseSeat];
}

export function toFilterSeatName(seat: Seat): string {
  return FILTER_SEAT_NAMES[seat];
}

export function declarerOptions(base: Seat, opponents: boolean) {
  const seats: [Seat, string][] = opponents
    ? [
        [resolveRelativeSeat(base, "lho"), "LHO"],
        [resolveRelativeSeat(base, "rho"), "RHO"],
      ]
    : [
        [base, "Me"],
        [resolveRelativeSeat(base, "partner"), "Partner"],
      ];
  return seats.map(([seat, role]) => {
    const direction = seat + toFilterSeatName(seat).slice(1).toLowerCase();
    return [seat, `${role} (${direction})`] as const;
  });
}
