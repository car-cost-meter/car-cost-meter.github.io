import { describe, test, expect } from 'bun:test';
import { hydrateVehicles, syncGrains, PAYLOAD_VERSION } from './payload.js';
import type { ExportPayload } from './payload.js';
import { conflictName, entryCount, isSimulationConflict } from './conflicts.js';
import { defaultSimulation } from './simulation.js';

const vehicle = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `V-${id}`, energyType: 'fuel', vehicleType: 'car',
  acquisitionDate: '2024-01-01', initialOdometerKm: 0, inspectionPeriodMonths: 24,
  resaleValues: [], fuelUps: [], charges: [], loanPeriods: [], costs: [],
  ...over
});

const payload = (...vehicles: unknown[]) => ({ version: PAYLOAD_VERSION, vehicles }) as ExportPayload;

describe('syncGrains', () => {
  test('splits a payload into one grain per vehicle, in file order', () => {
    const grains = syncGrains.split(payload(vehicle('b'), vehicle('a')));
    expect([...grains.keys()]).toEqual(['b', 'a']);
  });

  test('knows no grain for missing or malformed data', () => {
    expect(syncGrains.split(null).size).toBe(0);
    expect(syncGrains.split({}).size).toBe(0);
    expect(syncGrains.split('junk').size).toBe(0);
  });

  test('join rebuilds the payload from the grains', () => {
    const grains = syncGrains.split(payload(vehicle('a'), vehicle('b')));
    expect(syncGrains.join(grains)).toEqual(payload(vehicle('a'), vehicle('b')));
  });

  test('a 1.0 file loses its updatedAt stamp and event ids before reaching a grain', () => {
    const legacy = vehicle('a', {
      updatedAt: '2024-01-01T00:00:00Z',
      costs: [{ id: 'e1', date: '2024-02-01', category: 'insurance', amount: 1 }]
    });
    const grain = syncGrains.split({ version: '1.0', vehicles: [legacy] }).get('a')!;
    expect(grain).toEqual(vehicle('a', { costs: [{ date: '2024-02-01', category: 'insurance', amount: 1 }] }));
  });

  test('defaults and sorting do not make a stored vehicle look edited', () => {
    const stored = vehicle('a', { resaleValues: undefined, costs: [
      { date: '2024-03-01', category: 'insurance', amount: 1 },
      { date: '2024-02-01', category: 'insurance', amount: 2 }
    ] });
    const hydrated = hydrateVehicles({ vehicles: [stored as never] })[0].data;
    const grain = syncGrains.split(payload(stored)).get('a');
    expect(grain).toEqual(hydrated);
    expect(hydrated.costs.map(c => c.date)).toEqual(['2024-02-01', '2024-03-01']);
  });
});

describe('syncGrains — simulations', () => {
  const sim = (id: string) => ({ ...defaultSimulation(`S-${id}`, id) });
  const withSims = (...simulations: unknown[]) =>
    ({ version: PAYLOAD_VERSION, vehicles: [vehicle('a')], simulations }) as unknown as ExportPayload;

  test('a simulation is a grain of its own, after the vehicles', () => {
    const grains = syncGrains.split(withSims(sim('x'), sim('y')));
    expect([...grains.keys()]).toEqual(['a', 'sim:x', 'sim:y']);
  });

  test('join puts every grain back where it belongs', () => {
    const data = withSims(sim('x'));
    expect(syncGrains.join(syncGrains.split(data))).toEqual(data);
  });

  test('a file without simulations stays without a simulations key', () => {
    const data = payload(vehicle('a'));
    expect('simulations' in (syncGrains.join(syncGrains.split(data)) as object)).toBe(false);
  });

  test('a partial simulation is normalized before it reaches a grain', () => {
    const grain = syncGrains.split(withSims({ id: 'x', name: 'Old', financing: 'credit' })).get('sim:x');
    expect(grain).toEqual({ ...defaultSimulation('Old', 'x'), financing: 'credit' });
  });

  test('conflicts on a simulation are recognized and named', () => {
    const local = sim('x');
    expect(isSimulationConflict({ id: 'sim:x', local, remote: null })).toBe(true);
    expect(isSimulationConflict({ id: 'a', local: null, remote: null })).toBe(false);
    expect(conflictName({ id: 'sim:x', local: null, remote: local })).toBe('S-x');
  });
});

describe('conflict helpers', () => {
  test('name the vehicle from whichever side still has it', () => {
    const v = hydrateVehicles({ vehicles: [vehicle('a', { name: 'Golf' }) as never] })[0].data;
    expect(conflictName({ id: 'a', local: v, remote: null })).toBe('Golf');
    expect(conflictName({ id: 'a', local: null, remote: v })).toBe('Golf');
  });

  test('count the recorded entries of a version', () => {
    const v = hydrateVehicles({ vehicles: [vehicle('a', {
      fuelUps: [{ date: '2024-01-02', volumeLitres: 40, full: true }],
      costs: [{ date: '2024-01-03', category: 'other', amount: 5 }]
    }) as never] })[0].data;
    expect(entryCount(v)).toBe(2);
  });
});
