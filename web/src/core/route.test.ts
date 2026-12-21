import { describe, test, expect } from 'bun:test';
import { parseRoute, listPath, simulatorPath, simulationPath, newSimulationPath, comparePath, stationsPath, vehiclePath, connectPath } from './route.js';

describe('parseRoute', () => {
  test('app root and /app/veh → list', () => {
    expect(parseRoute('/app/')).toEqual({ kind: 'list' });
    expect(parseRoute('/app')).toEqual({ kind: 'list' });
    expect(parseRoute('/app/veh')).toEqual({ kind: 'list' });
    expect(parseRoute('/app/veh/')).toEqual({ kind: 'list' });
  });

  test('vehicle detail', () => {
    expect(parseRoute('/app/veh/abc-123')).toEqual({ kind: 'vehicle', id: 'abc-123' });
    expect(parseRoute('/app/veh/abc-123/')).toEqual({ kind: 'vehicle', id: 'abc-123' });
  });

  test('simulator', () => {
    expect(parseRoute('/app/calc')).toEqual({ kind: 'simulator' });
  });

  test('simulation detail and comparison', () => {
    expect(parseRoute('/app/calc/new')).toEqual({ kind: 'newSimulation' });
    expect(parseRoute(newSimulationPath())).toEqual({ kind: 'newSimulation' });
    expect(parseRoute('/app/calc/abc')).toEqual({ kind: 'simulation', id: 'abc' });
    expect(parseRoute('/app/calc/abc/')).toEqual({ kind: 'simulation', id: 'abc' });
    expect(parseRoute('/app/calc/vs/a/b')).toEqual({ kind: 'compare', a: 'a', b: 'b' });
    expect(parseRoute('/app/calc/vs/a')).toEqual({ kind: 'compare', a: 'a' });
    expect(parseRoute('/app/calc/vs')).toEqual({ kind: 'compare' });
    expect(parseRoute('/app/calc/abc/def')).toEqual({ kind: 'list' });
  });

  test('stations', () => {
    expect(parseRoute('/app/fuel')).toEqual({ kind: 'stations' });
  });

  test('unknown paths → list', () => {
    expect(parseRoute('/app/foo')).toEqual({ kind: 'list' });
    expect(parseRoute('/')).toEqual({ kind: 'list' });
  });
});

describe('paths', () => {
  test('round-trip', () => {
    expect(parseRoute(listPath())).toEqual({ kind: 'list' });
    expect(parseRoute(simulatorPath())).toEqual({ kind: 'simulator' });
    expect(parseRoute(stationsPath())).toEqual({ kind: 'stations' });
    expect(parseRoute(connectPath())).toEqual({ kind: 'connect' });
    expect(parseRoute(vehiclePath('a b'))).toEqual({ kind: 'vehicle', id: 'a b' });
    expect(parseRoute(simulationPath('a b'))).toEqual({ kind: 'simulation', id: 'a b' });
    expect(parseRoute(comparePath('a', 'b c'))).toEqual({ kind: 'compare', a: 'a', b: 'b c' });
    expect(parseRoute(comparePath())).toEqual({ kind: 'compare' });
  });
});
