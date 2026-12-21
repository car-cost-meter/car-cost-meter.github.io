import { I18n } from '../core/I18n.js';
import { comparePath, newSimulationPath, simulationPath } from '../core/route.js';
import { activeUnits, distanceUnit, kmToDisplay } from '../core/units.js';
import type { AppStore } from '../core/AppStore.js';
import { simulate } from '../domain/simulation.js';
import type { SimulationData } from '../domain/simulation.js';
import { componentStyles } from './componentStyles.js';
import { escapeHtml, formatAmount } from './format.js';
import { ADD_ICON, CAR_ICON, COPY_ICON, ENERGY_STREAM_ICONS, TRASH_ICON, VEHICLE_TYPE_ICONS } from './icons.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { PromptDialog } from './PromptDialog.js';
import {
  currentFactor, ensureSimulationStyles, financingLabel, formatMonths, formatPerDistance
} from './simulationShared.js';
import type { Navigate } from './SimulatorView.js';

const CSS = `
.sim-list { max-width: var(--max-content-width); margin: 0 auto; padding: var(--space-md); }
.sim-list-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm); margin-bottom: var(--space-md); }
.sim-list-head h2 { margin: 0; font-size: var(--font-size-xl); }
.sim-list-head p { margin: var(--space-xs) 0 0; }
.sim-card-cost { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); color: var(--text-main); }
.sim-card-totals { font-size: var(--font-size-sm); }
.vehicle-card[data-sim-id] { display: flex; flex-direction: column; }
.sim-card-foot { margin-top: auto; padding-top: var(--space-xs); display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); min-height: 2rem; }
.sim-card-pick { display: inline-flex; align-items: center; gap: var(--space-xs); cursor: pointer; font-size: var(--font-size-sm); }
.sim-card-actions { display: inline-flex; gap: var(--space-xs); margin-left: auto; }
.sim-card-actions button { min-width: 0; padding: var(--space-xs) var(--space-sm); line-height: 0; }
.sim-card-actions .danger:hover { color: var(--danger); border-color: var(--danger); }
.vehicle-card.selected { border-color: var(--accent); }
@media (max-width: 599px) { .sim-list { padding: var(--space-sm); } }
`;

/** Compare at most this many simulations at once. */
const COMPARED = 2;

/**
 * The saved simulations as cards — the same grid as the vehicles. Ticking
 * two of them offers their comparison.
 */
export class SimulationList {
  /** Ids ticked for comparison, oldest first. */
  private picked: string[] = [];
  /** A copy is being created and the screen is about to change: the store
   *  notification it triggers must not flash it as a card. */
  private leaving = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly store: AppStore,
    private readonly navigate: Navigate
  ) {
    ensureSimulationStyles();
    componentStyles('sim-list', CSS);
  }

  render(): void {
    const simulations = this.store.state.simulations;
    // Forget ticks of simulations that disappeared (deleted elsewhere).
    this.picked = this.picked.filter(id => simulations.some(s => s.id === id));
    const ready = this.picked.length === COMPARED;
    this.host.innerHTML = `
      <div class="sim-list" data-tool="simulator">
        <div class="sim-list-head">
          <div>
            <h2>${I18n.t('sim.title')}</h2>
            <p class="sim-muted">${I18n.t('sim.intro')}</p>
          </div>
          ${simulations.length < 2 ? '' : `<button type="button" class="btn-primary" id="sim-compare" ${ready ? '' : 'disabled'}
            title="${I18n.t('sim.compareHint')}">${I18n.t('sim.compare')}</button>`}
        </div>
        ${simulations.length === 0 ? `<p class="empty-state">${I18n.t('sim.empty')}</p>` : ''}
        <div class="vehicle-grid">
          ${simulations.map(s => this.cardHtml(s)).join('')}
          <article class="vehicle-card vehicle-add-card" id="sim-add">
            <span class="vehicle-add-icon">${ADD_ICON}</span>
            <span class="vehicle-card-meta">${I18n.t('sim.add')}</span>
          </article>
        </div>
      </div>`;

    this.host.querySelectorAll<HTMLElement>('.vehicle-card[data-sim-id]').forEach(card => {
      card.addEventListener('click', () => this.navigate(simulationPath(card.dataset.simId!)));
    });
    // Nothing in a card's footer may open the simulation the card stands for.
    this.host.querySelectorAll<HTMLElement>('.sim-card-foot').forEach(foot => {
      foot.addEventListener('click', e => e.stopPropagation());
    });
    this.host.querySelectorAll<HTMLInputElement>('input[data-pick]').forEach(box => {
      box.addEventListener('change', () => this.pick(box.dataset.pick!, box.checked));
    });
    this.host.querySelectorAll<HTMLElement>('[data-duplicate]').forEach(btn => {
      btn.addEventListener('click', () => { void this.duplicate(btn.dataset.duplicate!); });
    });
    this.host.querySelectorAll<HTMLElement>('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => { void this.remove(btn.dataset.delete!); });
    });
    this.host.querySelector('#sim-add')?.addEventListener('click', () => this.navigate(newSimulationPath()));
    this.host.querySelector('#sim-compare')?.addEventListener('click', () => {
      const [a, b] = this.picked;
      this.navigate(comparePath(a, b));
    });
  }

  refresh(): void {
    if (!this.leaving) this.render();
  }

  /** The constant-euros choice changed: the cards' figures follow. */
  optionsChanged(): void {
    this.render();
  }

  private pick(id: string, on: boolean): void {
    this.picked = this.picked.filter(p => p !== id);
    if (on) this.picked.push(id);
    // A third tick drops the oldest one.
    this.picked = this.picked.slice(-COMPARED);
    this.render();
  }

  /** Copies a simulation under a new name, then opens the copy. */
  private async duplicate(id: string): Promise<void> {
    const sim = this.store.findSimulation(id);
    if (sim === undefined) return;
    const name = await PromptDialog.ask(
      I18n.t('sim.duplicateTitle'), I18n.t('sim.name'),
      I18n.t('sim.copyName', { name: sim.name }), I18n.t('sim.duplicate'));
    if (name === undefined) return;
    const { id: _id, name: _name, ...patch } = sim;
    this.leaving = true;
    const copy = await this.store.addSimulation(name, patch);
    this.navigate(simulationPath(copy.id));
  }

  private async remove(id: string): Promise<void> {
    if (!await ConfirmDialog.ask(I18n.t('sim.deleteConfirm'))) return;
    await this.store.removeSimulation(id);
  }

  private cardHtml(sim: SimulationData): string {
    const icon = VEHICLE_TYPE_ICONS[sim.vehicleType] ?? CAR_ICON;
    const energy = ENERGY_STREAM_ICONS[sim.energyType] ?? '';
    const result = simulate(sim, currentFactor());
    const picked = this.picked.includes(sim.id);
    const units = activeUnits();
    const totals = I18n.t('sim.cardTotals', {
      total: formatAmount(result.total),
      perDistance: formatPerDistance(result.perKm, kmToDisplay(1, units)),
      unit: distanceUnit(units)
    });
    return `
      <article class="vehicle-card${picked ? ' selected' : ''}" data-sim-id="${sim.id}">
        <div class="vehicle-card-header">
          <span class="vehicle-card-icon">${icon}</span>
          <h3 class="vehicle-card-name">${escapeHtml(sim.name)}</h3>
          <span class="vehicle-energy-chip">${energy}</span>
        </div>
        <div class="vehicle-card-meta">
          <span>${financingLabel(sim.financing)} · ${formatMonths(result.months)}</span>
          <span class="sim-card-cost">${I18n.t('sim.perMonthValue', { amount: formatAmount(result.perMonth) })}</span>
          <span class="sim-card-totals">${totals}</span>
        </div>
        <div class="sim-card-foot">
          ${this.store.state.simulations.length < 2 ? '' : `<label class="sim-card-pick">
            <input type="checkbox" data-pick="${sim.id}" ${picked ? 'checked' : ''} /> ${I18n.t('sim.pick')}
          </label>`}
          <span class="sim-card-actions">
            <button type="button" class="btn-secondary" data-duplicate="${sim.id}" title="${I18n.t('sim.duplicate')}" aria-label="${I18n.t('sim.duplicate')}">${COPY_ICON}</button>
            <button type="button" class="btn-secondary danger" data-delete="${sim.id}" title="${I18n.t('common.delete')}" aria-label="${I18n.t('common.delete')}">${TRASH_ICON}</button>
          </span>
        </div>
      </article>`;
  }
}
