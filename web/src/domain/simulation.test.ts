import { describe, test, expect } from 'bun:test';
import {
  createSimulation, defaultSimulation, hydrateSimulation, horizonMonths, inflationFactor,
  isRentedSim, simulate, SIM_LINES
} from './simulation.js';
import type { SimulationData } from './simulation.js';

/** A scenario with round figures: 15 000 km/yr at 5 L/100 km and 2 €/L is
 *  1 500 €/yr of energy; insurance 600 + maintenance 300 per year. */
const base = (over: Partial<SimulationData> = {}): SimulationData => createSimulation('Test', {
  initialAmount: 20000, resaleValue: 12000, durationMonths: 60, kmPerYear: 15000,
  consumption: 5, energyPrice: 2, insurancePerYear: 600, maintenancePerYear: 300,
  ...over
});

describe('simulate — owned, cash', () => {
  const r = simulate(base());

  test('depreciation is price minus resale, running costs add up over the period', () => {
    expect(r.rented).toBe(false);
    expect(r.months).toBe(60);
    expect(r.lines.depreciation).toBeCloseTo(8000, 6);
    expect(r.lines.energy).toBeCloseTo(7500, 6);
    expect(r.lines.insurance).toBeCloseTo(3000, 6);
    expect(r.lines.maintenance).toBeCloseTo(1500, 6);
    expect(r.lines.rent).toBe(0);
    expect(r.total).toBeCloseTo(8000 + 7500 + 3000 + 1500, 6);
  });

  test('per month, per km, cash outflows and resale', () => {
    expect(r.perMonth).toBeCloseTo(20000 / 60, 6);
    expect(r.km).toBe(75000);
    expect(r.perKm).toBeCloseTo(20000 / 75000, 8);
    expect(r.expenses).toBeCloseTo(20000 + 12000, 6);
    expect(r.resale).toBe(12000);
  });

  test('the yearly rows add up to the totals', () => {
    expect(r.years.map(y => y.year)).toEqual([1, 2, 3, 4, 5]);
    expect(r.years.reduce((a, y) => a + y.total, 0)).toBeCloseTo(r.total, 6);
    expect(r.years.reduce((a, y) => a + y.expenses, 0)).toBeCloseTo(r.expenses, 6);
    // The signature payment falls in the first year.
    expect(r.years[0].expenses).toBeCloseTo(20000 + 2400, 6);
  });
});

describe('simulate — credit', () => {
  test('instalments are not costs: the depreciation carries every invested euro, interest included', () => {
    const sim = base({ financing: 'credit', initialAmount: 2000, instalment: 400, instalments: 48, resaleValue: 10000 });
    const r = simulate(sim);
    expect(r.lines.depreciation).toBeCloseTo(2000 + 48 * 400 - 10000, 6);
    expect(r.lines.rent).toBe(0);
    expect(r.expenses).toBeCloseTo(2000 + 48 * 400 + 2400 * 5, 6);
  });

  test('a schedule longer than the holding period extends the scenario', () => {
    expect(horizonMonths(base({ financing: 'credit', durationMonths: 24, instalment: 300, instalments: 48 }))).toBe(48);
  });

  test('without instalments a credit is just a down payment', () => {
    const r = simulate(base({ financing: 'credit', initialAmount: 15000, instalment: 0, instalments: 36 }));
    expect(r.lines.depreciation).toBeCloseTo(3000, 6);
  });
});

describe('simulate — rentals', () => {
  const lld = base({
    financing: 'lld', initialAmount: 1000, instalment: 300, instalments: 36,
    resaleValue: 99999, restorationCost: 500, durationMonths: 60
  });

  test('the contract length rules, rents amortize the initial payment, no depreciation nor resale', () => {
    const r = simulate(lld);
    expect(isRentedSim(lld)).toBe(true);
    expect(r.months).toBe(36);
    expect(r.lines.depreciation).toBe(0);
    expect(r.lines.rent).toBeCloseTo(36 * 300 + 1000, 6);
    expect(r.resale).toBe(0);
  });

  test('the reconditioning bill falls on the last month and counts as an outflow', () => {
    const r = simulate(lld);
    expect(r.lines.restoration).toBe(500);
    expect(r.years[2].lines.restoration).toBe(500);
    expect(r.years[0].lines.restoration).toBe(0);
    expect(r.expenses).toBeCloseTo(1000 + 36 * 300 + 500 + 36 / 12 * 2400, 6);
  });

  test('an LOA returned is a rental; with the option exercised it is owned', () => {
    const loa = base({
      financing: 'loa', initialAmount: 1000, instalment: 250, instalments: 36,
      optionAmount: 9000, resaleValue: 10000, durationMonths: 48
    });
    expect(isRentedSim(loa)).toBe(true);
    expect(horizonMonths(loa)).toBe(36);

    const kept = { ...loa, optionExercised: true };
    expect(isRentedSim(kept)).toBe(false);
    expect(horizonMonths(kept)).toBe(48);
    const r = simulate(kept);
    expect(r.lines.depreciation).toBeCloseTo(1000 + 36 * 250 + 9000 - 10000, 6);
    expect(r.expenses).toBeCloseTo(1000 + 36 * 250 + 9000 + 48 / 12 * 2400, 6);
  });

  test('the registration fee is a cost in both regimes', () => {
    expect(simulate(base({ registrationFee: 300 })).lines.registration).toBe(300);
    expect(simulate({ ...lld, registrationFee: 300 }).lines.registration).toBe(300);
  });
});

describe('constant euros', () => {
  const lld = base({ financing: 'lld', initialAmount: 0, instalment: 300, instalments: 36, durationMonths: 36 });

  test('no inflation is the nominal view', () => {
    expect(simulate(lld, inflationFactor(0)).total).toBeCloseTo(simulate(lld).total, 8);
    expect(inflationFactor(0)(120)).toBe(1);
  });

  test('a euro paid in a year is worth 1/(1+rate) of today\'s', () => {
    expect(inflationFactor(2)(12)).toBeCloseTo(1 / 1.02, 10);
    expect(inflationFactor(2)(0)).toBe(1);
  });

  test('every cost shrinks and the rows still add up', () => {
    const nominal = simulate(lld);
    const constant = simulate(lld, inflationFactor(2));
    for (const line of ['rent', 'energy', 'insurance', 'maintenance'] as const) {
      expect(constant.lines[line]).toBeLessThan(nominal.lines[line]);
    }
    expect(constant.years.reduce((a, y) => a + y.total, 0)).toBeCloseTo(constant.total, 6);
  });

  test('a credit repaid later is cheaper than the same amount paid cash — only in constant euros', () => {
    const cash = base({ initialAmount: 20000, resaleValue: 12000 });
    const credit = base({ financing: 'credit', initialAmount: 0, instalment: 400, instalments: 50, resaleValue: 12000 });
    const f = inflationFactor(3);
    // Same 20 000 € invested in nominal euros…
    expect(simulate(credit).lines.depreciation).toBeCloseTo(simulate(cash).lines.depreciation, 6);
    // …but the instalments are paid with devalued euros.
    expect(simulate(credit, f).lines.depreciation).toBeLessThan(simulate(cash, f).lines.depreciation - 1000);
  });
});

describe('defaultSimulation', () => {
  test('is blank: no amount is made up, menus take their first choice', () => {
    const sim = defaultSimulation('X', 'a');
    for (const key of ['initialAmount', 'durationMonths', 'resaleValue', 'kmPerYear', 'insurancePerYear', 'consumption', 'energyPrice'] as const) {
      expect(sim[key]).toBe(0);
    }
    expect([sim.vehicleType, sim.energyType, sim.financing]).toEqual(['car', 'fuel', 'cash']);
  });
});

describe('hydrateSimulation', () => {
  test('fills the defaults of a partial record and drops unknown fields', () => {
    const sim = hydrateSimulation({ id: 'a', name: 'Clio', financing: 'lld', junk: 1 })!;
    expect(sim).toEqual({ ...defaultSimulation('Clio', 'a'), financing: 'lld' });
    expect('junk' in sim).toBe(false);
  });

  test('ignores invalid values', () => {
    const sim = hydrateSimulation({ id: 'a', initialAmount: -5, kmPerYear: 'x', financing: 'barter', vehicleType: 'boat' })!;
    expect(sim).toEqual(defaultSimulation('', 'a'));
  });

  test('needs an id', () => {
    expect(hydrateSimulation({ name: 'x' })).toBeUndefined();
    expect(hydrateSimulation(null)).toBeUndefined();
    expect(hydrateSimulation('x')).toBeUndefined();
  });

  test('lists every line once, depreciation first', () => {
    expect(new Set(SIM_LINES).size).toBe(SIM_LINES.length);
    expect(SIM_LINES[0]).toBe('depreciation');
  });
});
