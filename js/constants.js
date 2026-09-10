/* ============================================================
   Shared constants for the New Outlets Tracker.
   (No startup dataset — all outlet data now lives in Firestore.)
   ============================================================ */

/* Default financial assumptions — merged with whatever is saved in Firestore. */
export const DEFAULT_ASSUMPTIONS = {
  currency: "LKR",
  monthlyTurnoverByFormat: { "4K": 5000000, "5K": 6500000, "7K": 9000000, "9K": 12500000, "10K": 14000000 },
  grossMarginPct: 18,          // % margin used to turn lost turnover into lost profit
  fitOutCostByFormat: { "4K": 18000000, "5K": 22000000, "7K": 28000000, "9K": 36000000, "10K": 42000000 },
  fyStartMonth: "Apr"          // financial year starts in April
};

/* Canonical financial-year month order (FY starts April, ends March). */
export const MONTH_ORDER = ["Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar"];
export const MONTH_FULL = { Mar:"March",Apr:"April",May:"May",Jun:"June",Jul:"July",Aug:"August",Sep:"September",Oct:"October",Nov:"November",Dec:"December",Jan:"January",Feb:"February" };
