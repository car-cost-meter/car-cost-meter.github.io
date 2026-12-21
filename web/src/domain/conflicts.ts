import type { ConflictInfo } from 'ts-cloud-storage-manager';
import type { VehicleData } from './Vehicle.js';
import type { SimulationData } from './simulation.js';
import { isSimulationGrainId } from './payload.js';

/** What a sync conflict is about: a vehicle or a simulation. */
export type ConflictGrain = VehicleData | SimulationData;

/** Whether a conflict concerns a simulation (rather than a vehicle). */
export function isSimulationConflict(conflict: ConflictInfo): boolean {
  return isSimulationGrainId(conflict.id);
}

/** The item a sync conflict is about — read from whichever side still has it. */
export function conflictGrain(conflict: ConflictInfo): ConflictGrain | null {
  return (conflict.local ?? conflict.remote) as ConflictGrain | null;
}

/** Name to show for a conflicting item (its id when the data carries none). */
export function conflictName(conflict: ConflictInfo): string {
  return conflictGrain(conflict)?.name ?? conflict.id;
}

/** Number of recorded entries of a vehicle version — a hint to tell the two
 *  versions of a conflict apart. */
export function entryCount(vehicle: VehicleData): number {
  return vehicle.fuelUps.length + vehicle.charges.length + vehicle.costs.length
    + vehicle.loanPeriods.length + vehicle.resaleValues.length;
}
