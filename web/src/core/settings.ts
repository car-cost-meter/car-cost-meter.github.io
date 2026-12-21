/**
 * User settings, persisted in localStorage (they never enter the cloud
 * data file). A storage backend is injectable for tests and for
 * environments without localStorage (memory fallback).
 */

export type Theme = 'system' | 'light' | 'dark';
export type UnitSystem = 'metric' | 'imperial';
export type Language = 'fr' | 'en';

export interface AppSettings {
  /** undefined → detected from navigator.language. */
  language?: Language;
  /** Default 'system' — follows prefers-color-scheme. */
  theme: Theme;
  /** undefined → derived from the language (fr→metric, en→imperial). */
  units?: UnitSystem;
  /** ISO 4217 currency code used for display (no conversion). Default 'EUR'. */
  currency: string;
  /** INSEE CPI series idbank for constant-euros display (France only). */
  cpiSeries?: string;
  /** Last app path visited (/app/**) — /app redirects back to it. */
  lastRoute?: string;
  /** Search radius (km) on the fuel-stations screen. */
  fuelRadiusKm?: number;
  /** Selected fuel on the fuel-stations screen (e.g. 'Gazole'). */
  fuelKind?: string;
  /** Brand names hidden on the fuel-stations screen ([] = all shown). */
  fuelHiddenBrands?: string[];
  /** Whether unbranded stations are hidden on the fuel-stations screen. */
  fuelHideUnbranded?: boolean;
  /** Location-type filter on the fuel-stations screen. */
  fuelMotorway?: 'all' | 'motorway' | 'road';
  /** Restrict the fuel-stations screen to currently open stations. */
  fuelOpenOnly?: boolean;
  /** Whether the fuel-stations filter panel is collapsed. */
  fuelFiltersCollapsed?: boolean;
  /** Simulations: show amounts in constant euros (assumed inflation below). */
  simConstantEuros?: boolean;
  /** Simulations: assumed annual inflation, percent (default 2). */
  simInflationPct?: number;
  /** Simulation editor sections the user folded (section keys). */
  simClosedSections?: string[];
  /** Columns hidden in the vehicle summary table ([] = all shown). */
  analysisHiddenColumns?: string[];
}

const STORAGE_KEY = 'ccm.settings';

const DEFAULTS: AppSettings = {
  theme: 'system',
  currency: 'EUR'
};

/** Minimal key-value contract shared by localStorage and the test double. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

class MemoryStore implements KeyValueStore {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}

function defaultStore(): KeyValueStore {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch { /* access can throw in sandboxed frames */ }
  return new MemoryStore();
}

export class Settings {
  private constructor(
    private readonly store: KeyValueStore,
    private readonly values: AppSettings
  ) {}

  static load(store: KeyValueStore = defaultStore()): Settings {
    let values = { ...DEFAULTS };
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (raw) values = { ...values, ...(JSON.parse(raw) as Partial<AppSettings>) };
    } catch { /* corrupted payload → defaults */ }
    return new Settings(store, values);
  }

  get<K extends keyof AppSettings>(key: K): AppSettings[K] {
    return this.values[key];
  }

  set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    this.values[key] = value;
    try {
      // Settings are loaded by many parts of the app (each `load()` is its own
      // copy): write the key onto what is stored now, not the whole possibly
      // outdated copy — or the last route saved on navigation would silently
      // undo every setting changed elsewhere since this copy was loaded.
      let stored: Partial<AppSettings> = {};
      try {
        const raw = this.store.getItem(STORAGE_KEY);
        if (raw) stored = JSON.parse(raw) as Partial<AppSettings>;
      } catch { /* corrupted payload — replaced below */ }
      this.store.setItem(STORAGE_KEY, JSON.stringify({ ...stored, [key]: value }));
    } catch { /* quota / privacy mode — keep the in-memory value */ }
  }
}
