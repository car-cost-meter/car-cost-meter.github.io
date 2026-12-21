import { I18n } from '../core/I18n.js';
import { activeUnits, distanceUnit, kmToDisplay } from '../core/units.js';
import { comparePath, simulatorPath } from '../core/route.js';
import type { AppStore } from '../core/AppStore.js';
import { SIM_LINES, simulate } from '../domain/simulation.js';
import type { SimulationData, SimulationResult } from '../domain/simulation.js';
import { componentStyles } from './componentStyles.js';
import { escapeHtml, formatAmount } from './format.js';
import {
  bindConstantEuros, constantEurosHtml, constantEurosNote, currentFactor, ensureSimulationStyles,
  financingLabel, formatMonths, LINE_COLORS, lineLabel, stackedBarHtml
} from './simulationShared.js';
import type { Navigate } from './SimulatorView.js';

const CSS = `
.sim-pickers { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-md); margin-bottom: var(--space-md); }
@media (max-width: 599px) { .sim-pickers { grid-template-columns: 1fr; } }
.sim-pickers .form-group { margin-bottom: 0; }
.sim-verdict { font-size: var(--font-size-md); margin: 0 0 var(--space-md); }
.sim-verdict strong { color: var(--accent); }
.sim-basis { display: flex; flex-wrap: wrap; gap: var(--space-xs); margin: var(--space-md) 0 var(--space-sm); }
.sim-basis button { padding: var(--space-xs) var(--space-md); }
.sim-basis button.active { border-color: var(--accent); color: var(--accent); }
.sim-bars-row { display: grid; grid-template-columns: minmax(6rem, 12rem) 1fr; align-items: center; gap: var(--space-sm); font-size: var(--font-size-sm); }
.sim-bars-row .sim-bar { margin: 0; }
.sim-bars-legend { display: flex; flex-wrap: wrap; gap: var(--space-xs) var(--space-md); margin-top: var(--space-sm); font-size: var(--font-size-xs); color: var(--text-muted); }
.sim-cmp-name { max-width: 11rem; overflow-wrap: anywhere; }
.sim-table .section-row td { color: var(--text-muted); font-size: var(--font-size-xs); text-transform: uppercase; letter-spacing: 0.04em; border-bottom: none; padding-top: var(--space-md); }
.sim-table .strong td { font-weight: var(--font-weight-semibold); }
.sim-delta small { display: block; font-weight: normal; }
.sim-table .sim-cmp-name { white-space: normal; }
.cmp-short { display: none; }
/* Narrow screens: the columns are headed A / B (the names are right above)
   and the table gets tighter. */
@media (max-width: 599px) {
  .cmp-full { display: none; }
  .cmp-short { display: inline; }
  .sim-table { font-size: var(--font-size-xs); }
  .sim-table th, .sim-table td { padding: var(--space-xs); }
}
`;

type Basis = 'month' | 'total' | 'distance';

/** Deltas below this (in the compared unit) are shown as no difference. */
const EQUAL = 0.005;

interface Scenario { sim: SimulationData; result: SimulationResult }

/**
 * Two simulations side by side: the same lines, their difference, and a
 * verdict on what each costs per month. The figures can be read per month
 * (the fair comparison when durations differ), over the whole scenario, or
 * per distance unit.
 */
export class SimulationCompare {
  private basis: Basis = 'month';

  constructor(
    private readonly host: HTMLElement,
    private readonly store: AppStore,
    private readonly a: string | undefined,
    private readonly b: string | undefined,
    private readonly navigate: Navigate
  ) {
    ensureSimulationStyles();
    componentStyles('sim-compare', CSS);
  }

  render(): void {
    const sims = this.store.state.simulations;
    const first = sims.find(s => s.id === this.a);
    const second = sims.find(s => s.id === this.b);
    const options = (current: SimulationData | undefined, other: SimulationData | undefined): string =>
      `<option value="">${I18n.t('sim.choose')}</option>${sims.map(s =>
        `<option value="${s.id}" ${s.id === current?.id ? 'selected' : ''} ${s.id === other?.id ? 'disabled' : ''}>${escapeHtml(s.name)}</option>`).join('')}`;

    this.host.innerHTML = `
      <div class="sim-page" data-tool="simulator">
        <div class="sim-head">
          <a class="sim-back" id="sim-back">← ${I18n.t('sim.title')}</a>
          <h2>${I18n.t('sim.compareTitle')}</h2>
        </div>
        <div class="sim-pickers">
          <div class="form-group"><label for="sim-a">${I18n.t('sim.scenarioA')}</label>
            <select id="sim-a" class="form-control">${options(first, second)}</select></div>
          <div class="form-group"><label for="sim-b">${I18n.t('sim.scenarioB')}</label>
            <select id="sim-b" class="form-control">${options(second, first)}</select></div>
        </div>
        ${constantEurosHtml()}
        <div id="sim-compare-body"></div>
      </div>`;

    this.host.querySelector('#sim-back')!.addEventListener('click', () => this.navigate(simulatorPath()));
    for (const id of ['sim-a', 'sim-b']) {
      this.host.querySelector<HTMLSelectElement>(`#${id}`)!.addEventListener('change', () => {
        const a = this.host.querySelector<HTMLSelectElement>('#sim-a')!.value || undefined;
        const b = this.host.querySelector<HTMLSelectElement>('#sim-b')!.value || undefined;
        this.navigate(comparePath(a, b));
      });
    }
    bindConstantEuros(this.host, () => this.renderBody());
    this.renderBody();
  }

  refresh(): void {
    this.render();
  }

  private scenarios(): [Scenario, Scenario] | undefined {
    const sims = this.store.state.simulations;
    const a = sims.find(s => s.id === this.a);
    const b = sims.find(s => s.id === this.b);
    if (a === undefined || b === undefined) return undefined;
    const factor = currentFactor();
    return [{ sim: a, result: simulate(a, factor) }, { sim: b, result: simulate(b, factor) }];
  }

  private renderBody(): void {
    const body = this.host.querySelector('#sim-compare-body')!;
    const pair = this.scenarios();
    if (pair === undefined) {
      body.innerHTML = `<p class="empty-state">${I18n.t('sim.compareEmpty')}</p>`;
      return;
    }
    const [A, B] = pair;
    body.innerHTML = `
      ${constantEurosNote()}
      <p class="sim-verdict">${this.verdict(A, B)}</p>
      ${this.barsHtml(A, B)}
      <div class="sim-basis" role="group" aria-label="${I18n.t('sim.basis')}">
        ${(['month', 'total', 'distance'] as Basis[]).map(b =>
          `<button type="button" class="btn-secondary ${b === this.basis ? 'active' : ''}" data-basis="${b}" aria-pressed="${b === this.basis}">${this.basisLabel(b)}</button>`).join('')}
      </div>
      ${this.basis === 'total' && A.result.months !== B.result.months
        ? `<p class="sim-note">${I18n.t('sim.durationsDiffer', { a: formatMonths(A.result.months), b: formatMonths(B.result.months) })}</p>` : ''}
      ${this.tableHtml(A, B)}`;
    body.querySelectorAll<HTMLElement>('[data-basis]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.basis = btn.dataset.basis as Basis;
        this.renderBody();
      });
    });
  }

  private basisLabel(basis: Basis): string {
    if (basis === 'month') return I18n.t('sim.basisMonth');
    if (basis === 'total') return I18n.t('sim.basisTotal');
    return I18n.t('sim.perDistance', { unit: distanceUnit(activeUnits()) });
  }

  /** An amount of a result expressed on the chosen basis; undefined when
   *  the basis does not exist (no distance). */
  private scaled(result: SimulationResult, amount: number): number | undefined {
    if (this.basis === 'total') return amount;
    if (this.basis === 'month') return amount / result.months;
    return result.km > 0 ? amount / (result.km * kmToDisplay(1, activeUnits())) : undefined;
  }

  /** Which scenario is cheaper per month, and by how much. */
  private verdict(A: Scenario, B: Scenario): string {
    const diff = B.result.perMonth - A.result.perMonth;
    if (Math.abs(diff) < EQUAL) return I18n.t('sim.verdictEqual');
    const [cheap, dear] = diff < 0 ? [B, A] : [A, B];
    const pct = Math.abs(diff) / dear.result.perMonth * 100;
    return I18n.t('sim.verdict', {
      cheap: `<strong>${escapeHtml(cheap.sim.name)}</strong>`,
      dear: `<strong>${escapeHtml(dear.sim.name)}</strong>`,
      amount: `<strong>${formatAmount(Math.abs(diff))}</strong>`,
      pct: I18n.formatNumber(pct, { maximumFractionDigits: 0 })
    });
  }

  /** Monthly cost of each scenario as a stacked bar, on one common scale. */
  private barsHtml(A: Scenario, B: Scenario): string {
    const perMonth = (r: SimulationResult): SimulationResult['lines'] =>
      Object.fromEntries(SIM_LINES.map(l => [l, r.lines[l] / r.months])) as SimulationResult['lines'];
    const scale = Math.max(A.result.perMonth, B.result.perMonth);
    const row = (s: Scenario): string => `
      <div class="sim-bars-row">
        <span class="sim-cmp-name">${escapeHtml(s.sim.name)}<br><strong>${I18n.t('sim.perMonthValue', { amount: formatAmount(s.result.perMonth) })}</strong></span>
        ${stackedBarHtml(perMonth(s.result), scale)}
      </div>`;
    const used = SIM_LINES.filter(l => A.result.lines[l] > 0 || B.result.lines[l] > 0);
    return `
      ${row(A)}${row(B)}
      <div class="sim-bars-legend">${used.map(l =>
        `<span><i class="sim-swatch" style="background:${LINE_COLORS[l]}"></i>${lineLabel(l)}</span>`).join('')}</div>`;
  }

  private tableHtml(A: Scenario, B: Scenario): string {
    const money = (v: number | undefined): string => v === undefined ? '—' : formatAmount(v);
    // Cost rows: the amounts on the chosen basis, and B − A (negative = B is cheaper).
    const costRow = (label: string, a: number, b: number, strong = false, higherIsBetter = false): string => {
      const va = this.scaled(A.result, a);
      const vb = this.scaled(B.result, b);
      const delta = va === undefined || vb === undefined ? undefined : vb - va;
      return `<tr${strong ? ' class="strong"' : ''}><td>${label}</td><td>${money(va)}</td><td>${money(vb)}</td>${deltaCell(delta, va, higherIsBetter)}</tr>`;
    };
    const info = (label: string, a: string, b: string): string =>
      `<tr><td>${label}</td><td>${a}</td><td>${b}</td><td></td></tr>`;
    const units = activeUnits();
    const lines = SIM_LINES.filter(l => A.result.lines[l] !== 0 || B.result.lines[l] !== 0);
    return `
      <div class="sim-table-wrap"><table class="sim-table">
        <thead><tr><th></th>
          <th class="sim-cmp-name"><span class="cmp-full">${escapeHtml(A.sim.name)}</span><span class="cmp-short">A</span></th>
          <th class="sim-cmp-name"><span class="cmp-full">${escapeHtml(B.sim.name)}</span><span class="cmp-short">B</span></th>
          <th>${I18n.t('sim.delta')}</th></tr></thead>
        <tbody>
          ${info(I18n.t('detail.acqFinancing'), financingLabel(A.sim.financing), financingLabel(B.sim.financing))}
          ${info(I18n.t('sim.simulatedDuration'), formatMonths(A.result.months), formatMonths(B.result.months))}
          ${info(I18n.t('sim.kmPerYear'), `${I18n.formatNumber(kmToDisplay(A.sim.kmPerYear, units), { maximumFractionDigits: 0 })} ${distanceUnit(units)}`,
            `${I18n.formatNumber(kmToDisplay(B.sim.kmPerYear, units), { maximumFractionDigits: 0 })} ${distanceUnit(units)}`)}
          <tr class="section-row"><td colspan="4">${I18n.t('sim.costs')} — ${this.basisLabel(this.basis)}</td></tr>
          ${lines.map(l => costRow(lineLabel(l), A.result.lines[l], B.result.lines[l])).join('')}
          ${costRow(I18n.t('analysis.total'), A.result.total, B.result.total, true)}
          <tr class="section-row"><td colspan="4">${I18n.t('sim.cash')} — ${this.basisLabel(this.basis)}</td></tr>
          ${costRow(I18n.t('analysis.expenses'), A.result.expenses, B.result.expenses)}
          ${costRow(I18n.t('sim.resale'), A.result.resale, B.result.resale, false, true)}
        </tbody>
      </table></div>`;
  }
}

/** The B − A cell: green when B is better (cheaper — or higher for money
 *  coming in), red when worse. `reference` (A's amount) gives the relative
 *  difference. */
function deltaCell(delta: number | undefined, reference: number | undefined, higherIsBetter: boolean): string {
  if (delta === undefined || Math.abs(delta) < EQUAL) return '<td class="sim-delta">—</td>';
  const cls = (delta < 0) === higherIsBetter ? 'worse' : 'better';
  const sign = delta > 0 ? '+' : '−';
  const pct = reference !== undefined && Math.abs(reference) > EQUAL
    ? `<small>${sign}${I18n.formatNumber(Math.abs(delta / reference) * 100, { maximumFractionDigits: 0 })} %</small>` : '';
  return `<td class="sim-delta ${cls}">${sign}${formatAmount(Math.abs(delta))}${pct}</td>`;
}
