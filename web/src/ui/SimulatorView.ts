import type { AppStore } from '../core/AppStore.js';
import type { Route } from '../core/route.js';
import { SimulationCompare } from './SimulationCompare.js';
import { SimulationEditor } from './SimulationEditor.js';
import { SimulationList } from './SimulationList.js';
import { renderSimulationNotFound } from './simulationShared.js';
import { simulatorPath } from '../core/route.js';

/** Goes to an app path (pushState, or replaceState when `replace`). */
export type Navigate = (path: string, replace?: boolean) => void;

/** The simulator routes: list of simulations, one simulation, comparison. */
export type SimulatorRoute = Extract<Route, { kind: 'simulator' | 'simulation' | 'compare' }>;

export const isSimulatorRoute = (route: { kind: string }): route is SimulatorRoute =>
  route.kind === 'simulator' || route.kind === 'simulation' || route.kind === 'compare';

/** A mounted simulator sub-screen. */
interface SimulatorScreen {
  render(): void;
  /** The store changed — update what must follow it. */
  refresh(): void;
}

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
  ) {}

  render(): void {
    const { host, store, route, navigate } = this;
    if (!store.state.isAuthenticated) {
      this.screen = new SimulationEditor(host, store, undefined, navigate);
    } else if (route.kind === 'compare') {
      this.screen = new SimulationCompare(host, store, route.a, route.b, navigate);
    } else if (route.kind === 'simulation') {
      const simulation = store.findSimulation(route.id);
      if (simulation === undefined) {
        this.screen = this.notFound();
      } else {
        this.screen = new SimulationEditor(host, store, simulation, navigate);
      }
    } else {
      this.screen = new SimulationList(host, store, navigate);
    }
    this.screen.render();
  }

  refresh(): void {
    this.screen?.refresh();
  }

  private notFound(): SimulatorScreen {
    const render = (): void => renderSimulationNotFound(this.host, () => this.navigate(simulatorPath()));
    return { render, refresh: render };
  }
}
