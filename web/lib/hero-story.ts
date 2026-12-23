/** One example treasury told across the hero tiles. The cash is exactly what the next payouts need. */
export const STORY = {
  payouts: [
    { name: "Payroll", amount: 22_000, due: "Friday" },
    { name: "Suppliers", amount: 8_000, due: "Friday" },
    { name: "Refunds", amount: 4_000, due: "Friday" },
  ],
  cash: 34_000,
  fund: 62_000,
  /** Part of the fund already ordered back. */
  returning: { amount: 12_000, ordered: "Wed", arrives: "Thu", arrivesLong: "Thursday" },
  cutoffHour: 15,
  paid: { amount: 9_500, name: "Contractors", at: "10:00 AM" },
} as const;
