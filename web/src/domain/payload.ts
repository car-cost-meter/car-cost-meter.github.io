import { Vehicle, DEFAULT_INSPECTION_PERIOD_MONTHS, type VehicleData } from './Vehicle.js';
import { newId } from './events.js';
import type { AcquisitionData } from './events.js';
import { todayString } from '../core/dates.js';
import { hydrateSimulation } from './simulation.js';
import type { SimulationData } from './simulation.js';
import type { GrainCodec } from 'ts-cloud-storage-manager';

export const PAYLOAD_VERSION = '1.2';

/** The whole car-cost-meter.json file. */
export interface ExportPayload {
  version: string;
  vehicles: VehicleData[];
  /** Pre-purchase simulations (format 1.2) — absent while there is none. */
  simulations?: SimulationData[];
}

export function defaultData(): ExportPayload {
  return { version: PAYLOAD_VERSION, vehicles: [] };
}

/** Builds a new vehicle with sane defaults. */
export function createVehicle(input: {
  name: string;
  energyType: VehicleData['energyType'];
  vehicleType?: VehicleData['vehicleType'];
  acquisitionDate?: string;
  initialOdometerKm?: number;
  acquisition?: AcquisitionData;
  inspectionPeriodMonths?: number;
  firstInspectionDate?: string;
  inspectionExempt?: boolean;
}): Vehicle {
  const data: VehicleData = {
    id: newId(),
    name: input.name,
    vehicleType: input.vehicleType ?? 'car',
    energyType: input.energyType,
    acquisitionDate: input.acquisitionDate ?? todayString(),
    initialOdometerKm: input.initialOdometerKm ?? 0,
    inspectionPeriodMonths: input.inspectionPeriodMonths ?? DEFAULT_INSPECTION_PERIOD_MONTHS,
    resaleValues: [],
    fuelUps: [],
    charges: [],
    loanPeriods: [],
    costs: []
  };
  if (input.acquisition) data.acquisition = input.acquisition;
  if (input.firstInspectionDate) data.firstInspectionDate = input.firstInspectionDate;
  if (input.inspectionExempt) data.inspectionExempt = true;
  return new Vehicle(data);
}

/** Legacy migration aid (format 1.0 → 1.1): events carried a per-entry
 *  `id` used by the former merge policy — silently dropped on load so the
 *  file is rewritten id-less on the next save. Throwaway code: remove once
 *  no 1.0 file remains. */
function stripEventIds<T>(entries: T[] | undefined): T[] {
  return (entries ?? []).map(e => {
    if (e !== null && typeof e === 'object' && 'id' in e) {
      const { id: _dropped, ...rest } = e as { id: unknown } & Record<string, unknown>;
      return rest as T;
    }
    return e;
  });
}

/** Legacy migration aid (format 1.0 → 1.1): vehicles carried an `updatedAt`
 *  stamp that the hash-based sync does not need — dropped on load so the
 *  file is rewritten without it. Throwaway code: remove once no 1.0 file
 *  remains. */
function withoutUpdatedAt(v: VehicleData): VehicleData {
  const { updatedAt: _updatedAt, ...rest } = v as VehicleData & { updatedAt?: unknown };
  return rest as VehicleData;
}

/**
 * Hydrates vehicles from a raw payload — tolerates missing collections and
 * fills defaults so older/partial files load cleanly.
 */
export function hydrateVehicles(raw: Partial<ExportPayload> | null | undefined): Vehicle[] {
  const list = raw?.vehicles;
  if (!Array.isArray(list)) return [];
  return list
    .filter(v => v && typeof v === 'object' && typeof v.id === 'string')
    .map(v => new Vehicle({
      ...withoutUpdatedAt(v),
      resaleValues: [...(v.resaleValues ?? [])],
      fuelUps: stripEventIds(v.fuelUps),
      charges: stripEventIds(v.charges),
      loanPeriods: stripEventIds(v.loanPeriods),
      costs: stripEventIds(v.costs),
      inspectionPeriodMonths: v.inspectionPeriodMonths ?? DEFAULT_INSPECTION_PERIOD_MONTHS
    }));
}

/** Hydrates the simulations of a raw payload (invalid entries are dropped). */
export function hydrateSimulations(raw: Partial<ExportPayload> | null | undefined): SimulationData[] {
  const list = raw?.simulations;
  if (!Array.isArray(list)) return [];
  return list.flatMap(s => hydrateSimulation(s) ?? []);
}

/** The payload for a set of vehicles and simulations — the `simulations`
 *  key only exists once there is one, so a file never gains an empty list. */
export function exportPayload(vehicles: Vehicle[], simulations: SimulationData[] = []): ExportPayload {
  const payload: ExportPayload = { version: PAYLOAD_VERSION, vehicles: vehicles.map(v => v.data) };
  if (simulations.length > 0) payload.simulations = simulations;
  return payload;
}

/** Sync grain id of a simulation. Vehicles keep their bare id (their grains
 *  predate simulations); the prefix tells the two kinds apart. */
export const SIMULATION_GRAIN_PREFIX = 'sim:';

export const simulationGrainId = (id: string): string => `${SIMULATION_GRAIN_PREFIX}${id}`;

export const isSimulationGrainId = (grainId: string): boolean => grainId.startsWith(SIMULATION_GRAIN_PREFIX);

/**
 * Sync grains: one per vehicle (keyed by id) then one per simulation (keyed
 * by `sim:<id>`), each kind in display order. Grains go through
 * `hydrateVehicles` / `hydrateSimulations`, so what the sync engine hashes
 * is the normalized item on both sides — files written by an older format
 * (sync metadata, missing defaults, unsorted events) never look edited on
 * this device just because of how they were stored.
 */
export const syncGrains: GrainCodec = {
  split: data => {
    const raw = data as Partial<ExportPayload> | null;
    const grains = new Map<string, unknown>(hydrateVehicles(raw).map(v => [v.id, v.data]));
    for (const s of hydrateSimulations(raw)) grains.set(simulationGrainId(s.id), s);
    return grains;
  },
  join: grains => {
    const vehicles: VehicleData[] = [];
    const simulations: SimulationData[] = [];
    for (const [id, grain] of grains) {
      if (isSimulationGrainId(id)) simulations.push(grain as SimulationData);
      else vehicles.push(grain as VehicleData);
    }
    const payload: ExportPayload = { version: PAYLOAD_VERSION, vehicles };
    if (simulations.length > 0) payload.simulations = simulations;
    return payload;
  }
};
