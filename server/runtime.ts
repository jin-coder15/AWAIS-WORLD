import crypto from 'node:crypto';
import { ConfigStore } from './configStore';
import { assertProductionEnv, isStrictProductionRuntime } from './env';
import { createDistributedStore, DistributedStore, InMemorySharedBus } from './redisStore';
import { SessionManager } from './sessionManager';
import { VictoryService } from './victoryService';
import { RoomManager } from './roomManager';

export interface PlatformRuntime {
  instanceId: string;
  store: DistributedStore;
  configStore: ConfigStore;
  sessionManager: SessionManager;
  victoryService: VictoryService;
  roomManager: RoomManager;
  ensureReady: () => Promise<void>;
  shutdown: () => Promise<void>;
}

export function createPlatformRuntime(options?: {
  instanceId?: string;
  redisUrl?: string;
  sharedBus?: InMemorySharedBus;
  databaseUrl?: string | null;
  configFilePath?: string;
  allowLocalFileFallback?: boolean;
  sharedConfigStore?: ConfigStore;
}): PlatformRuntime {
  const isCustomTestHarness = Boolean(
    options?.sharedBus || options?.sharedConfigStore || options?.allowLocalFileFallback
  );
  const instanceId = options?.instanceId || crypto.randomUUID();
  const store = createDistributedStore({
    redisUrl: options?.redisUrl,
    sharedBus: options?.sharedBus,
  });
  const configStore =
    options?.sharedConfigStore ||
    new ConfigStore({
      databaseUrl: options?.databaseUrl,
      filePath: options?.configFilePath,
      allowLocalFileFallback: options?.allowLocalFileFallback,
    });
  const sessionManager = new SessionManager(store, configStore, instanceId);
  const victoryService = new VictoryService(store);
  const roomManager = new RoomManager({
    store,
    configStore,
    sessionManager,
    victoryService,
  });

  let readyPromise: Promise<void> | null = null;
  const ensureReady = async () => {
    if (!readyPromise) {
      readyPromise = (async () => {
        if (!isCustomTestHarness && isStrictProductionRuntime()) {
          assertProductionEnv();
        }
        await Promise.all([store.ensureReady(), configStore.ensureReady()]);
      })().catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    await readyPromise;
  };

  const shutdown = async () => {
    roomManager.shutdownWatchers();
    await Promise.allSettled([
      store.close(),
      options?.sharedConfigStore ? Promise.resolve() : configStore.close(),
    ]);
  };

  return {
    instanceId,
    store,
    configStore,
    sessionManager,
    victoryService,
    roomManager,
    ensureReady,
    shutdown,
  };
}

let defaultRuntime: PlatformRuntime | null = null;

export function getSharedRuntime(): PlatformRuntime {
  if (!defaultRuntime) {
    defaultRuntime = createPlatformRuntime();
  }
  return defaultRuntime;
}
