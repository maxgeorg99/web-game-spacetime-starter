import { readyToStart } from '../shared/game/teams';
import { t, type TranslationKey } from './i18n';
import type { GameStore } from './store';

type TutorialStep =
  Extract<TranslationKey, `tutorial.title.${string}`> extends `tutorial.title.${infer Step}`
    ? Step
    : never;

interface TutorialControls {
  draftSelected: boolean;
  buildSelected: boolean;
  towerSelected: boolean;
  sendOpen: boolean;
}

const labels = {
  actions: t('layout.showActions'),
  addOpponent: t('match.addOpponent'),
  begin: t('match.begin'),
  build: t('common.build'),
  create: t('harbor.create'),
  draft: t('draft.tab'),
  send: t('common.recruit'),
  watchtower: t('content.towers.watchtower.name'),
};

/** Coach the normal match. Only acknowledged world state completes a goal. */
export class GameplayTutorial {
  private panel = document.getElementById('gameplay-tutorial')!;
  private shell = this.panel.closest<HTMLElement>('.game-shell')!;
  private title = document.getElementById('tutorial-title')!;
  private instruction = document.getElementById('tutorial-instruction')!;
  private progress = document.getElementById('tutorial-progress')!;
  private harborSlot = document.getElementById('harbor-tutorial-slot')!;
  private worldSlot = document.getElementById('world-tutorial-slot')!;
  private harborOpen = document.getElementById('harbor-tutorial-open')!;
  private controls: TutorialControls = {
    draftSelected: false,
    buildSelected: false,
    towerSelected: false,
    sendOpen: false,
  };
  private rendered = '';
  private dismissing = false;

  constructor(private store: GameStore) {
    this.harborOpen.onclick = () => this.open();
    document.getElementById('catalog-tutorial-open')!.onclick = () => {
      document.querySelector<HTMLDialogElement>('#catalog')!.close();
      this.open();
    };
    document.getElementById('tutorial-close')!.onclick = () => {
      this.dismissing = true;
      void this.rollUp();
      const matchGuide = document.getElementById('catalog-open')!;
      const settings = matchGuide.closest('details.settings');
      const opener = this.store.ready
        ? (settings?.querySelector('summary') ?? matchGuide)
        : this.harborOpen;
      opener.focus();
    };
    this.store.subscribe(() => this.render());
  }

  updateControls(controls: TutorialControls) {
    this.controls = controls;
    this.render();
  }

  private open() {
    this.dismissing = false;
    this.panel.hidden = false;
    this.render();
    if (!this.store.ready) {
      this.panel.scrollIntoView({ block: 'nearest' });
    }
    this.title.focus({ preventScroll: true });
  }

  private currentStep(): { step: TutorialStep; completed?: number; total?: number } {
    const { ready, destination, world, ownSlot, state } = this.store;
    if (!ready || !world) {
      return { step: destination ? 'connecting' : 'harbor' };
    }
    const seat = world.seats.find((seat) => seat.slot === ownSlot);
    if (!seat) {
      return { step: 'spectator' };
    }
    if (!world.round) {
      return { step: 'legacy' };
    }
    const phase = world.round.phase;
    if (phase === 'lobby') {
      const captains = world.seats.filter((seat) => seat.owner);
      if (captains[0]?.slot !== ownSlot) {
        return { step: 'waitHost' };
      }
      if (world.teams && !readyToStart(world)) {
        return { step: 'teams' };
      }
      return { step: captains.length < 2 ? 'opponent' : 'start' };
    }

    const drafted = (state.expansions ?? 0) > 0;
    const hasTower = world.teams
      ? world.seats.some(
          (s) => s.state.phase !== 'lost' && s.state.towers.some((t) => t.builder === ownSlot),
        )
      : state.towers.length > 0;
    const built = hasTower || (state.statistics?.buildGold ?? 0) > 0;
    const upgraded =
      (state.statistics?.upgradeGold ?? 0) > 0 ||
      state.towers.some((tower) => Object.values(tower.ranks).some((rank) => rank > 0));
    const cleared = (state.statistics?.waves ?? 0) > 0 || state.wave > 0;
    const launched = (state.statistics?.sent ?? 0) > 0;
    const goals = [drafted, built, upgraded, cleared, launched];
    const progress = { completed: goals.filter(Boolean).length, total: goals.length };

    if (world.teams && phase !== 'finished' && state.phase === 'lost') {
      return { step: 'displaced', ...progress };
    }
    if (
      world.teams &&
      ((phase === 'combat' && !cleared) || progress.completed === progress.total) &&
      phase !== 'finished'
    ) {
      return { step: 'rescue', ...progress };
    }
    if (progress.completed === progress.total) {
      return { step: 'complete', ...progress };
    }
    if (phase === 'finished' || state.phase === 'lost') {
      return { step: 'ended', ...progress };
    }
    if (phase === 'draft' && state.phase === 'draft' && !drafted) {
      const step = this.controls.draftSelected ? 'draftDirection' : 'draftCard';
      return { step, ...progress };
    }
    if (!hasTower) {
      return { step: this.controls.buildSelected ? 'buildPlace' : 'buildCard', ...progress };
    }
    if (cleared && !upgraded) {
      return { step: this.controls.towerSelected ? 'upgradeBuy' : 'upgradeSelect', ...progress };
    }
    if (!launched && seat.staging?.length) {
      return { step: 'queued', ...progress };
    }
    if (!launched && built) {
      return { step: this.controls.sendOpen ? 'raidUnit' : 'raidTab', ...progress };
    }
    return { step: 'defend', ...progress };
  }

  private async rollUp() {
    if (this.panel.hasAttribute('data-scroll-closing')) {
      return;
    }
    this.panel.dataset.scrollClosing = '';
    // Let the menu finish switching screens before looking for the animation.
    await Promise.resolve();
    const animation = this.panel
      .getAnimations?.()
      .find(
        (animation) =>
          'animationName' in animation &&
          animation.animationName === 'tutorial-scroll-paper-roll-up',
      );
    if (animation) {
      await animation.finished.catch(() => {
        // A hidden screen or a motion preference change can cancel the animation.
      });
    }
    if (this.dismissing) {
      this.panel.hidden = true;
      delete this.shell.dataset.tutorialStep;
      this.rendered = '';
    }
    delete this.panel.dataset.scrollClosing;
    this.render(true);
  }

  private render(rolledUp = false) {
    if (this.panel.hidden || this.panel.hasAttribute('data-scroll-closing')) {
      return;
    }
    const slot = this.store.ready ? this.worldSlot : this.harborSlot;
    if (this.panel.parentElement !== slot) {
      slot.append(this.panel);
    }
    const { step, completed, total } = this.currentStep();
    const signature = `${step}:${completed}`;
    if (signature === this.rendered) {
      return;
    }
    const previousStep = this.shell.dataset.tutorialStep;
    if (!rolledUp && previousStep && previousStep !== step) {
      void this.rollUp();
      return;
    }
    this.rendered = signature;
    this.shell.dataset.tutorialStep = step;
    this.title.textContent = t(`tutorial.title.${step}`);
    this.instruction.textContent = t(`tutorial.hint.${step}`, labels);
    this.progress.hidden = completed === undefined;
    if (completed !== undefined && total !== undefined) {
      this.progress.textContent = t('tutorial.progress', { completed, total });
    }
  }
}
