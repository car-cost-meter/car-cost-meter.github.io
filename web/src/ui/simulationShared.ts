import { I18n } from '../core/I18n.js';
import { Settings } from '../core/settings.js';
import { componentStyles } from './componentStyles.js';
import { formatAmount } from './format.js';
import { inflationFactor, NOMINAL, SIM_LINES } from '../domain/simulation.js';
import type { SimFactor, SimFinancing, SimLine, SimulationResult } from '../domain/simulation.js';

/** Pieces shared by the simulation screens (editor and comparison). */

const CSS = `
.sim-page { max-width: 64rem; margin: 0 auto; padding: var(--space-md); }
.sim-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
  margin-bottom: var(--space-md);
}
.sim-head h2 { margin: 0; font-size: var(--font-size-xl); }
.sim-head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm); }
.sim-back { color: var(--accent); text-decoration: none; cursor: pointer; font-size: var(--font-size-sm); }
.sim-back:hover { text-decoration: underline; }
.sim-muted { color: var(--text-muted); font-size: var(--font-size-sm); }
.sim-note {
  margin: 0 0 var(--space-md);
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  background: var(--hover-bg);
  font-size: var(--font-size-sm);
}
.sim-note a { color: var(--accent); cursor: pointer; }
.sim-constant {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm) var(--space-md);
  margin-bottom: var(--space-md);
  font-size: var(--font-size-sm);
}
.sim-constant label { display: inline-flex; align-items: center; gap: var(--space-xs); cursor: pointer; }
.sim-constant .sim-inflation { display: inline-flex; align-items: center; gap: var(--space-xs); }
.sim-constant .sim-inflation[hidden] { display: none; }
.sim-constant input[type="number"] { width: 4.5rem; padding: 0.3rem 0.4rem; }
.sim-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
  gap: var(--space-sm);
  margin-bottom: var(--space-md);
}
.sim-kpi {
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  padding: var(--space-sm) var(--space-md);
}
.sim-kpi small { display: block; color: var(--text-muted); font-size: var(--font-size-xs); }
.sim-kpi strong { font-size: var(--font-size-lg); font-variant-numeric: tabular-nums; }
.sim-kpi.main { border-color: var(--accent); }
.sim-kpi.main strong { color: var(--accent); font-size: var(--font-size-xl); }
.sim-bar {
  display: flex;
  height: 0.9rem;
  border-radius: var(--radius-pill);
  overflow: hidden;
  background: var(--hover-bg);
  margin: var(--space-xs) 0 var(--space-md);
}
.sim-bar i { display: block; height: 100%; }
.sim-lines .sim-line {
  display: flex;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-xs) 0;
  border-bottom: 1px dashed var(--card-border);
  font-size: var(--font-size-sm);
}
.sim-lines .sim-line strong { font-variant-numeric: tabular-nums; }
.sim-lines .sim-line.total { border-bottom: none; border-top: 1px solid var(--card-border); font-weight: var(--font-weight-semibold); }
.sim-swatch { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 2px; margin-right: var(--space-sm); }
.sim-table-wrap { overflow-x: auto; }
.sim-table { width: 100%; border-collapse: collapse; font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }
.sim-table th, .sim-table td { padding: var(--space-xs) var(--space-sm); text-align: right; border-bottom: 1px solid var(--card-border); }
.sim-table th:first-child, .sim-table td:first-child { text-align: left; }
.sim-table tfoot td { font-weight: var(--font-weight-semibold); border-bottom: none; }
.sim-table .better { color: var(--color-ok); }
.sim-table .worse { color: var(--danger); }
`;

export function ensureSimulationStyles(): void {
  componentStyles('sim-shared', CSS);
}

/** Display colour of each cost line (same palette as the vehicle breakdown). */
export const LINE_COLORS: Record<SimLine, string> = {
  depreciation: '#6c8ebf', rent: '#6c8ebf', registration: '#b08968', energy: '#e0a030',
  insurance: '#3fa7a7', maintenance: '#5aa469', other: '#8a8f98', restoration: '#d0605e'
};

export function lineLabel(line: SimLine): string {
  switch (line) {
    case 'depreciation': return I18n.t('analysis.depreciation');
    case 'rent': return I18n.t('analysis.rent');
    case 'registration': return I18n.t('detail.acqRegistrationFee');
    case 'energy': return I18n.t('sim.energy');
    case 'restoration': return I18n.t('sim.restoration');
    default: return I18n.t(`categories.${line}`);
  }
}

const FINANCING_KEYS: Record<SimFinancing, string> = {
  cash: 'detail.acqFinCash', credit: 'detail.acqFinCredit', lld: 'detail.acqFinLld', loa: 'detail.acqFinLoa'
};

export function financingLabel(financing: SimFinancing): string {
  return I18n.t(FINANCING_KEYS[financing]);
}

/** Shows a month count as "36 mois". */
export function formatMonths(months: number): string {
  return I18n.t(months === 1 ? 'sim.month' : 'sim.months', { count: months });
}

// ---------------------------------------------------------------- constant euros

const DEFAULT_INFLATION_PCT = 2;

/** The user's constant-euros choice for simulations — kept on the device,
 *  shared by every simulation screen. */
export function constantEurosSettings(): { constant: boolean; pct: number } {
  const settings = Settings.load();
  return {
    constant: settings.get('simConstantEuros') === true,
    pct: settings.get('simInflationPct') ?? DEFAULT_INFLATION_PCT
  };
}

/** Price-level factor of the current choice: nominal, or deflated by the
 *  assumed inflation. */
export function currentFactor(): SimFactor {
  const { constant, pct } = constantEurosSettings();
  return constant ? inflationFactor(pct) : NOMINAL;
}

/** The "constant euros" toggle with the assumed inflation rate. */
export function constantEurosHtml(): string {
  const { constant, pct } = constantEurosSettings();
  return `
    <div class="sim-constant">
      <label title="${I18n.t('sim.constantEurosHint')}">
        <input type="checkbox" id="sim-constant" ${constant ? 'checked' : ''} />
        ${I18n.t('analysis.constantEuros')}
      </label>
      <span class="sim-inflation" ${constant ? '' : 'hidden'}>
        <label for="sim-inflation">${I18n.t('sim.inflation')}</label>
        <input id="sim-inflation" class="form-control" type="number" min="-10" max="50" step="0.1" value="${pct}" />
        <span>${I18n.t('sim.inflationUnit')}</span>
      </span>
    </div>`;
}

/** Wires {@link constantEurosHtml}: persists the choice, then calls `onChange`. */
export function bindConstantEuros(root: ParentNode, onChange: () => void): void {
  const box = root.querySelector<HTMLInputElement>('#sim-constant');
  const rate = root.querySelector<HTMLInputElement>('#sim-inflation');
  const rateWrap = root.querySelector<HTMLElement>('.sim-inflation');
  box?.addEventListener('change', () => {
    Settings.load().set('simConstantEuros', box.checked);
    if (rateWrap) rateWrap.hidden = !box.checked;
    onChange();
  });
  rate?.addEventListener('input', () => {
    const value = Number.parseFloat(rate.value);
    if (!Number.isFinite(value)) return;
    Settings.load().set('simInflationPct', value);
    onChange();
  });
}

/** One-line reminder of what the amounts mean when constant euros are on. */
export function constantEurosNote(): string {
  const { constant, pct } = constantEurosSettings();
  return constant
    ? `<p class="sim-note">${I18n.t('sim.constantEurosNote', { rate: I18n.formatNumber(pct, { maximumFractionDigits: 2 }) })}</p>`
    : '';
}

// ---------------------------------------------------------------- results

/** Stacked bar of the cost lines; segment widths are relative to `scale`
 *  (the amount that fills the whole bar). */
export function stackedBarHtml(lines: Record<SimLine, number>, scale: number): string {
  if (!(scale > 0)) return '<div class="sim-bar"></div>';
  const segments = SIM_LINES
    .filter(l => lines[l] > 0)
    .map(l => `<i style="width:${(lines[l] / scale * 100).toFixed(2)}%;background:${LINE_COLORS[l]}" title="${lineLabel(l)} — ${formatAmount(lines[l])}"></i>`);
  return `<div class="sim-bar">${segments.join('')}</div>`;
}

/** The labelled lines of a result, then its total. */
export function linesHtml(result: SimulationResult): string {
  const rows = SIM_LINES
    .filter(l => result.lines[l] !== 0)
    .map(l => `<div class="sim-line"><span><i class="sim-swatch" style="background:${LINE_COLORS[l]}"></i>${lineLabel(l)}</span><strong>${formatAmount(result.lines[l])}</strong></div>`);
  return `<div class="sim-lines">${rows.join('')}
    <div class="sim-line total"><span>${I18n.t('analysis.total')}</span><strong>${formatAmount(result.total)}</strong></div></div>`;
}

export function kpiHtml(label: string, value: string, main = false): string {
  return `<div class="sim-kpi${main ? ' main' : ''}"><small>${label}</small><strong>${value}</strong></div>`;
}

/** Cost per distance unit: the per-km amount scaled to the user's unit. */
export function formatPerDistance(perKm: number | undefined, perUnit: number): string {
  return perKm === undefined ? '—' : formatAmount(perKm / perUnit);
}

/** Placeholder shown when a simulation no longer exists (deleted on another device). */
export function renderSimulationNotFound(host: HTMLElement, back: () => void): void {
  ensureSimulationStyles();
  host.innerHTML = `
    <div class="sim-page" data-tool="simulator">
      <p class="empty-state">${I18n.t('sim.notFound')}</p>
      <p style="text-align:center"><a class="sim-back" id="sim-back">← ${I18n.t('sim.title')}</a></p>
    </div>`;
  host.querySelector('#sim-back')?.addEventListener('click', back);
}
