import { newId, VEHICLE_TYPES } from './events.js';
import type { VehicleType } from './events.js';

/**
 * Pre-purchase simulation — one acquisition scenario (a vehicle plus a
 * financing mode) projected over its holding period. A simulation is a sync
 * grain of its own, next to the vehicles (see `simulationGrains` helpers in
 * domain/payload.ts).
 *
 * Amounts are *nominal* (the euros of the day they are paid, as entered);
 * the constant-euros view only multiplies each dated flow by a price-level
 * factor, exactly as the vehicle cost engine does (`PriceFactor` in
 * domain/costs.ts). The future has no price index, so the factor comes from
 * an assumed annual inflation rate (`inflationFactor`).
 */

/** How the vehicle is acquired. Same four modes as the vehicle acquisition tab. */
export type SimFinancing = 'cash' | 'credit' | 'lld' | 'loa';

export const SIM_FINANCINGS: SimFinancing[] = ['cash', 'credit', 'lld', 'loa'];

/** Energy stream of the simulated vehicle (hybrids: enter a blended figure). */
export type SimEnergy = 'fuel' | 'electric';

export const SIM_ENERGIES: SimEnergy[] = ['fuel', 'electric'];

/** Serialized simulation — the sync grain. All amounts in the currency,
 *  distances in km, energy in L or kWh (metric, whatever the display units). */
export interface SimulationData {
  id: string;
  name: string;
  /** Body type — drives the card icon. */
  vehicleType: VehicleType;
  energyType: SimEnergy;
  financing: SimFinancing;
  /** Paid at signature: the price (cash), the down payment (credit) or the
   *  initial/increased first rent (leases). */
  initialAmount: number;
  /** Carte grise — a one-off, never recovered cost. */
  registrationFee: number;
  /** Monthly instalment (credit, LLD, LOA). */
  instalment: number;
  /** Number of monthly instalments (credit, LLD, LOA). */
  instalments: number;
  /** LOA: price of the buyout option, paid with the last instalment. */
  optionAmount: number;
  /** LOA: the option is exercised — the vehicle is kept (owned regime). */
  optionExercised: boolean;
  /** Months the vehicle is kept (owned regime — leases last as long as
   *  their contract). */
  durationMonths: number;
  /** Resale value at the end of the holding period (owned regime). */
  resaleValue: number;
  /** Reconditioning bill at the end: charged by the lessor when a rented
   *  vehicle is returned, or paid to sell an owned one. */
  restorationCost: number;
  kmPerYear: number;
  insurancePerYear: number;
  maintenancePerYear: number;
  otherPerYear: number;
  /** Energy consumption per 100 km — litres or kWh. */
  consumption: number;
  /** Price of a litre or a kWh. */
  energyPrice: number;
}

const NUMERIC_KEYS = [
  'initialAmount', 'registrationFee', 'instalment', 'instalments', 'optionAmount',
  'durationMonths', 'resaleValue', 'restorationCost', 'kmPerYear', 'insurancePerYear',
  'maintenancePerYear', 'otherPerYear', 'consumption', 'energyPrice'
] as const satisfies readonly (keyof SimulationData)[];

/** Typical consumption (per 100 km) and unit price of each energy — what the
 *  form proposes when the energy of a simulation changes. */
export const TYPICAL_ENERGY: Record<SimEnergy, { consumption: number; price: number }> = {
  fuel: { consumption: 6.5, price: 1.8 },
  electric: { consumption: 16, price: 0.25 }
};

/** A blank simulation: nothing entered yet (every amount is 0), and the first
 *  choice of each menu. No figure is made up on the user's behalf. */
export function defaultSimulation(name: string, id: string = newId()): SimulationData {
  return {
    id,
    name,
    vehicleType: 'car',
    energyType: 'fuel',
    financing: 'cash',
    initialAmount: 0,
    registrationFee: 0,
    instalment: 0,
    instalments: 0,
    optionAmount: 0,
    optionExercised: false,
    durationMonths: 0,
    resaleValue: 0,
    restorationCost: 0,
    kmPerYear: 0,
    insurancePerYear: 0,
    maintenancePerYear: 0,
    otherPerYear: 0,
    consumption: 0,
    energyPrice: 0
  };
}

/** Builds a simulation from the defaults and a partial set of fields. */
export function createSimulation(name: string, patch: Partial<Omit<SimulationData, 'id'>> = {}): SimulationData {
  return { ...defaultSimulation(name), ...patch, name };
}

/**
 * Normalizes a stored simulation: missing or invalid fields take their
 * default, unknown ones are dropped — so the grain hashed by the sync
 * engine is the same on every device. undefined when there is no usable id.
 */
export function hydrateSimulation(raw: unknown): SimulationData | undefined {
  if (raw === null || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id === '') return undefined;
  const sim = defaultSimulation(typeof r.name === 'string' ? r.name : '', r.id);
  for (const key of NUMERIC_KEYS) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) sim[key] = v;
  }
  if (VEHICLE_TYPES.includes(r.vehicleType as VehicleType)) sim.vehicleType = r.vehicleType as VehicleType;
  if (SIM_ENERGIES.includes(r.energyType as SimEnergy)) sim.energyType = r.energyType as SimEnergy;
  if (SIM_FINANCINGS.includes(r.financing as SimFinancing)) sim.financing = r.financing as SimFinancing;
  if (typeof r.optionExercised === 'boolean') sim.optionExercised = r.optionExercised;
  return sim;
}

/** Rented regime: an LLD, or an LOA returned at the end — no depreciation,
 *  rents are costs. Owned otherwise (cash, credit, LOA with the option exercised). */
export function isRentedSim(sim: SimulationData): boolean {
  return sim.financing === 'lld' || (sim.financing === 'loa' && !sim.optionExercised);
}

/** Number of monthly instalments actually paid. */
function instalmentCount(sim: SimulationData): number {
  if (sim.financing === 'cash' || sim.instalment <= 0) return 0;
  return Math.max(0, Math.round(sim.instalments));
}

/** Months the scenario covers: the holding period, stretched to the end of
 *  the schedule when it runs longer, or the contract length for a rental. */
export function horizonMonths(sim: SimulationData): number {
  const n = instalmentCount(sim);
  const kept = Math.max(1, Math.round(sim.durationMonths));
  if (isRentedSim(sim)) return Math.max(1, n);
  return Math.max(kept, n);
}

/** Price-level multiplier of a flow paid `month` months after signature
 *  (1 = nominal euros). */
export type SimFactor = (month: number) => number;

export const NOMINAL: SimFactor = () => 1;

/** Constant-euros factor for an assumed annual inflation rate in percent:
 *  a euro paid in `m` months is worth (1 + rate)^(−m/12) of today's euro. */
export function inflationFactor(annualPercent: number): SimFactor {
  const rate = 1 + annualPercent / 100;
  if (!(rate > 0) || rate === 1) return NOMINAL;
  return month => rate ** (-month / 12);
}

/** A line of the cost breakdown, in display order. */
export type SimLine =
  | 'depreciation' | 'rent' | 'registration' | 'energy' | 'insurance'
  | 'maintenance' | 'other' | 'restoration';

export const SIM_LINES: SimLine[] = [
  'depreciation', 'rent', 'registration', 'energy', 'insurance', 'maintenance', 'other', 'restoration'
];

export type SimLines = Record<SimLine, number>;

/** One year of the scenario (year 1 starts at signature). */
export interface SimYear {
  year: number;
  /** Months of the scenario falling in this year (12, fewer for the last). */
  months: number;
  /** Real cash outflows of the year. */
  expenses: number;
  lines: SimLines;
  /** Sum of the lines. */
  total: number;
}

export interface SimulationResult {
  rented: boolean;
  months: number;
  /** Distance driven over the whole scenario, km. */
  km: number;
  lines: SimLines;
  /** Total cost of the scenario — the sum of the lines. */
  total: number;
  /** Real cash outflows over the scenario (resale proceeds not deducted). */
  expenses: number;
  /** Resale proceeds at the end (0 for a rented vehicle). */
  resale: number;
  perMonth: number;
  /** Total cost per km, undefined without a distance. */
  perKm?: number;
  years: SimYear[];
}

const emptyLines = (): SimLines => ({
  depreciation: 0, rent: 0, registration: 0, energy: 0, insurance: 0,
  maintenance: 0, other: 0, restoration: 0
});

const sumLines = (lines: SimLines): number => SIM_LINES.reduce((acc, l) => acc + lines[l], 0);

/**
 * Projects the scenario month by month and consolidates it.
 *
 * - Owned: the cost of acquiring is the depreciation — what was invested
 *   (down payment + every instalment + the LOA buyout, interest included)
 *   minus the resale value; instalments are not costs themselves. Each side
 *   is taken at the price level of its own dates, so in constant euros a
 *   credit repaid in the future is worth less than cash paid today. The
 *   depreciation is spread evenly over the months.
 * - Rented: rents are costs, with the initial payment amortized over the
 *   contract (as for a recorded vehicle); no depreciation, no resale.
 * - The registration fee is a cost in both regimes (never recovered).
 * - Running costs are spread evenly over the months; the reconditioning
 *   bill falls on the last month.
 */
export function simulate(sim: SimulationData, factor: SimFactor = NOMINAL): SimulationResult {
  const months = horizonMonths(sim);
  const rented = isRentedSim(sim);
  const n = instalmentCount(sim);
  const exercised = sim.financing === 'loa' && sim.optionExercised;

  const costs: { month: number; line: SimLine; amount: number }[] = [];
  const outflows: { month: number; amount: number }[] = [];
  const cost = (month: number, line: SimLine, amount: number): void => {
    if (amount !== 0) costs.push({ month, line, amount: amount * factor(month) });
  };
  const outflow = (month: number, amount: number): void => {
    if (amount !== 0) outflows.push({ month, amount: amount * factor(month) });
  };

  // Acquisition: cash flows, and the part of them that is a cost.
  outflow(0, sim.initialAmount);
  outflow(0, sim.registrationFee);
  cost(0, 'registration', sim.registrationFee);
  for (let m = 1; m <= n; m++) outflow(m, sim.instalment);
  if (exercised) outflow(n, sim.optionAmount);
  if (rented) {
    if (n === 0) {
      cost(0, 'rent', sim.initialAmount);
    } else {
      for (let m = 1; m <= n; m++) cost(m, 'rent', sim.instalment + sim.initialAmount / n);
    }
  } else {
    const invested = sim.initialAmount * factor(0)
      + Array.from({ length: n }, (_, i) => sim.instalment * factor(i + 1)).reduce((a, b) => a + b, 0)
      + (exercised ? sim.optionAmount * factor(n) : 0);
    // Already expressed at the price level of each date — no factor applied again.
    const depreciation = invested - sim.resaleValue * factor(months);
    for (let m = 1; m <= months; m++) costs.push({ month: m, line: 'depreciation', amount: depreciation / months });
  }

  // Running costs and end-of-scenario bill.
  const energyPerYear = sim.kmPerYear * sim.consumption / 100 * sim.energyPrice;
  for (let m = 1; m <= months; m++) {
    cost(m, 'energy', energyPerYear / 12);
    cost(m, 'insurance', sim.insurancePerYear / 12);
    cost(m, 'maintenance', sim.maintenancePerYear / 12);
    cost(m, 'other', sim.otherPerYear / 12);
    outflow(m, (energyPerYear + sim.insurancePerYear + sim.maintenancePerYear + sim.otherPerYear) / 12);
  }
  cost(months, 'restoration', sim.restorationCost);
  outflow(months, sim.restorationCost);

  const yearCount = Math.ceil(months / 12);
  const years: SimYear[] = Array.from({ length: yearCount }, (_, i) => ({
    year: i + 1,
    months: Math.min(12, months - 12 * i),
    expenses: 0,
    lines: emptyLines(),
    total: 0
  }));
  // Month 0 (signature) belongs to the first year.
  const yearOf = (month: number): SimYear => years[Math.max(1, Math.ceil(month / 12)) - 1];
  const lines = emptyLines();
  for (const c of costs) {
    lines[c.line] += c.amount;
    yearOf(c.month).lines[c.line] += c.amount;
  }
  let expenses = 0;
  for (const o of outflows) {
    expenses += o.amount;
    yearOf(o.month).expenses += o.amount;
  }
  for (const y of years) y.total = sumLines(y.lines);

  const total = sumLines(lines);
  const km = sim.kmPerYear * months / 12;
  return {
    rented, months, km, lines, total, expenses,
    resale: rented ? 0 : sim.resaleValue * factor(months),
    perMonth: total / months,
    perKm: km > 0 ? total / km : undefined,
    years
  };
}
