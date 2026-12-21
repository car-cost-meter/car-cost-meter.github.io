import type { AppStore } from '../core/AppStore.js';
import type { Route } from '../core/route.js';
import { SimulationCompare } from './SimulationCompare.js';
import { SimulationEditor } from './SimulationEditor.js';
import { SimulationList } from './SimulationList.js';
import { simulatorPath } from '../core/route.js';
import { componentStyles } from './componentStyles.js';
import { bindConstantEuros, constantEurosHtml, constantEurosNote, renderSimulationNotFound } from './simulationShared.js';

/** Goes to an app path (pushState, or replaceState when `replace`). */
export type Navigate = (path: string, replace?: boolean) => void;

/** The simulator routes: list of simulations, one simulation, comparison. */
export type SimulatorRoute = Extract<Route, { kind: 'simulator' | 'simulation' | 'newSimulation' | 'compare' }>;

export const isSimulatorRoute = (route: { kind: string }): route is SimulatorRoute =>
  route.kind === 'simulator' || route.kind === 'simulation' || route.kind === 'newSimulation'
  || route.kind === 'compare';

/** A mounted simulator sub-screen. */
interface SimulatorScreen {
  render(): void;
  /** The store changed — update what must follow it. */
  refresh(): void;
  /** The constant-euros choice changed — redo the figures, not the screen's inputs. */
  optionsChanged(): void;
}

const CSS = `
.sim-shell { max-width: 64rem; margin: 0 auto; }
.sim-options { padding: var(--space-md) var(--space-md) 0; }
.sim-options .sim-constant { margin-bottom: 0; }
.sim-options .sim-note { margin: var(--space-sm) 0 0; }
@media (max-width: 599px) { .sim-options { padding: var(--space-sm) var(--space-sm) 0; } }
`;

/**
 * Pre-purchase simulator (`/app/calc/**`): the saved simulations as cards,
 * the editor of one of them, and the comparison of two. Reachable without
 * an account too — there is nothing to save to then, so the editor works
 * on an unsaved draft.
 */
export class SimulatorView {
  private screen?: SimulatorScreen;

  constructor(
    private readonly host: HTMLElement,
    private readonly store: AppStore,
    private readonly route: SimulatorRoute,
    private readonly navigate: Navigate
  ) {
    componentStyles('sim-shell', CSS);
  }

  /** The section's header — the constant-euros choice applies to every
   *  screen — then the screen of the route. */
  render(): void {
    const { host } = this;
    host.innerHTML = `
      <div class="sim-shell" data-tool="simulator">
        <div class="sim-options">
          ${constantEurosHtml()}
          <div id="sim-options-note">${constantEurosNote()}</div>
        </div>
        <div id="sim-screen"></div>
      </div>`;
    bindConstantEuros(host, () => {
      host.querySelector('#sim-options-note')!.innerHTML = constantEurosNote();
      this.screen?.optionsChanged();
    });
    this.screen = this.createScreen(host.querySelector<HTMLElement>('#sim-screen')!);
    this.screen.render();
  }

  refresh(): void {
    this.screen?.refresh();
  }

  private createScreen(host: HTMLElement): SimulatorScreen {
    const { store, route, navigate } = this;
    if (!store.state.isAuthenticated) return new SimulationEditor(host, store, undefined, navigate);
    if (route.kind === 'compare') return new SimulationCompare(host, store, route.a, route.b, navigate);
    if (route.kind === 'newSimulation') return new SimulationEditor(host, store, undefined, navigate);
    if (route.kind === 'simulation') {
      const simulation = store.findSimulation(route.id);
      return simulation === undefined
        ? this.notFound(host)
        : new SimulationEditor(host, store, simulation, navigate);
    }
    return new SimulationList(host, store, navigate);
  }

  private notFound(host: HTMLElement): SimulatorScreen {
    const render = (): void => renderSimulationNotFound(host, () => this.navigate(simulatorPath()));
    return { render, refresh: render, optionsChanged: () => undefined };
  }
}
