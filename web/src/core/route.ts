/**
 * Tiny router: the SPA lives under /app/ and maps paths to screens —
 * `/app/veh` the vehicle list, `/app/veh/<id>` a vehicle detail,
 * `/app/calc` the simulations, `/app/calc/<id>` one simulation, `/app/calc/new` a simulation to create,
 * `/app/calc/vs/<a>/<b>` the comparison of two, `/app/fuel` nearby fuel stations and
 * `/app/connect` the sign-in screen. The bare `/app/` root resumes the
 * last visited screen (persisted in settings) — it is also the OAuth
 * endpoint (?connect/?code queries are handled there). Deep links are
 * served app/index.html by the host (404.html on GitHub Pages, fallback
 * in the dev server); the app is always deployed at the domain root, so
 * app paths are absolute.
 */
export type Route =
  | { kind: 'list' }
  | { kind: 'vehicle'; id: string }
  | { kind: 'simulator' }
  | { kind: 'simulation'; id: string }
  /** The form of a simulation not created yet. */
  | { kind: 'newSimulation' }
  /** Two simulations side by side — either may still be unchosen. */
  | { kind: 'compare'; a?: string; b?: string }
  | { kind: 'stations' }
  | { kind: 'connect' };

export const APP_ROOT = '/app/';

/** Parses a URL path into an app route — unknown paths fall back to the list. */
export function parseRoute(pathname: string): Route {
  const rel = pathname.replace(/^\/app\/?/, '');
  if (rel === 'calc') return { kind: 'simulator' };
  const calc = /^calc\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/.exec(rel);
  if (calc !== null) {
    const [, first, a, b] = calc.map(part => part === undefined ? undefined : decodeURIComponent(part));
    if (first === 'vs') return { kind: 'compare', ...(a === undefined ? {} : { a }), ...(b === undefined ? {} : { b }) };
    if (first === 'new' && a === undefined) return { kind: 'newSimulation' };
    if (a === undefined) return { kind: 'simulation', id: first! };
  }
  if (rel === 'fuel') return { kind: 'stations' };
  if (rel === 'connect') return { kind: 'connect' };
  const veh = /^veh(?:\/([^/]+))?\/?$/.exec(rel)?.[1];
  if (veh !== undefined) return { kind: 'vehicle', id: decodeURIComponent(veh) };
  return { kind: 'list' };
}

/** The bare app root — it redirects to the last visited screen instead. */
export const isAppRoot = (pathname: string): boolean => pathname === '/app' || pathname === '/app/';

export const listPath = (): string => `${APP_ROOT}veh`;
export const simulatorPath = (): string => `${APP_ROOT}calc`;
export const simulationPath = (id: string): string => `${APP_ROOT}calc/${encodeURIComponent(id)}`;
export const newSimulationPath = (): string => `${APP_ROOT}calc/new`;
export const comparePath = (a?: string, b?: string): string => {
  const parts = [a, b].filter((id): id is string => id !== undefined && id !== '');
  return [`${APP_ROOT}calc/vs`, ...parts.map(encodeURIComponent)].join('/');
};
export const stationsPath = (): string => `${APP_ROOT}fuel`;
export const connectPath = (): string => `${APP_ROOT}connect`;
export const vehiclePath = (id: string): string => `${APP_ROOT}veh/${encodeURIComponent(id)}`;
