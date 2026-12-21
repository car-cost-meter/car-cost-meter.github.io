import { describe, test, expect } from 'bun:test';
import { I18n } from './I18n.js';
import {
  defaultUnits, kmToDisplay, displayToKm, formatDistance,
  litresToDisplay, formatFuelConsumption, formatElecConsumption,
  consumptionToDisplay, displayToConsumption, energyPriceToDisplay, displayToEnergyPrice
} from './units.js';

describe('units', () => {
  test('default units follow the language', () => {
    expect(defaultUnits('fr')).toBe('metric');
    expect(defaultUnits('en')).toBe('imperial');
  });

  test('km/mi conversions are reciprocal', () => {
    expect(kmToDisplay(160.9344, 'imperial')).toBeCloseTo(100, 5);
    expect(displayToKm(100, 'imperial')).toBeCloseTo(160.9344, 5);
    expect(kmToDisplay(160.9344, 'metric')).toBe(160.9344);
  });

  test('formatDistance', () => {
    I18n.setLanguage('en');
    expect(formatDistance(160.9344, 'imperial')).toBe('100 mi');
    expect(formatDistance(100, 'metric')).toBe('100 km');
  });

  test('litres → US gallons', () => {
    expect(litresToDisplay(37.85411784, 'imperial')).toBeCloseTo(10, 5);
    expect(litresToDisplay(50, 'metric')).toBe(50);
  });

  test('fuel consumption: L/100km ↔ US mpg', () => {
    I18n.setLanguage('en');
    // 235.215 / mpg = L/100km → 10 L/100km ≈ 23.5 mpg
    expect(formatFuelConsumption(10, 'imperial')).toBe('23.5 mpg');
    expect(formatFuelConsumption(10, 'metric')).toBe('10 L/100km');
    expect(formatFuelConsumption(0, 'metric')).toBeUndefined();
  });

  test('electric consumption: kWh/100km ↔ kWh/mi', () => {
    I18n.setLanguage('en');
    expect(formatElecConsumption(16.09344, 'imperial')).toBe('0.1 kWh/mi');
    expect(formatElecConsumption(15, 'metric')).toBe('15 kWh/100km');
    expect(formatElecConsumption(-1, 'imperial')).toBeUndefined();
  });
});

describe('consumption and price inputs', () => {
  test('metric values are untouched', () => {
    expect(consumptionToDisplay(6.5, 'fuel', 'metric')).toBe(6.5);
    expect(energyPriceToDisplay(1.8, 'fuel', 'metric')).toBe(1.8);
  });

  test('imperial fuel is mpg and a price per gallon, both reversible', () => {
    expect(consumptionToDisplay(8.4, 'fuel', 'imperial')).toBeCloseTo(28, 0);
    expect(displayToConsumption(consumptionToDisplay(6.5, 'fuel', 'imperial'), 'fuel', 'imperial')).toBeCloseTo(6.5, 8);
    expect(energyPriceToDisplay(1, 'fuel', 'imperial')).toBeCloseTo(3.785, 3);
    expect(displayToEnergyPrice(energyPriceToDisplay(1.8, 'fuel', 'imperial'), 'fuel', 'imperial')).toBeCloseTo(1.8, 8);
  });

  test('imperial electricity is kWh per mile, the price stays per kWh', () => {
    expect(consumptionToDisplay(16.09344, 'electric', 'imperial')).toBeCloseTo(0.1, 6);
    expect(displayToConsumption(0.1, 'electric', 'imperial')).toBeCloseTo(16.09344, 6);
    expect(energyPriceToDisplay(0.25, 'electric', 'imperial')).toBe(0.25);
  });

  test('a null mileage does not divide by zero', () => {
    expect(consumptionToDisplay(0, 'fuel', 'imperial')).toBe(0);
    expect(displayToConsumption(0, 'fuel', 'imperial')).toBe(0);
  });
});
