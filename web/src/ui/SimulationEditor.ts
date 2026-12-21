import { I18n } from '../core/I18n.js';
import { evalFormula } from '../core/Formula.js';
import { Settings } from '../core/settings.js';
import {
  activeUnits, consumptionToDisplay, consumptionUnit, displayToConsumption, displayToEnergyPrice,
  displayToKm, distanceUnit, energyPriceUnit, energyPriceToDisplay, kmToDisplay
} from '../core/units.js';
import { connectPath, simulatorPath } from '../core/route.js';
import type { AppStore } from '../core/AppStore.js';
import { VEHICLE_TYPES } from '../domain/events.js';
import type { VehicleType } from '../domain/events.js';
import {
  defaultSimulation, isRentedSim, SIM_ENERGIES, SIM_FINANCINGS, simulate, TYPICAL_ENERGY
} from '../domain/simulation.js';
import type { SimEnergy, SimFinancing, SimulationData, SimulationResult } from '../domain/simulation.js';
import { componentStyles } from './componentStyles.js';
import { escapeHtml, formatAmount } from './format.js';
import {
  currentFactor, ensureSimulationStyles,
  financingLabel, formatMonths, formatPerDistance, kpiHtml, linesHtml, renderSimulationNotFound, stackedBarHtml
} from './simulationShared.js';
import type { Navigate } from './SimulatorView.js';

const CSS = `
.sim-layout {
  display: grid;
  grid-template-columns: minmax(0, 27rem) minmax(0, 1fr);
  gap: var(--space-md);
  align-items: start;
}
@media (max-width: 899px) { .sim-layout { grid-template-columns: minmax(0, 1fr); } }
.sim-card { padding: var(--space-md) var(--space-lg); }
.sim-card h3 { margin: 0 0 var(--space-sm); font-size: var(--font-size-lg); }
.sim-form .form-group { margin-bottom: var(--space-sm); }
.sim-form .form-section { margin-bottom: var(--space-md); }
.sim-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: 0 var(--space-md);
  align-items: end;
}
.sim-grid[hidden], .sim-form [hidden] { display: none; }
.sim-check label { display: flex; align-items: center; gap: var(--space-xs); padding-bottom: 0.4rem; }
.sim-actions { display: flex; justify-content: flex-end; min-height: 2.4rem; }
.sim-horizon { margin: 0 0 var(--space-sm); }
.sim-form summary.form-section-title { cursor: pointer; list-style-position: inside; margin-bottom: var(--space-sm); }
.sim-form details:not([open]) > summary.form-section-title { margin-bottom: 0; }
.sim-form summary.form-section-title.has-invalid { color: var(--danger); }
/* Narrow screens: every pixel of width goes to the fields. */
@media (max-width: 599px) {
  .sim-page { padding: var(--space-sm); }
  .sim-card { padding: var(--space-sm); }
  .sim-form .form-section { padding: var(--space-sm); }
}
`;

/** What the form currently holds: the simulation, and whether every field is usable. */
interface FormState { sim: SimulationData; valid: boolean }

/**
 * Edits one simulation. Results follow the form live; the simulation is
 * only written when the user saves it (the button appears once the form
 * differs from what is stored). A simulation to create starts as a blank
 * form and exists only once "Create" is pressed. Without an account there
 * is nothing to save to — the editor then works on an unsaved draft.
 */
export class SimulationEditor {
  /** edit: a stored simulation; create: a new one, not stored yet; draft: no account, never stored. */
  private readonly mode: 'edit' | 'create' | 'draft';
  private readonly base: SimulationData;
  private baseline = '';
  /** Imperial users see rounded figures: a converted field left as displayed
   *  keeps its stored metric value instead of drifting through the round trip. */
  private readonly pinned = new Map<string, { raw: string; value: number }>();

  constructor(
    private readonly host: HTMLElement,
    private readonly store: AppStore,
    saved: SimulationData | undefined,
    private readonly navigate: Navigate
  ) {
    ensureSimulationStyles();
    componentStyles('sim-editor', CSS);
    this.mode = saved !== undefined ? 'edit' : store.state.isAuthenticated ? 'create' : 'draft';
    this.base = saved ?? defaultSimulation('');
  }

  /** The simulation as last read from the store (or the draft's own object). */
  private get stored(): SimulationData {
    return this.mode === 'edit' ? this.store.findSimulation(this.base.id) ?? this.base : this.base;
  }

  render(): void {
    const units = activeUnits();
    const currency = Settings.load().get('currency');
    const sim = this.stored;
    const du = distanceUnit(units);
    // A simulation to create starts with empty fields: nothing is assumed for the user.
    const shown = (value: number): string => this.mode === 'edit' ? asInput(value) : '';
    const money = (id: string, value: number, label = ''): string => `
      <div class="form-group" id="${id}-group"><label for="${id}">${label}</label>
        <input id="${id}" class="form-control" type="text" inputmode="decimal" data-formula placeholder="0" value="${shown(value)}" /></div>`;
    const count = (id: string, value: number, label = ''): string => `
      <div class="form-group" id="${id}-group"><label for="${id}">${label}</label>
        <input id="${id}" class="form-control" type="number" min="0" step="1" placeholder="0" value="${shown(value)}" /></div>`;
    const select = (id: string, label: string, options: [string, string][], current: string): string => `
      <div class="form-group"><label for="${id}">${label}</label>
        <select id="${id}" class="form-control">${options.map(([v, l]) =>
          `<option value="${v}" ${v === current ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    const closed = new Set(Settings.load().get('simClosedSections') ?? []);
    /** A collapsible chapter of the form — folded state is remembered on the device. */
    const section = (key: string, title: string, body: string): string => `
      <details class="form-section" data-section="${key}" ${closed.has(key) ? '' : 'open'}>
        <summary class="form-section-title">${title}</summary>
        ${body}
      </details>`;

    this.host.innerHTML = `
      <div class="sim-page" data-tool="simulator">
        <div class="sim-head">
          ${this.mode === 'draft' ? '<span></span>' : `<a class="sim-back" id="sim-back">← ${I18n.t('sim.title')}</a>`}
        </div>
        ${this.mode === 'draft' ? `<p class="sim-note">${I18n.t('sim.draftNote')} <a id="sim-login">${I18n.t('sim.draftLogin')}</a></p>` : ''}
        <div class="sim-layout">
          <section class="card sim-card sim-form">
            ${section('vehicle', I18n.t('sim.sectionVehicle'), `
              <div class="form-group"><label for="sim-name">${I18n.t('sim.name')} *</label>
                <input id="sim-name" class="form-control" type="text" required value="${escapeHtml(sim.name)}" /></div>
              ${select('sim-type', I18n.t('vehicles.vehicleType'),
                VEHICLE_TYPES.map(t => [t, I18n.t(`vehicleType.${t}`)]), sim.vehicleType)}
              ${select('sim-energy-type', I18n.t('vehicles.energyType'),
                SIM_ENERGIES.map(e => [e, I18n.t(`energy.${e}`)]), sim.energyType)}
            `)}
            ${section('acquisition', I18n.t('sim.sectionAcquisition'), `
              ${select('sim-financing', I18n.t('detail.acqFinancing'),
                SIM_FINANCINGS.map(f => [f, financingLabel(f)]), sim.financing)}
              <div class="sim-grid">
                ${money('sim-initial', sim.initialAmount)}
                ${money('sim-reg', sim.registrationFee, I18n.t('detail.acqRegistrationFee'))}
              </div>
              <div class="sim-grid" id="sim-loan-fields">
                ${money('sim-instalment', sim.instalment, I18n.t('sim.instalment'))}
                ${count('sim-instalments', sim.instalments, I18n.t('sim.instalments'))}
              </div>
              <div class="sim-grid" id="sim-loa-fields">
                ${money('sim-option', sim.optionAmount, I18n.t('detail.acqOptionAmount'))}
                <div class="form-group sim-check"><label><input id="sim-exercised" type="checkbox" ${sim.optionExercised ? 'checked' : ''} /> ${I18n.t('detail.acqOptionExercised')}</label></div>
              </div>
              ${count('sim-duration', sim.durationMonths, I18n.t('sim.duration'))}
              <p class="sim-muted" id="sim-duration-note">${I18n.t('sim.durationRented')}</p>
            `)}
            ${section('end', I18n.t('sim.sectionEnd'), `
              <div class="sim-grid">
                ${money('sim-resale', sim.resaleValue, `${I18n.t('sim.resaleValue')} (${currency})`)}
                ${money('sim-restoration', sim.restorationCost)}
              </div>
            `)}
            ${section('usage', I18n.t('sim.sectionUsage'), `
              <div class="sim-grid">
                ${money('sim-km', Math.round(kmToDisplay(sim.kmPerYear, units)), `${I18n.t('sim.kmPerYear')} (${du})`)}
                ${money('sim-insurance', sim.insurancePerYear, `${I18n.t('categories.insurance')} (${currency}/${I18n.t('sim.perYear')})`)}
                ${money('sim-maintenance', sim.maintenancePerYear, `${I18n.t('categories.maintenance')} (${currency}/${I18n.t('sim.perYear')})`)}
                ${money('sim-other', sim.otherPerYear, `${I18n.t('categories.other')} (${currency}/${I18n.t('sim.perYear')})`)}
                ${money('sim-conso', round(consumptionToDisplay(sim.consumption, sim.energyType, units)))}
                ${money('sim-price', round(energyPriceToDisplay(sim.energyPrice, sim.energyType, units), 4))}
              </div>
            `)}
            ${this.mode === 'draft' ? '' : `<div class="sim-actions"><button type="button" class="btn-primary" id="sim-save">${I18n.t(this.mode === 'create' ? 'sim.create' : 'common.save')}</button></div>`}
          </section>
          <section class="card sim-card">
            <h3>${I18n.t('sim.results')}</h3>
            <div id="sim-results"></div>
          </section>
        </div>
      </div>`;

    this.bind();
    this.baseline = this.snapshot();
    this.pin(this.stored);
    this.update();
    if (this.mode === 'create') this.input('sim-name').focus();
  }

  /** Called when the store changed: leave the form alone unless the
   *  simulation is gone. */
  refresh(): void {
    if (this.mode === 'edit' && this.store.findSimulation(this.base.id) === undefined) {
      renderSimulationNotFound(this.host, () => this.navigate(simulatorPath()));
    }
  }

  /** The constant-euros choice changed: the inputs stay, the figures follow. */
  optionsChanged(): void {
    this.showResults();
  }

  private input(id: string): HTMLInputElement {
    return this.host.querySelector<HTMLInputElement>(`#${id}`)!;
  }

  private select(id: string): HTMLSelectElement {
    return this.host.querySelector<HTMLSelectElement>(`#${id}`)!;
  }

  private bind(): void {
    const form = this.host.querySelector<HTMLElement>('.sim-form')!;
    // A figure per litre means nothing per kWh: a stored simulation restarts
    // from typical values, a new one from empty fields.
    this.select('sim-energy-type').addEventListener('change', () => {
      const energy = this.select('sim-energy-type').value as SimEnergy;
      const units = activeUnits();
      const typical = this.mode === 'edit';
      this.input('sim-conso').value = typical
        ? asInput(round(consumptionToDisplay(TYPICAL_ENERGY[energy].consumption, energy, units))) : '';
      this.input('sim-price').value = typical
        ? asInput(round(energyPriceToDisplay(TYPICAL_ENERGY[energy].price, energy, units), 4)) : '';
    });
    form.addEventListener('input', () => this.update());
    form.addEventListener('change', () => this.update());

    this.host.querySelector('#sim-back')?.addEventListener('click', () => this.navigate(simulatorPath()));
    this.host.querySelector('#sim-login')?.addEventListener('click', () => this.navigate(connectPath()));
    this.host.querySelector('#sim-save')?.addEventListener('click', () => { void this.save(); });
    // Remember which chapters the user folds. Clicks on the summary (keyboard
    // activation included) rather than `toggle` events, which the browser also
    // dispatches late for elements that were rendered or replaced, not clicked.
    this.host.querySelectorAll<HTMLDetailsElement>('details[data-section]').forEach(d => {
      d.querySelector('summary')!.addEventListener('click', () => {
        const settings = Settings.load();
        const closed = new Set(settings.get('simClosedSections') ?? []);
        // The click's default action flips `open` after this handler.
        if (d.open) closed.add(d.dataset.section!); else closed.delete(d.dataset.section!);
        settings.set('simClosedSections', [...closed]);
      });
    });
  }

  /** Remembers the metric value behind each converted field as displayed now. */
  private pin(sim: SimulationData): void {
    for (const [id, value] of [['sim-km', sim.kmPerYear], ['sim-conso', sim.consumption], ['sim-price', sim.energyPrice]] as const) {
      this.pinned.set(id, { raw: this.input(id).value, value });
    }
  }

  /** Raw field values — what "unsaved changes" is measured on. */
  private snapshot(): string {
    const fields = [...this.host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.sim-form input, .sim-form select')];
    return JSON.stringify(fields.map(f => f instanceof HTMLInputElement && f.type === 'checkbox' ? f.checked : f.value));
  }

  /** Reads the form, flagging the fields that cannot be used. Empty amounts
   *  are 0; hidden fields keep their value (they are only ignored). */
  private read(): FormState {
    const units = activeUnits();
    let valid = true;
    const number = (id: string, parse: (raw: string) => number): number => {
      const el = this.input(id);
      const raw = el.value.trim();
      const value = raw === '' ? 0 : parse(raw);
      const ok = Number.isFinite(value) && value >= 0;
      el.classList.toggle('invalid-amount', !ok);
      if (!ok) valid = false;
      return ok ? value : 0;
    };
    const amount = (id: string): number => number(id, evalFormula);
    const integer = (id: string): number => number(id, raw => {
      const value = evalFormula(raw);
      return Number.isInteger(value) ? value : Number.NaN;
    });
    /** A converted field: the user's figure back to metric — unless it is still the one displayed. */
    const metric = (id: string, toMetric: (value: number) => number): number => {
      const value = amount(id);
      const pin = this.pinned.get(id);
      return pin !== undefined && this.input(id).value === pin.raw ? pin.value : toMetric(value);
    };
    const energy = this.select('sim-energy-type').value as SimEnergy;
    const name = this.input('sim-name').value.trim();
    // A draft is never saved, so it needs no name.
    const nameOk = name !== '' || this.mode === 'draft';
    this.input('sim-name').classList.toggle('invalid-amount', !nameOk);
    if (!nameOk) valid = false;
    const sim: SimulationData = {
      ...this.stored,
      name,
      vehicleType: this.select('sim-type').value as VehicleType,
      energyType: energy,
      financing: this.select('sim-financing').value as SimFinancing,
      initialAmount: amount('sim-initial'),
      registrationFee: amount('sim-reg'),
      instalment: amount('sim-instalment'),
      instalments: integer('sim-instalments'),
      optionAmount: amount('sim-option'),
      optionExercised: this.input('sim-exercised').checked,
      durationMonths: integer('sim-duration'),
      resaleValue: amount('sim-resale'),
      restorationCost: amount('sim-restoration'),
      kmPerYear: metric('sim-km', v => displayToKm(v, units)),
      insurancePerYear: amount('sim-insurance'),
      maintenancePerYear: amount('sim-maintenance'),
      otherPerYear: amount('sim-other'),
      consumption: metric('sim-conso', v => displayToConsumption(v, energy, units)),
      energyPrice: metric('sim-price', v => displayToEnergyPrice(v, energy, units))
    };
    return { sim, valid };
  }

  /** Form changed: visibility, labels, save button and results. */
  private update(): void {
    const { sim, valid } = this.read();
    const rented = isRentedSim(sim);
    const currency = Settings.load().get('currency');
    const units = activeUnits();
    const label = (id: string, text: string): void => {
      const el = this.host.querySelector(`label[for="${id}"]`);
      if (el) el.textContent = text;
    };
    const show = (id: string, visible: boolean): void => {
      this.host.querySelector<HTMLElement>(`#${id}`)!.hidden = !visible;
    };
    show('sim-loan-fields', sim.financing !== 'cash');
    show('sim-loa-fields', sim.financing === 'loa');
    show('sim-duration-group', !rented);
    show('sim-duration-note', rented);
    show('sim-resale-group', !rented);

    const initialKey = { cash: 'sim.initialCash', credit: 'sim.initialCredit', lld: 'sim.initialLease', loa: 'sim.initialLease' }[sim.financing];
    label('sim-initial', `${I18n.t(initialKey)} (${currency})`);
    label('sim-restoration', `${I18n.t(rented ? 'sim.restorationRented' : 'sim.restorationOwned')} (${currency})`);
    label('sim-instalment', `${I18n.t('sim.instalment')} (${currency})`);
    label('sim-conso', `${I18n.t('sim.consumption')} (${consumptionUnit(sim.energyType, units)})`);
    label('sim-price', `${I18n.t(sim.energyType === 'fuel' ? 'sim.priceFuel' : 'sim.priceElectric')} (${currency}/${energyPriceUnit(sim.energyType, units)})`);

    // A folded chapter holding an unusable field is flagged: the save button would stay disabled unexplained.
    this.host.querySelectorAll<HTMLElement>('details[data-section]').forEach(d => {
      d.querySelector('summary')!.classList.toggle('has-invalid', d.querySelector('.invalid-amount') !== null);
    });

    const save = this.host.querySelector<HTMLButtonElement>('#sim-save');
    if (save) {
      save.style.visibility = this.mode === 'edit' && this.snapshot() === this.baseline ? 'hidden' : 'visible';
      save.disabled = !valid;
    }
    this.showResults(sim);
  }

  private showResults(sim: SimulationData = this.read().sim): void {
    const units = activeUnits();
    const result: SimulationResult = simulate(sim, currentFactor());
    const perUnit = kmToDisplay(1, units);
    const du = distanceUnit(units);
    const kpis = [
      kpiHtml(I18n.t('sim.perMonth'), formatAmount(result.perMonth), true),
      kpiHtml(I18n.t('sim.total'), formatAmount(result.total)),
      kpiHtml(I18n.t('sim.perDistance', { unit: du }), formatPerDistance(result.perKm, perUnit)),
      kpiHtml(I18n.t('analysis.expenses'), formatAmount(result.expenses)),
      result.rented ? '' : kpiHtml(I18n.t('sim.resale'), formatAmount(result.resale))
    ].join('');
    const horizon = I18n.t(result.rented ? 'sim.horizonRented' : 'sim.horizon', { months: formatMonths(result.months) });
    this.host.querySelector('#sim-results')!.innerHTML = `
      <p class="sim-muted sim-horizon">${horizon}</p>
      <div class="sim-kpis">${kpis}</div>
      ${stackedBarHtml(result.lines, result.total)}
      ${linesHtml(result)}
      <details open style="margin-top: var(--space-md)">
        <summary>${I18n.t('sim.byYear')}</summary>
        ${yearTableHtml(result)}
      </details>`;
  }

  /** Writes the simulation (or creates it), then returns to the cards. */
  private async save(): Promise<void> {
    const { sim, valid } = this.read();
    if (!valid || this.mode === 'draft') return;
    const { id: _id, name, ...patch } = sim;
    this.host.querySelector<HTMLButtonElement>('#sim-save')!.disabled = true;
    if (this.mode === 'create') await this.store.addSimulation(name, patch);
    else await this.store.updateSimulation(this.base.id, { name, ...patch });
    // Replace the form in the history: "back" must not return to it.
    this.navigate(simulatorPath(), true);
  }
}

/** A number as an input value — without floating-point residue. */
const asInput = (value: number): string => String(round(value, 6));
const round = (value: number, digits = 3): number => Number(value.toFixed(digits));

/** Per-year table: cash out, possession (depreciation or rents, carte
 *  grise, insurance), usage (energy, maintenance, other, reconditioning) and total. */
function yearTableHtml(result: SimulationResult): string {
  const ownership = (l: SimulationResult['lines']): number => l.depreciation + l.rent + l.registration + l.insurance;
  const usage = (l: SimulationResult['lines']): number => l.energy + l.maintenance + l.other + l.restoration;
  const row = (label: string, expenses: number, lines: SimulationResult['lines'], total: number): string =>
    `<td>${label}</td><td>${formatAmount(expenses)}</td><td>${formatAmount(ownership(lines))}</td><td>${formatAmount(usage(lines))}</td><td><strong>${formatAmount(total)}</strong></td>`;
  return `
    <div class="sim-table-wrap"><table class="sim-table">
      <thead><tr>
        <th>${I18n.t('analysis.year')}</th><th>${I18n.t('analysis.expenses')}</th>
        <th>${I18n.t('analysis.ownership')}</th><th>${I18n.t('analysis.usage')}</th><th>${I18n.t('analysis.tco')}</th>
      </tr></thead>
      <tbody>${result.years.map(y => `<tr>${row(String(y.year), y.expenses, y.lines, y.total)}</tr>`).join('')}</tbody>
      <tfoot><tr>${row(I18n.t('analysis.total'), result.expenses, result.lines, result.total)}</tr></tfoot>
    </table></div>`;
}
