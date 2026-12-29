import { crewResult } from './crews';
import { AccountAuth } from './account-auth';
import { desktop } from './desktop';
import type { LocalDirectory } from '../shared/desktop';
import { assetUrl } from './assets';
import { campaignBiome } from '../shared/config/biomes';
import { statisticsMarkup } from './statistics';
import type { RunReport } from '../shared/game/statistics';
import { escapeHtml, language, th } from './i18n';
import { resultRetentionSeconds } from '../shared/config/lifecycle';
import { t } from './i18n';
import { DbConnection } from './coordinator_bindings';
import type { Session, Slots } from './coordinator_bindings/types';
import { cleanName } from '../shared/game/names';
import type { GameStore } from './store';
import type { GameLoadProgress } from './game-runtime';

const offline = desktop?.local;
const accountsEnabled = !desktop && import.meta.env.VITE_GUEST_ONLY !== 'true';
const coordinatorUri = import.meta.env.VITE_SPACETIME_URI ?? 'ws://127.0.0.1:3106';
const localCoordinator = /^(?:ws|http)s?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?=[:/]|$)/i.test(
  coordinatorUri,
);

const captainGivenNames = ['Alden', 'Bryn', 'Finn', 'Mira', 'Rowan', 'Sable', 'Tessa', 'Wren'];
const captainSurnames = [
  'Cloudwake',
  'Emberfall',
  'Ironwood',
  'Mistvale',
  'Skyward',
  'Stonebrook',
  'Swiftwind',
  'Windward',
];
const worldAdjectives = [
  'Amber',
  'Cloudbound',
  'Copper',
  'Emerald',
  'Misty',
  'Moonlit',
  'Silver',
  'Stormy',
];
const worldPlaces = [
  'Archipelago',
  'Frontier',
  'Haven',
  'Highlands',
  'Isles',
  'Reach',
  'Ridge',
  'Skies',
];

function suggestedName(first: readonly string[], second: readonly string[]) {
  return `${first[Math.floor(Math.random() * first.length)]} ${second[Math.floor(Math.random() * second.length)]}`;
}

/** The coordinator remains connected while the game connects to one independent world. */
export class SessionMenu {
  private connection?: DbConnection;
  private account = new AccountAuth(undefined, undefined, accountsEnabled);
  private accountPicture = '';
  private generation = 0;
  private token = '';
  private identity = '';
  private connected = false;
  private connecting = true;
  private connectionTimeout?: number;
  private retryAfterRenewal = false;
  private busy = false;
  private entering?: number;
  private loadingGame = false;
  private loadingFailed = false;
  private loadingStage: 'engine' | 'assets' | 'scene' = 'engine';
  private loadingProgress?: number;
  private error = '';
  private status = t('session.connecting');
  private sessions: Session[] = [];
  private sessionPage = 0;
  private readonly sessionsPerPage = 5;
  private slots = new Map<number, Slots>();
  private visited = new Set<number>();
  private provisioner = offline ?? (import.meta.env.VITE_PROVISIONER_URL as string | undefined);
  private cleaning = new Set<number>();
  private attempted = new Set<number>();
  private provisioning = new Set<number>();
  private name = document.getElementById('captain-name') as HTMLInputElement;
  private sessionName = document.getElementById('session-name') as HTMLInputElement;
  private historyButton = document.getElementById('run-history-open')!;
  private historyDialog = document.getElementById('run-history') as HTMLDialogElement;
  private historyList = document.getElementById('run-history-list')!;
  constructor(
    private game: GameStore,
    private prepareGame: (progress: (value: GameLoadProgress) => void) => Promise<void>,
  ) {
    this.name.placeholder = suggestedName(captainGivenNames, captainSurnames);
    this.sessionName.placeholder = suggestedName(worldAdjectives, worldPlaces);
    if (desktop) {
      document.getElementById('departure-title')!.hidden = true;
      const source = document.getElementById('world-source')!;
      source.hidden = false;
      for (const mode of ['offline', 'online'] as const) {
        const button = source.querySelector<HTMLButtonElement>(`[data-source="${mode}"]`)!;
        button.setAttribute('aria-pressed', String(mode === desktop.source));
        if (mode !== desktop.source) {
          button.onclick = () => desktop?.select(mode);
        }
      }
      if (!offline) {
        // A missing network must never leave the player waiting for a TCP timeout.
        window.addEventListener('offline', () => {
          this.generation++;
          this.connection?.disconnect();
          this.game.leave();
          this.failed(Error(t('desktop.noInternet')));
        });
        window.addEventListener('online', () => {
          if (!this.connected && !this.connecting) {
            this.connect();
          }
        });
      }
    }
    this.account.onRenewed = () => {
      this.token = this.account.token!;
      if (this.retryAfterRenewal) {
        this.connect();
      }
    };
    this.account.onStatus = () => {
      this.error = this.account.error;
      this.render();
    };
    this.account.onChange = () => {
      this.game.leave();
      this.name.value = '';
      this.connect();
    };
    document.getElementById('captain-sign-in')!.onclick = () => {
      if (this.account.token && !this.account.needsSignIn) {
        void this.account
          .signOut()
          .then(() => this.account.onChange())
          .catch(() => {
            this.error = t('account.failed');
            this.render();
          });
        return;
      }
      const previousSubject = this.account.subject;
      const pending = this.account.signIn();
      this.render();
      void pending
        .then(() => {
          if (previousSubject && previousSubject === this.account.subject) {
            this.account.onRenewed();
            this.connect();
          } else {
            this.account.onChange();
          }
        })
        .catch((error) => {
          this.error = error instanceof Error ? error.message : t('account.failed');
          this.render();
        });
    };
    this.historyButton.onclick = () => this.historyDialog.showModal();
    document.getElementById('run-history-close')!.onclick = () => this.historyDialog.close();
    document.getElementById('coordinator-retry')!.onclick = () => this.connect();
    document.getElementById('session-pagination')!.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-page]');
      if (!button || button.disabled) {
        return;
      }
      this.sessionPage = Number(button.dataset.page);
      this.render();
      document.getElementById('session-list')!.scrollTop = 0;
      document.querySelector<HTMLElement>('#session-pagination [aria-current="page"]')?.focus();
    };
    const createForm = document.getElementById('session-create-form') as HTMLFormElement;
    const createToggle = document.getElementById('session-create-open')!;
    const showCreate = (open: boolean) => {
      createForm.hidden = !open;
      createToggle.setAttribute('aria-expanded', String(open));
      if (open) {
        createForm.focus();
      }
    };
    createToggle.onclick = () => showCreate(createForm.hidden);
    document.getElementById('session-create-cancel')!.onclick = () => {
      showCreate(false);
      createToggle.focus();
    };
    createForm.onsubmit = (event) => {
      event.preventDefault();
      void this.run(async () => {
        const worldName = cleanName(
          this.sessionName.value.trim() || this.sessionName.placeholder,
          t('form.sessionName'),
          40,
        );
        await this.saveName();
        await this.connection!.reducers.createSession({ name: worldName });
        this.sessionPage = 0;
        this.sessionName.value = '';
        this.sessionName.placeholder = suggestedName(worldAdjectives, worldPlaces);
        showCreate(false);
        createToggle.focus();
      });
    };
    this.name.oninput = () => this.name.removeAttribute('aria-invalid');
    document.getElementById('sessions-open')!.onclick = () => {
      const settings = document.querySelector<HTMLDetailsElement>('details.settings');
      if (settings) {
        settings.open = false;
      }
      this.game.leave();
    };
    document.getElementById('world-back')!.onclick = () => this.game.leave();
    document.getElementById('world-retry')!.onclick = () => {
      const destination = this.game.destination;
      if (destination) {
        void this.enter(destination.id);
      }
    };
    game.subscribe(() => this.render());
    // Directory activity is separate from the world's server-side disconnect timer.
    window.setInterval(() => {
      if (
        this.connected &&
        game.ready &&
        game.destination &&
        !document.hidden &&
        document.hasFocus()
      ) {
        void this.connection!.reducers.visitSession({ id: game.destination.id }).catch(() => {});
      }
    }, 60_000);
    window.setInterval(() => {
      if (!document.hidden && !game.ready) {
        this.render();
      }
      this.cleanupFinished();
    }, 15_000);
    this.connect();
  }
  private connect() {
    const generation = ++this.generation;
    void this.connectAccount(generation).catch((error: unknown) => {
      if (generation === this.generation) {
        this.failed(error);
      }
    });
  }
  private async connectAccount(generation: number) {
    this.retryAfterRenewal = false;
    window.clearTimeout(this.connectionTimeout);
    this.connectionTimeout = window.setTimeout(
      () => {
        if (generation !== this.generation || this.connected) {
          return;
        }
        this.generation++;
        this.connection?.disconnect();
        this.failed(Error(t('loading.connectionTimeout')));
      },
      desktop ? (offline ? 20_000 : 10_000) : 30_000,
    );
    this.connection?.disconnect();
    this.connected = false;
    this.connecting = true;
    this.sessions = [];
    this.sessionPage = 0;
    this.slots.clear();
    this.historyButton.hidden = true;
    this.historyDialog.close();
    this.historyList.replaceChildren();
    this.error = this.account.error;
    this.accountPicture = '';
    this.status = t(offline ? 'desktop.starting' : 'session.connecting');
    this.render();
    const current = () => generation === this.generation;
    if (desktop && !offline && !navigator.onLine) {
      this.failed(Error(t('desktop.noInternet')));
      return;
    }
    let local: LocalDirectory | undefined;
    if (offline) {
      try {
        local = await offline.connect();
      } catch (error) {
        console.error('Local database startup failed', error);
        if (current()) {
          this.failed(Error(t('desktop.startFailed')));
        }
        return;
      }
    }
    const uri = local?.uri ?? coordinatorUri;
    const database =
      local?.database ?? import.meta.env.VITE_COORDINATOR_DB ?? 'tile-tower-defense-coordinator';
    const captain = new URLSearchParams(location.search).get('captain')?.slice(0, 32) ?? 'default';
    const tokenKey = `tile-td:coordinator:${uri}:${database}:${captain}`;
    let accountToken: string | undefined;
    try {
      await this.account.ready;
      accountToken = this.account.token ? await this.account.getToken() : undefined;
    } catch {
      if (current()) {
        this.retryAfterRenewal = !this.account.needsSignIn;
        this.failed(Error(this.account.error || t('account.expired')));
      }
      return;
    }
    if (!current()) {
      return;
    }
    const builder = DbConnection.builder()
      .withUri(uri)
      .withDatabaseName(database)
      .withToken(local?.token ?? accountToken ?? localStorage.getItem(tokenKey) ?? undefined);
    if (accountToken) {
      builder.withAutomaticReconnect().withTokenProvider(() => this.account.getToken());
    }
    this.connection = builder
      .onConnect((conn, identity, token) => {
        if (!current()) {
          conn.disconnect();
          return;
        }
        this.token = token;
        this.identity = identity.toHexString();
        if (!local && !this.account.token) {
          localStorage.setItem(tokenKey, token);
        }
        const sync = () => {
          if (!current()) {
            return;
          }
          const profile = conn.db.accountProfile.owner.find(identity);
          this.accountPicture = profile?.picture ?? '';
          this.slots = new Map([...conn.db.slots.iter()].map((row) => [row.sessionId, row]));
          // A desktop save outlives its loopback port. Always use this process's URI.
          this.sessions = [...conn.db.session.iter()]
            .map((row) => (local ? { ...row, uri } : row))
            .sort((a, b) => b.id - a.id);
          this.visited = new Set(
            [...conn.db.membership.iter()]
              .filter((member) => member.owner.toHexString() === this.identity)
              .map((member) => member.sessionId),
          );
          this.render();
          if (this.provisioner) {
            for (const row of this.sessions) {
              if (
                row.status === 'pending' &&
                row.creator.toHexString() === this.identity &&
                !this.attempted.has(row.id)
              ) {
                void this.provision(row.id);
              }
            }
          }
        };
        const history = () => {
          if (!current()) {
            return;
          }
          const opened = new Set(
            Array.from(this.historyList.querySelectorAll<HTMLDetailsElement>('details[open]')).map(
              (node) => node.dataset.key,
            ),
          );
          const rows = [...conn.db.myRunReports.iter()].sort((a, b) =>
            a.finishedAt.microsSinceUnixEpoch > b.finishedAt.microsSinceUnixEpoch ? -1 : 1,
          );
          this.historyList.innerHTML = rows.length
            ? rows
                .map((row) => {
                  const report = JSON.parse(row.report) as RunReport;
                  const date = new Date(
                    Number(row.finishedAt.microsSinceUnixEpoch / 1000n),
                  ).toLocaleString(language);
                  return `<details data-key="${escapeHtml(row.key)}" ${opened.has(row.key) ? 'open' : ''}><summary><b>${th(`result.${report.outcome}`)}</b> · ${escapeHtml(row.sessionName)}${report.team ? ' · ' + escapeHtml(crewResult(campaignBiome(report.campaign), report.team)) : ''} · ${th(`biome.${campaignBiome(report.campaign)}`)}<small>${escapeHtml(date)}</small></summary>${statisticsMarkup(report.statistics)}</details>`;
                })
                .join('')
            : `<p>${th('stats.noHistory')}</p>`;
          this.historyButton.hidden = rows.length === 0;
        };
        conn.db.myRunReports.onInsert(history);
        conn.db.myRunReports.onDelete(history);
        conn.db.accountProfile.onInsert(sync);
        conn.db.accountProfile.onUpdate(sync);
        conn.db.slots.onInsert(sync);
        conn.db.slots.onUpdate(sync);
        conn.db.slots.onDelete(sync);
        conn.db.session.onInsert(sync);
        conn.db.session.onUpdate(sync);
        conn.db.session.onDelete(sync);
        conn.db.membership.onInsert(sync);
        conn.db.membership.onUpdate(sync);
        conn
          .subscriptionBuilder()
          .onApplied(() => {
            if (!current()) {
              return;
            }
            history();
            this.connected = true;
            this.connecting = false;
            window.clearTimeout(this.connectionTimeout);
            this.status = t('harbor.joinHint');
            this.name.value =
              conn.db.captain.owner.find(identity)?.name ??
              conn.db.accountProfile.owner.find(identity)?.displayName ??
              this.name.value;
            sync();
          })
          .onError((ctx) => {
            if (current()) {
              this.failed(ctx.event);
            }
          })
          .subscribe([
            'SELECT * FROM my_run_reports',
            `SELECT * FROM account_profile WHERE owner = 0x${identity.toHexString()}`,
            'SELECT * FROM session',
            'SELECT * FROM slots',
            `SELECT * FROM captain WHERE owner = 0x${identity.toHexString()}`,
            `SELECT * FROM membership WHERE owner = 0x${identity.toHexString()}`,
          ]);
      })
      .onAutomaticReconnect(() => {
        if (current()) {
          this.token = this.account.token!;
        }
      })
      .onConnectError((_ctx, error) => {
        if (current()) {
          this.failed(error);
        }
      })
      .onDisconnect(() => {
        if (current()) {
          this.failed(Error(t('connection.lost')));
        }
      })
      .build();
  }
  private cleanupFinished() {
    if (!this.provisioner || !this.connected) {
      return;
    }
    for (const row of this.sessions) {
      if (
        row.status !== 'finished' ||
        this.cleaning.has(row.id) ||
        Date.now() - Number(row.lastActivity.microsSinceUnixEpoch / 1000n) <
          resultRetentionSeconds * 1000
      ) {
        continue;
      }
      this.cleaning.add(row.id);
      void this.requestWorld(row.id, true)
        .catch(() => {})
        .finally(() => this.cleaning.delete(row.id));
    }
  }
  private async requestWorld(id: number, cleanup: boolean) {
    if (!this.provisioner) {
      return;
    }
    if (typeof this.provisioner !== 'string') {
      await (cleanup ? this.provisioner.cleanup(id) : this.provisioner.provision(id));
      return;
    }
    const token = this.account.token ? await this.account.getToken() : this.token;
    const url = new URL(this.provisioner, location.href);
    url.searchParams.set('id', String(id));
    if (cleanup) {
      url.searchParams.set('cleanup', '1');
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(cleanup ? 30_000 : 290_000),
    });
    if (!response.ok && !cleanup) {
      const body = (await response.json()) as { message?: string };
      throw Error(body.message ?? t('session.creationRetry'));
    }
  }
  private async provision(id: number) {
    if (!this.provisioner || this.provisioning.has(id)) {
      return;
    }
    this.attempted.add(id);
    this.provisioning.add(id);
    this.error = '';
    this.render();
    try {
      await this.requestWorld(id, false);
    } catch (error) {
      this.error =
        !offline && error instanceof Error ? error.message : t('session.creationUnavailable');
    } finally {
      this.provisioning.delete(id);
      this.render();
    }
  }
  private failed(error: unknown) {
    window.clearTimeout(this.connectionTimeout);
    if (desktop) {
      this.sessions = [];
    }
    this.connected = false;
    this.connecting = false;
    this.status = t('session.unavailable');
    this.error =
      desktop && !offline
        ? t('desktop.noInternet')
        : error instanceof Error
          ? error.message
          : String(error);
    this.render();
  }
  private async saveName() {
    let name: string;
    try {
      name = cleanName(this.name.value.trim() || this.name.placeholder, t('form.captainName'));
    } catch {
      this.name.setAttribute('aria-invalid', 'true');
      this.name.focus();
      throw Error(t('harbor.invalidName'));
    }
    await this.connection!.reducers.setName({ name });
    this.name.value = name;
  }
  private async run(work: () => Promise<void>) {
    if (!this.connected || this.busy) {
      return;
    }
    this.busy = true;
    this.error = '';
    this.render();
    try {
      await work();
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.busy = false;
      this.render();
    }
  }
  private async enter(id: number) {
    await this.run(async () => {
      const generation = this.generation;
      const session = this.sessions.find((row) => row.id === id && row.status === 'ready');
      if (!session) {
        throw Error(t('session.notReady'));
      }
      await this.saveName();
      this.entering = id;
      this.loadingGame = true;
      this.loadingStage = 'engine';
      this.loadingProgress = undefined;
      this.render();
      try {
        await this.prepareGame((value) => {
          this.loadingStage = value.stage;
          this.loadingProgress = value.progress;
          if (this.loadingGame) {
            this.render();
          }
        });
      } catch (error) {
        console.error('Battlefield startup failed', error);
        this.loadingFailed = true;
        throw Error(t('loading.failed'), { cause: error });
      } finally {
        this.loadingGame = false;
        this.entering = undefined;
      }
      // Loading can outlive an account change. Never join with the previous captain.
      if (generation !== this.generation) {
        return;
      }
      const token = this.account.token ? await this.account.getToken() : this.token;
      await this.connection!.reducers.visitSession({ id });
      if (generation !== this.generation) {
        return;
      }
      this.game.enter(
        session,
        this.name.value,
        token,
        !!this.account.token || !!offline,
        this.account.token ? () => this.account.getToken() : undefined,
      );
    });
  }
  private render() {
    const playing = this.game.ready;
    document.body.dataset.screen = playing ? 'game' : 'menu';
    document.getElementById('session-menu')!.hidden = playing;
    if (playing) {
      if (this.historyDialog.open) {
        this.historyDialog.close();
      }
      return;
    }
    const signIn = document.getElementById('captain-sign-in') as HTMLButtonElement;
    signIn.hidden = !accountsEnabled;
    signIn.disabled = this.account.initializing || this.account.pending || this.busy;
    signIn.classList.toggle('is-loading', this.account.initializing || this.account.pending);
    signIn.querySelector('span')!.textContent = t(
      this.account.token && !this.account.needsSignIn ? 'account.signOut' : 'account.signIn',
    );
    document.getElementById('captain-auth-status')!.textContent = t(
      this.account.pending
        ? 'account.connecting'
        : this.account.needsSignIn
          ? 'account.expired'
          : this.account.token
            ? 'account.signedIn'
            : 'account.guest',
    );
    const portrait = document.querySelector<HTMLImageElement>('.pass-portrait')!;
    const fallback = assetUrl('art/factions/blue/captain.png');
    const source = this.accountPicture || fallback;
    if (portrait.dataset.profileSource !== source) {
      portrait.dataset.profileSource = source;
      portrait.src = source;
    }
    portrait.classList.toggle('account-photo', !!this.accountPicture);
    portrait.onerror = () => {
      portrait.onerror = null;
      portrait.src = fallback;
      portrait.classList.remove('account-photo');
    };
    const menuStatus = document.getElementById('menu-status')!;
    menuStatus.hidden = !!desktop || this.connecting;
    menuStatus.textContent = menuStatus.hidden ? '' : this.status;
    document.getElementById('menu-error')!.textContent = this.error;
    const worldStatus = document.getElementById('world-status')!;
    worldStatus.textContent = this.loadingGame
      ? t(`loading.${this.loadingStage}`)
      : this.game.destination
        ? `${this.game.status}${this.game.error ? ': ' + this.game.error : ''}`
        : '';
    worldStatus.classList.toggle(
      'is-loading',
      this.loadingGame || (!!this.game.destination && !this.game.ready && !this.game.error),
    );
    const progress = document.getElementById('world-load-progress') as HTMLProgressElement;
    progress.hidden = !this.loadingGame || this.loadingStage !== 'assets';
    progress.value = this.loadingProgress ?? 0;
    const percent = document.getElementById('world-load-percent')!;
    percent.hidden = progress.hidden;
    percent.textContent = `${Math.floor((this.loadingProgress ?? 0) * 100)}%`;
    document.getElementById('loading-reload')!.hidden = !this.loadingFailed;
    document.getElementById('world-actions')!.hidden = !this.game.destination;
    (document.getElementById('world-retry') as HTMLButtonElement).disabled =
      !this.connected || this.busy || this.loadingFailed;
    (document.getElementById('coordinator-retry') as HTMLButtonElement).hidden =
      this.connected || this.connecting;
    document.getElementById('session-create-open')!.hidden = !this.connected;
    for (const id of ['session-create-open', 'session-create']) {
      (document.getElementById(id) as HTMLButtonElement).disabled = !this.connected || this.busy;
    }
    document
      .getElementById('session-create')!
      .classList.toggle(
        'is-loading',
        this.busy && !(document.getElementById('session-create-form') as HTMLFormElement).hidden,
      );
    // Progress events can be frequent. Preserve row focus and avoid rebuilding the list.
    const list = document.getElementById('session-list')!;
    list.setAttribute('aria-busy', String(this.connecting));
    const sessions = this.connecting
      ? []
      : this.sessions.filter((session) => session.status !== 'finished');
    const pages = Math.max(1, Math.ceil(sessions.length / this.sessionsPerPage));
    this.sessionPage = Math.min(this.sessionPage, pages - 1);
    const pagination = document.getElementById('session-pagination')!;
    pagination.hidden = pages <= 1;
    const pageSignature = `${pages}:${this.sessionPage}:${this.busy}`;
    if (pagination.dataset.signature !== pageSignature) {
      pagination.dataset.signature = pageSignature;
      pagination.innerHTML = `<button data-page="${this.sessionPage - 1}" aria-label="${th('session.previousPage')}" ${this.busy || this.sessionPage === 0 ? 'disabled' : ''}>‹</button>
        ${Array.from({ length: pages }, (_, page) => `<button data-page="${page}" aria-label="${th('session.page', { page: page + 1 })}" ${page === this.sessionPage ? 'aria-current="page"' : ''} ${this.busy ? 'disabled' : ''}>${page + 1}</button>`).join('')}
        <button data-page="${this.sessionPage + 1}" aria-label="${th('session.nextPage')}" ${this.busy || this.sessionPage === pages - 1 ? 'disabled' : ''}>›</button>`;
    }
    const signature = JSON.stringify([
      this.sessions.map((session) => [session.id, session.name, session.status, session.message]),
      [...this.slots].map(([id, slots]) => [
        id,
        slots.claimed,
        slots.capacity,
        String(slots.updatedAt.microsSinceUnixEpoch),
      ]),
      [...this.visited],
      [...this.provisioning],
      this.identity,
      this.connected,
      this.connecting,
      this.busy,
      this.entering,
      this.loadingFailed,
      this.sessionPage,
      Math.floor(Date.now() / 15_000),
    ]);
    if (list.dataset.signature === signature) {
      return;
    }
    list.dataset.signature = signature;
    list.replaceChildren();
    for (const session of sessions.slice(
      this.sessionPage * this.sessionsPerPage,
      (this.sessionPage + 1) * this.sessionsPerPage,
    )) {
      const row = document.createElement('div');
      row.className = 'session-row';
      row.dataset.status = session.status;
      const details = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = session.name;
      const info = document.createElement('small');
      const slots = this.slots.get(session.id);
      const stale = slots
        ? Date.now() - Number(slots.updatedAt.microsSinceUnixEpoch / 1000n) > 60_000
        : true;
      const availability = slots
        ? t('harbor.occupancy', {
            count: slots.claimed,
            capacity: slots.capacity,
            stale: stale ? t('session.lastReported') : '',
          })
        : t('session.checkingSlots');
      const waitingForWorker =
        localCoordinator &&
        !this.provisioner &&
        Date.now() - Number(session.lastActivity.microsSinceUnixEpoch / 1000n) > 30_000;
      info.textContent =
        session.status === 'ready'
          ? availability
          : session.status === 'pending'
            ? t(waitingForWorker ? 'session.checkLocalWorker' : 'session.preparingWorld')
            : session.message;
      details.append(title);
      if (!offline || session.status !== 'ready') {
        details.append(info);
      }
      const button = document.createElement('button');
      const retry =
        session.creator.toHexString() === this.identity &&
        (session.status === 'failed' ||
          (Boolean(this.provisioner) &&
            session.status === 'pending' &&
            !this.provisioning.has(session.id)));
      button.textContent =
        this.entering === session.id
          ? t('loading.joining')
          : retry
            ? t('common.retry')
            : session.status === 'pending'
              ? t('common.preparing')
              : this.visited.has(session.id)
                ? t('session.resume')
                : slots && slots.claimed >= slots.capacity
                  ? t('session.spectate')
                  : t('session.join');
      button.classList.toggle(
        'is-loading',
        this.entering === session.id || (session.status === 'pending' && !retry),
      );
      button.disabled =
        !this.connected ||
        this.busy ||
        this.loadingFailed ||
        (session.status !== 'ready' && !retry);
      button.onclick = () => {
        if (retry) {
          void this.run(async () => {
            if (session.status === 'failed') {
              await this.connection!.reducers.retrySession({ id: session.id });
            }
            await this.provision(session.id);
          });
        } else {
          void this.enter(session.id);
        }
      };
      row.append(details, button);
      list.append(row);
    }
    if (this.connecting) {
      const spinner = document.createElement('div');
      spinner.className = 'departure-empty';
      spinner.setAttribute('role', 'status');
      spinner.setAttribute('aria-label', this.status);
      spinner.innerHTML = '<span class="loading-spinner" aria-hidden="true"></span>';
      list.append(spinner);
    } else if (!sessions.length && (!desktop || this.connected)) {
      const empty = document.createElement('div');
      empty.className = 'departure-empty';
      const hint = this.connected
        ? offline
          ? 'desktop.solo'
          : 'harbor.emptyHint'
        : 'session.reconnectHint';
      empty.innerHTML = `<strong>${th(this.connected ? 'harbor.emptyTitle' : 'session.unavailable')}</strong><p>${th(hint)}</p>`;
      list.append(empty);
    }
  }
}
