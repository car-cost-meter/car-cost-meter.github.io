import { I18n } from './I18n.js';
import { Settings } from './settings.js';
import type { Language, UnitSystem } from './settings.js';

/**
 * Unit conversions and localized formatting. All stored values are metric
 * (km, litres, kWh); imperial figures only ever appear at format time.
 */

const KM_PER_MILE = 1.609344;
const LITRES_PER_US_GAL = 3.785411784;
/** L/100km × mpg(US) constant: mpg = K / (L/100km). */
const L100_TO_MPG = 100 * LITRES_PER_US_GAL / KM_PER_MILE; // ≈ 235.215

/** Unit system derived from the language when the user did not pick one. */
export function defaultUnits(language: Language): UnitSystem {
  return language === 'en' ? 'imperial' : 'metric';
}

/** The units in effect: the user's explicit choice, else the language default. */
export function activeUnits(): UnitSystem {
  return Settings.load().get('units') ?? defaultUnits(I18n.language);
}

export function kmToDisplay(km: number, units: UnitSystem): number {
  return units === 'imperial' ? km / KM_PER_MILE : km;
}

export function displayToKm(value: number, units: UnitSystem): number {
  return units === 'imperial' ? value * KM_PER_MILE : value;
}

export function distanceUnit(units: UnitSystem): string {
  return units === 'imperial' ? 'mi' : 'km';
}

export function formatDistance(km: number, units: UnitSystem): string {
  return `${I18n.formatNumber(kmToDisplay(km, units), { maximumFractionDigits: 0 })} ${distanceUnit(units)}`;
}

export function litresToDisplay(litres: number, units: UnitSystem): number {
  return units === 'imperial' ? litres / LITRES_PER_US_GAL : litres;
}

export function volumeUnit(units: UnitSystem): string {
  return units === 'imperial' ? 'gal' : 'L';
}

/** Price per volume unit: official prices are per litre — imperial
 *  displays them per US gallon (×3.785). Includes the unit label. */
export function formatFuelPrice(eurosPerLitre: number, units: UnitSystem): string {
  return `${formatFuelPriceValue(eurosPerLitre, units)}&nbsp;€/${volumeUnit(units)}`;
}

/** Same conversion as {@link formatFuelPrice} but the bare number, for
 *  compact displays (map pins) where the unit is implied. */
export function formatFuelPriceValue(eurosPerLitre: number, units: UnitSystem): string {
  const per = units === 'imperial' ? eurosPerLitre * LITRES_PER_US_GAL : eurosPerLitre;
  return I18n.formatNumber(per, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

/**
 * Fuel consumption for display. `lPer100km` is the canonical metric value;
 * imperial renders US mpg (K / l100). Returns undefined when l100 is not
 * strictly positive (no meaningful conversion).
 */
export function formatFuelConsumption(lPer100km: number, units: UnitSystem): string | undefined {
  if (lPer100km <= 0) return undefined;
  if (units === 'imperial') {
    const mpg = L100_TO_MPG / lPer100km;
    return `${I18n.formatNumber(mpg, { maximumFractionDigits: 1 })} mpg`;
  }
  return `${I18n.formatNumber(lPer100km, { maximumFractionDigits: 2 })} L/100km`;
}

export function formatElecConsumption(kwhPer100km: number, units: UnitSystem): string | undefined {
  if (kwhPer100km <= 0) return undefined;
  if (units === 'imperial') {
    const perMile = kwhPer100km / 100 / KM_PER_MILE;
    return `${I18n.formatNumber(perMile, { maximumFractionDigits: 2 })} kWh/mi`;
  }
  return `${I18n.formatNumber(kwhPer100km, { maximumFractionDigits: 1 })} kWh/100km`;
}

/** Energy stream of a consumption or a price: litres of fuel or kWh. */
export type EnergyStream = 'fuel' | 'electric';

/**
 * Consumption per 100 km (litres or kWh) as shown in an input: imperial
 * fuel is US mpg (K / l100), imperial electricity kWh per mile — the same
 * figures `formatFuelConsumption` / `formatElecConsumption` print.
 */
export function consumptionToDisplay(per100km: number, energy: EnergyStream, units: UnitSystem): number {
  if (units !== 'imperial') return per100km;
  if (energy === 'electric') return per100km / 100 / KM_PER_MILE;
  return per100km > 0 ? L100_TO_MPG / per100km : 0;
}

/** Inverse of {@link consumptionToDisplay}. */
export function displayToConsumption(value: number, energy: EnergyStream, units: UnitSystem): number {
  if (units !== 'imperial') return value;
  if (energy === 'electric') return value * 100 * KM_PER_MILE;
  return value > 0 ? L100_TO_MPG / value : 0;
}

export function consumptionUnit(energy: EnergyStream, units: UnitSystem): string {
  if (energy === 'electric') return units === 'imperial' ? 'kWh/mi' : 'kWh/100km';
  return units === 'imperial' ? 'mpg' : 'L/100km';
}

/** Price of a litre or kWh as shown in an input — fuel is per US gallon
 *  when imperial (electricity is per kWh whatever the units). */
export function energyPriceToDisplay(perUnit: number, energy: EnergyStream, units: UnitSystem): number {
  return energy === 'fuel' && units === 'imperial' ? perUnit * LITRES_PER_US_GAL : perUnit;
}

/** Inverse of {@link energyPriceToDisplay}. */
export function displayToEnergyPrice(value: number, energy: EnergyStream, units: UnitSystem): number {
  return energy === 'fuel' && units === 'imperial' ? value / LITRES_PER_US_GAL : value;
}

/** Volume unit the price is quoted per: L, gal or kWh. */
export function energyPriceUnit(energy: EnergyStream, units: UnitSystem): string {
  return energy === 'electric' ? 'kWh' : volumeUnit(units);
}
