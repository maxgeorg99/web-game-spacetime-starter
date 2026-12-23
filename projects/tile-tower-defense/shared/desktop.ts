export type WorldSource = 'offline' | 'online';

export type LocalDirectory = {
  uri: string;
  database: string;
  token: string;
};

/** Only the local, sandboxed game page receives this bridge. */
export type DesktopBridge = {
  source: WorldSource;
  select: (source: WorldSource) => void;
  local?: {
    connect: () => Promise<LocalDirectory>;
    provision: (id: number) => Promise<void>;
    cleanup: (id: number) => Promise<void>;
  };
};
