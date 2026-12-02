import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import { GameId } from '../src/shared/types';
import { isStrictProductionRuntime, sanitizeErrorMessage, validatePostgresUrl } from './env';

export interface StoredCredential {
  username: string;
  passwordHash: string;
  salt: string;
}

export interface PersistentPlatformConfig {
  globalPlayerLimit: number;
  maintenanceMode: boolean;
  allowPrivateRooms: boolean;
  announcementBanner: string;
  adminCanChangePassword: boolean;
  gameAvailability: Record<GameId, boolean>;
  ownerAccount: StoredCredential | null;
  adminAccount: StoredCredential | null;
}

export interface PublicPlatformSettings {
  globalPlayerLimit: number;
  maintenanceMode: boolean;
  allowPrivateRooms: boolean;
  announcementBanner: string;
  adminCanChangePassword: boolean;
  gameAvailability: Record<GameId, boolean>;
  ownerConfigured: boolean;
  adminConfigured: boolean;
  ownerEnvManaged: boolean;
  adminEnvManaged: boolean;
  ownerUsernameHint: boolean;
  adminUsername: string | null;
}

const DEFAULT_CONFIG_PATH = path.resolve(process.cwd(), '.awais-platform-config.json');

export const DEFAULT_GAME_AVAILABILITY: Record<GameId, boolean> = {
  chess: true,
  'tic-tac-toe': true,
  'snake-arena': true,
  'awais-world': true,
};

export function defaultConfig(): PersistentPlatformConfig {
  return {
    globalPlayerLimit: 12,
    maintenanceMode: false,
    allowPrivateRooms: true,
    announcementBanner: '',
    adminCanChangePassword: false,
    gameAvailability: { ...DEFAULT_GAME_AVAILABILITY },
    ownerAccount: null,
    adminAccount: null,
  };
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function shouldUseSsl(connectionString: string): boolean {
  if (connectionString.includes('sslmode=disable')) return false;
  if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) return false;
  return true;
}

export class ConfigStore {
  private pool: Pool | null = null;
  private readyPromise: Promise<void> | null = null;
  private cachedConfig: PersistentPlatformConfig | null = null;
  private cacheExpiresAt = 0;
  private readonly filePath: string;
  private readonly databaseUrl: string | null;
  private readonly allowLocalFileFallback: boolean;
  private readonly cacheTtlMs = 2_000;

  constructor(options?: {
    databaseUrl?: string | null;
    filePath?: string;
    allowLocalFileFallback?: boolean;
  }) {
    const rawUrl = options?.databaseUrl !== undefined ? options.databaseUrl : process.env.DATABASE_URL;
    this.databaseUrl = rawUrl?.trim() || null;
    this.filePath = options?.filePath || DEFAULT_CONFIG_PATH;
    this.allowLocalFileFallback =
      options?.allowLocalFileFallback !== undefined
        ? options.allowLocalFileFallback
        : !isStrictProductionRuntime();

    if (this.databaseUrl) {
      const dbErr = validatePostgresUrl(this.databaseUrl);
      if (dbErr) {
        throw new Error(`Database configuration error: ${dbErr}`);
      }
    }
  }

  isPostgresBacked(): boolean {
    return Boolean(this.databaseUrl);
  }

  isNeonDatabase(): boolean {
    if (!this.databaseUrl) return false;
    try {
      const host = new URL(this.databaseUrl).hostname.toLowerCase();
      return host.endsWith('.neon.tech') || host.includes('-pooler.');
    } catch {
      return false;
    }
  }

  private getPool(): Pool {
    if (!this.databaseUrl) {
      throw new Error('DATABASE_URL is not configured.');
    }
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.databaseUrl,
        max: 4,
        idleTimeoutMillis: 5_000,
        connectionTimeoutMillis: 8_000,
        ssl: shouldUseSsl(this.databaseUrl) ? { rejectUnauthorized: false } : undefined,
      });
      attachDatabasePool(this.pool);
      this.pool.on('error', (err) => {
        console.error('[Neon Postgres pool error]', sanitizeErrorMessage(err?.message || String(err)));
      });
    }
    return this.pool;
  }

  async ping(): Promise<void> {
    if (!this.databaseUrl) {
      if (!this.allowLocalFileFallback) {
        throw new Error(
          'Production environment configuration error: DATABASE_URL is missing. Local JSON config fallback is disabled.'
        );
      }
      return;
    }
    await this.ensureReady();
    await this.getPool().query('SELECT 1');
  }

  async ensureReady(): Promise<void> {
    if (!this.databaseUrl) {
      if (!this.allowLocalFileFallback) {
        throw new Error(
          'Production environment configuration error: DATABASE_URL is missing. Production cannot fall back to local JSON-file configuration.'
        );
      }
      return;
    }

    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        const pool = this.getPool();
        await pool.query(`
          CREATE TABLE IF NOT EXISTS platform_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            global_player_limit INTEGER NOT NULL DEFAULT 12 CHECK (global_player_limit >= 2 AND global_player_limit <= 100),
            maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
            allow_private_rooms BOOLEAN NOT NULL DEFAULT TRUE,
            announcement_banner TEXT NOT NULL DEFAULT '',
            admin_can_change_password BOOLEAN NOT NULL DEFAULT FALSE,
            game_availability JSONB NOT NULL DEFAULT '{"chess": true, "tic-tac-toe": true, "snake-arena": true, "awais-world": true}'::jsonb,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await pool.query(`INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;`);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS staff_accounts (
            role TEXT PRIMARY KEY CHECK (role IN ('owner', 'admin')),
            username TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await pool.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS staff_accounts_username_lower_idx
          ON staff_accounts (LOWER(username));
        `);
      })().catch((err) => {
        this.readyPromise = null;
        throw err;
      });
    }

    await this.readyPromise;
  }

  async close(): Promise<void> {
    this.readyPromise = null;
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  invalidateCache(): void {
    this.cachedConfig = null;
    this.cacheExpiresAt = 0;
  }

  private loadFromFile(): PersistentPlatformConfig {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistentPlatformConfig>;
        return {
          ...defaultConfig(),
          ...parsed,
          gameAvailability: {
            ...DEFAULT_GAME_AVAILABILITY,
            ...(parsed.gameAvailability || {}),
          },
        };
      }
    } catch (err) {
      console.error('Failed to read local platform config, using defaults:', err);
    }
    return defaultConfig();
  }

  private saveToFile(cfg: PersistentPlatformConfig): void {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(cfg, null, 2), {
        encoding: 'utf-8',
        mode: 0o600,
      });
    } catch (err) {
      console.error('Failed to persist local platform config:', err);
    }
  }

  async loadConfig(forceRefresh = false): Promise<PersistentPlatformConfig> {
    if (!forceRefresh && this.cachedConfig && Date.now() < this.cacheExpiresAt) {
      return this.cachedConfig;
    }

    if (!this.databaseUrl) {
      if (!this.allowLocalFileFallback) {
        throw new Error('DATABASE_URL environment variable is required on Vercel.');
      }
      const cfg = this.loadFromFile();
      this.cachedConfig = cfg;
      this.cacheExpiresAt = Date.now() + this.cacheTtlMs;
      return cfg;
    }

    await this.ensureReady();
    const pool = this.getPool();
    const [settingsRes, accountsRes] = await Promise.all([
      pool.query(
        `SELECT global_player_limit, maintenance_mode, allow_private_rooms, announcement_banner, admin_can_change_password, game_availability
         FROM platform_settings WHERE id = 1`
      ),
      pool.query(`SELECT role, username, password_hash, salt FROM staff_accounts`),
    ]);

    const cfg = defaultConfig();
    if (settingsRes.rows[0]) {
      const r = settingsRes.rows[0];
      cfg.globalPlayerLimit = Number(r.global_player_limit ?? 12);
      cfg.maintenanceMode = Boolean(r.maintenance_mode);
      cfg.allowPrivateRooms = Boolean(r.allow_private_rooms);
      cfg.announcementBanner = String(r.announcement_banner || '');
      cfg.adminCanChangePassword = Boolean(r.admin_can_change_password);
      cfg.gameAvailability = {
        ...DEFAULT_GAME_AVAILABILITY,
        ...(typeof r.game_availability === 'object' && r.game_availability ? r.game_availability : {}),
      };
    }

    for (const row of accountsRes.rows) {
      const cred: StoredCredential = {
        username: String(row.username),
        passwordHash: String(row.password_hash),
        salt: String(row.salt),
      };
      if (row.role === 'owner') cfg.ownerAccount = cred;
      if (row.role === 'admin') cfg.adminAccount = cred;
    }

    this.cachedConfig = cfg;
    this.cacheExpiresAt = Date.now() + this.cacheTtlMs;
    return cfg;
  }

  private readEnvCredential(
    raw: string | undefined,
    options: { trimWhitespace: boolean }
  ): string | null {
    if (typeof raw !== 'string') return null;
    let val = raw.replace(/[\r\n]+$/g, '');
    if (options.trimWhitespace) {
      val = val.trim();
    }
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
      if (options.trimWhitespace) {
        val = val.trim();
      }
    }
    return val.length > 0 ? val : null;
  }

  private getOwnerEnvPair(): { username: string; password: string } | null {
    const username = this.readEnvCredential(process.env.OWNER_USERNAME, { trimWhitespace: true });
    const password = this.readEnvCredential(process.env.OWNER_PASSWORD, { trimWhitespace: false });
    if (!username || !password) return null;
    return { username, password };
  }

  private getAdminEnvPair(): { username: string; password: string } | null {
    const username = this.readEnvCredential(process.env.ADMIN_USERNAME, { trimWhitespace: true });
    const password = this.readEnvCredential(process.env.ADMIN_PASSWORD, { trimWhitespace: false });
    if (!username || !password) return null;
    return { username, password };
  }

  isOwnerEnvConfigured(): boolean {
    return Boolean(this.getOwnerEnvPair());
  }

  isAdminEnvConfigured(): boolean {
    return Boolean(this.getAdminEnvPair());
  }

  async getGlobalLimit(): Promise<number> {
    const cfg = await this.loadConfig();
    return cfg.globalPlayerLimit;
  }

  async setGlobalLimit(limit: number): Promise<number> {
    const clean = Math.floor(limit);
    if (!Number.isFinite(clean) || clean < 2 || clean > 100) {
      throw new Error('Global player limit must be between 2 and 100.');
    }

    if (this.databaseUrl) {
      await this.ensureReady();
      await this.getPool().query(
        `UPDATE platform_settings SET global_player_limit = $1, updated_at = NOW() WHERE id = 1`,
        [clean]
      );
      this.invalidateCache();
    } else {
      const cfg = await this.loadConfig(true);
      cfg.globalPlayerLimit = clean;
      this.saveToFile(cfg);
      this.invalidateCache();
    }
    return clean;
  }

  formatPublicSettings(cfg: PersistentPlatformConfig): PublicPlatformSettings {
    const ownerEnv = this.getOwnerEnvPair();
    const adminEnv = this.getAdminEnvPair();
    const ownerEnvManaged = Boolean(ownerEnv);
    const adminEnvManaged = Boolean(adminEnv);
    const ownerConfigured = ownerEnvManaged || Boolean(cfg.ownerAccount);
    const adminConfigured = adminEnvManaged || Boolean(cfg.adminAccount);
    const ownerUsername = ownerEnv ? ownerEnv.username : cfg.ownerAccount?.username || null;
    const adminUsername = adminEnv ? adminEnv.username : cfg.adminAccount?.username || null;

    return {
      globalPlayerLimit: cfg.globalPlayerLimit,
      maintenanceMode: cfg.maintenanceMode,
      allowPrivateRooms: cfg.allowPrivateRooms,
      announcementBanner: cfg.announcementBanner,
      adminCanChangePassword: cfg.adminCanChangePassword,
      gameAvailability: { ...cfg.gameAvailability },
      ownerConfigured,
      adminConfigured,
      ownerEnvManaged,
      adminEnvManaged,
      ownerUsernameHint: Boolean(ownerUsername),
      adminUsername,
    };
  }

  async getPublicSettings(forceRefresh = false): Promise<PublicPlatformSettings> {
    const cfg = await this.loadConfig(forceRefresh);
    return this.formatPublicSettings(cfg);
  }

  async updatePlatformSettings(patch: {
    maintenanceMode?: boolean;
    allowPrivateRooms?: boolean;
    announcementBanner?: string;
    adminCanChangePassword?: boolean;
    gameAvailability?: Partial<Record<GameId, boolean>>;
  }): Promise<PublicPlatformSettings> {
    const cfg = await this.loadConfig(true);
    if (typeof patch.maintenanceMode === 'boolean') {
      cfg.maintenanceMode = patch.maintenanceMode;
    }
    if (typeof patch.allowPrivateRooms === 'boolean') {
      cfg.allowPrivateRooms = patch.allowPrivateRooms;
    }
    if (typeof patch.announcementBanner === 'string') {
      cfg.announcementBanner = patch.announcementBanner.trim().slice(0, 200);
    }
    if (typeof patch.adminCanChangePassword === 'boolean') {
      cfg.adminCanChangePassword = patch.adminCanChangePassword;
    }
    if (patch.gameAvailability) {
      for (const [key, val] of Object.entries(patch.gameAvailability)) {
        if (key in cfg.gameAvailability && typeof val === 'boolean') {
          cfg.gameAvailability[key as GameId] = val;
        }
      }
    }

    if (this.databaseUrl) {
      await this.ensureReady();
      await this.getPool().query(
        `UPDATE platform_settings
         SET maintenance_mode = $1,
             allow_private_rooms = $2,
             announcement_banner = $3,
             admin_can_change_password = $4,
             game_availability = $5::jsonb,
             updated_at = NOW()
         WHERE id = 1`,
        [
          cfg.maintenanceMode,
          cfg.allowPrivateRooms,
          cfg.announcementBanner,
          cfg.adminCanChangePassword,
          JSON.stringify(cfg.gameAvailability),
        ]
      );
      this.invalidateCache();
    } else {
      this.saveToFile(cfg);
      this.invalidateCache();
    }

    return this.getPublicSettings(true);
  }

  async isGameEnabled(gameId: GameId): Promise<boolean> {
    const cfg = await this.loadConfig();
    return Boolean(cfg.gameAvailability[gameId]);
  }

  async isOwnerConfigured(forceRefresh = false): Promise<boolean> {
    if (this.isOwnerEnvConfigured()) return true;
    const cfg = await this.loadConfig(forceRefresh);
    return Boolean(cfg.ownerAccount);
  }

  async isAdminConfigured(forceRefresh = false): Promise<boolean> {
    if (this.isAdminEnvConfigured()) return true;
    const cfg = await this.loadConfig(forceRefresh);
    return Boolean(cfg.adminAccount);
  }

  async getOwnerUsername(): Promise<string | null> {
    const ownerEnv = this.getOwnerEnvPair();
    if (ownerEnv) {
      return ownerEnv.username;
    }
    const cfg = await this.loadConfig();
    return cfg.ownerAccount?.username || null;
  }

  async getAdminUsername(): Promise<string | null> {
    const adminEnv = this.getAdminEnvPair();
    if (adminEnv) {
      return adminEnv.username;
    }
    const cfg = await this.loadConfig();
    return cfg.adminAccount?.username || null;
  }

  async isPrivilegedUsernameReserved(username: string): Promise<boolean> {
    const lower = username.trim().toLowerCase();
    const staticReserved = new Set(['owner', 'admin', 'administrator', 'moderator', 'system']);
    if (staticReserved.has(lower)) return true;
    const [ownerName, adminName] = await Promise.all([
      this.getOwnerUsername(),
      this.getAdminUsername(),
    ]);
    return (
      (ownerName !== null && lower === ownerName.toLowerCase()) ||
      (adminName !== null && lower === adminName.toLowerCase())
    );
  }

  async claimOwnerAccount(username: string, password: string): Promise<{ username: string }> {
    if (this.isOwnerEnvConfigured()) {
      throw new Error('Owner account is already configured and locked.');
    }
    const cleanUser = username.trim();
    if (cleanUser.length < 3 || cleanUser.length > 24 || !/^[a-zA-Z0-9_ .-]+$/.test(cleanUser)) {
      throw new Error('Owner username must be 3-24 characters (letters, numbers, spaces, _, ., -).');
    }
    if (password.length < 8) {
      throw new Error('Owner password must be at least 8 characters.');
    }
    const { hash, salt } = hashPassword(password);

    if (this.databaseUrl) {
      await this.ensureReady();
      const res = await this.getPool().query(
        `INSERT INTO staff_accounts (role, username, password_hash, salt)
         VALUES ('owner', $1, $2, $3)
         ON CONFLICT (role) DO NOTHING
         RETURNING username`,
        [cleanUser, hash, salt]
      );
      this.invalidateCache();
      if (res.rowCount === 0) {
        throw new Error('Owner account is already configured and locked.');
      }
      return { username: cleanUser };
    }

    const cfg = await this.loadConfig(true);
    if (cfg.ownerAccount) {
      throw new Error('Owner account is already configured and locked.');
    }
    cfg.ownerAccount = { username: cleanUser, passwordHash: hash, salt };
    this.saveToFile(cfg);
    this.invalidateCache();
    return { username: cleanUser };
  }

  async verifyOwnerCredentials(username: string, password: string): Promise<string | null> {
    const cleanUser = username.trim();
    const ownerEnv = this.getOwnerEnvPair();
    if (ownerEnv) {
      if (cleanUser.toLowerCase() !== ownerEnv.username.toLowerCase()) return null;
      const a = Buffer.from(password);
      const b = Buffer.from(ownerEnv.password);
      if (a.length !== b.length) return null;
      return crypto.timingSafeEqual(a, b) ? ownerEnv.username : null;
    }
    const cfg = await this.loadConfig(true);
    const stored = cfg.ownerAccount;
    if (!stored) return null;
    if (cleanUser.toLowerCase() !== stored.username.toLowerCase()) return null;
    return verifyPassword(password, stored.passwordHash, stored.salt) ? stored.username : null;
  }

  async changeOwnerPassword(currentPassword: string, newPassword: string): Promise<void> {
    if (this.isOwnerEnvConfigured()) {
      throw new Error(
        'Owner password is managed by environment secrets (OWNER_PASSWORD). Update it in your environment configuration.'
      );
    }
    const cfg = await this.loadConfig(true);
    const stored = cfg.ownerAccount;
    if (!stored) {
      throw new Error('Owner account is not configured.');
    }
    if (!verifyPassword(currentPassword, stored.passwordHash, stored.salt)) {
      throw new Error('Current Owner password is incorrect.');
    }
    if (newPassword.length < 8) {
      throw new Error('New password must be at least 8 characters.');
    }
    const { hash, salt } = hashPassword(newPassword);

    if (this.databaseUrl) {
      await this.getPool().query(
        `UPDATE staff_accounts SET password_hash = $1, salt = $2, updated_at = NOW() WHERE role = 'owner'`,
        [hash, salt]
      );
      this.invalidateCache();
      return;
    }

    cfg.ownerAccount = { username: stored.username, passwordHash: hash, salt };
    this.saveToFile(cfg);
    this.invalidateCache();
  }

  async setAdminCredentialsByOwner(username: string, password: string): Promise<{ username: string }> {
    if (this.isAdminEnvConfigured()) {
      throw new Error(
        'Admin credentials are managed by environment secrets (ADMIN_USERNAME / ADMIN_PASSWORD).'
      );
    }
    const cleanUser = username.trim();
    if (cleanUser.length < 3 || cleanUser.length > 24 || !/^[a-zA-Z0-9_ .-]+$/.test(cleanUser)) {
      throw new Error('Admin username must be 3-24 characters (letters, numbers, spaces, _, ., -).');
    }
    const ownerName = (await this.getOwnerUsername())?.toLowerCase();
    if (ownerName && cleanUser.toLowerCase() === ownerName) {
      throw new Error('Admin username cannot match the Owner username.');
    }
    if (password.length < 8) {
      throw new Error('Admin password must be at least 8 characters.');
    }
    const { hash, salt } = hashPassword(password);

    if (this.databaseUrl) {
      await this.ensureReady();
      await this.getPool().query(
        `INSERT INTO staff_accounts (role, username, password_hash, salt, updated_at)
         VALUES ('admin', $1, $2, $3, NOW())
         ON CONFLICT (role) DO UPDATE
           SET username = EXCLUDED.username,
               password_hash = EXCLUDED.password_hash,
               salt = EXCLUDED.salt,
               updated_at = NOW()`,
        [cleanUser, hash, salt]
      );
      this.invalidateCache();
      return { username: cleanUser };
    }

    const cfg = await this.loadConfig(true);
    cfg.adminAccount = { username: cleanUser, passwordHash: hash, salt };
    this.saveToFile(cfg);
    this.invalidateCache();
    return { username: cleanUser };
  }

  async resetAdminPasswordByOwner(newPassword: string): Promise<void> {
    if (this.isAdminEnvConfigured()) {
      throw new Error('Admin password is managed by environment secrets (ADMIN_PASSWORD).');
    }
    const cfg = await this.loadConfig(true);
    if (!cfg.adminAccount) {
      throw new Error('No Admin account has been created yet.');
    }
    if (newPassword.length < 8) {
      throw new Error('Admin password must be at least 8 characters.');
    }
    const { hash, salt } = hashPassword(newPassword);

    if (this.databaseUrl) {
      await this.getPool().query(
        `UPDATE staff_accounts SET password_hash = $1, salt = $2, updated_at = NOW() WHERE role = 'admin'`,
        [hash, salt]
      );
      this.invalidateCache();
      return;
    }

    cfg.adminAccount = { ...cfg.adminAccount, passwordHash: hash, salt };
    this.saveToFile(cfg);
    this.invalidateCache();
  }

  async changeAdminUsernameByOwner(newUsername: string): Promise<{ username: string }> {
    if (this.isAdminEnvConfigured()) {
      throw new Error('Admin username is managed by environment secrets (ADMIN_USERNAME).');
    }
    const cfg = await this.loadConfig(true);
    if (!cfg.adminAccount) {
      throw new Error('No Admin account has been created yet. Set username and password first.');
    }
    const cleanUser = newUsername.trim();
    if (cleanUser.length < 3 || cleanUser.length > 24 || !/^[a-zA-Z0-9_ .-]+$/.test(cleanUser)) {
      throw new Error('Admin username must be 3-24 characters (letters, numbers, spaces, _, ., -).');
    }
    const ownerName = (await this.getOwnerUsername())?.toLowerCase();
    if (ownerName && cleanUser.toLowerCase() === ownerName) {
      throw new Error('Admin username cannot match the Owner username.');
    }

    if (this.databaseUrl) {
      await this.getPool().query(
        `UPDATE staff_accounts SET username = $1, updated_at = NOW() WHERE role = 'admin'`,
        [cleanUser]
      );
      this.invalidateCache();
      return { username: cleanUser };
    }

    cfg.adminAccount = { ...cfg.adminAccount, username: cleanUser };
    this.saveToFile(cfg);
    this.invalidateCache();
    return { username: cleanUser };
  }

  async verifyAdminCredentials(username: string, password: string): Promise<string | null> {
    const cleanUser = username.trim();
    const adminEnv = this.getAdminEnvPair();
    if (adminEnv) {
      if (cleanUser.toLowerCase() !== adminEnv.username.toLowerCase()) return null;
      const a = Buffer.from(password);
      const b = Buffer.from(adminEnv.password);
      if (a.length !== b.length) return null;
      return crypto.timingSafeEqual(a, b) ? adminEnv.username : null;
    }
    const cfg = await this.loadConfig(true);
    const stored = cfg.adminAccount;
    if (!stored) return null;
    if (cleanUser.toLowerCase() !== stored.username.toLowerCase()) return null;
    return verifyPassword(password, stored.passwordHash, stored.salt) ? stored.username : null;
  }

  async changeAdminPasswordByAdmin(currentPassword: string, newPassword: string): Promise<void> {
    const cfg = await this.loadConfig(true);
    if (!cfg.adminCanChangePassword) {
      throw new Error('The Owner has not enabled self-service Admin password changes.');
    }
    if (this.isAdminEnvConfigured()) {
      throw new Error('Admin password is managed by environment secrets.');
    }
    const stored = cfg.adminAccount;
    if (!stored) {
      throw new Error('Admin account is not configured.');
    }
    if (!verifyPassword(currentPassword, stored.passwordHash, stored.salt)) {
      throw new Error('Current Admin password is incorrect.');
    }
    if (newPassword.length < 8) {
      throw new Error('New password must be at least 8 characters.');
    }
    const { hash, salt } = hashPassword(newPassword);

    if (this.databaseUrl) {
      await this.getPool().query(
        `UPDATE staff_accounts SET password_hash = $1, salt = $2, updated_at = NOW() WHERE role = 'admin'`,
        [hash, salt]
      );
      this.invalidateCache();
      return;
    }

    cfg.adminAccount = { ...stored, passwordHash: hash, salt };
    this.saveToFile(cfg);
    this.invalidateCache();
  }

  /**
   * Safe one-time migration helper: imports settings and accounts from local config JSON into Postgres
   * without overwriting existing staff accounts unless overwrite=true.
   */
  async importLocalJsonIntoPostgres(
    sourcePath = this.filePath,
    options?: { overwrite?: boolean }
  ): Promise<{ importedSettings: boolean; importedOwner: boolean; importedAdmin: boolean }> {
    if (!this.databaseUrl) {
      throw new Error('DATABASE_URL is required to migrate into PostgreSQL.');
    }
    if (!fs.existsSync(sourcePath)) {
      await this.ensureReady();
      return { importedSettings: false, importedOwner: false, importedAdmin: false };
    }
    const raw = fs.readFileSync(sourcePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistentPlatformConfig>;
    await this.ensureReady();
    const pool = this.getPool();
    const client = await pool.connect();

    const mergedAvail = {
      ...DEFAULT_GAME_AVAILABILITY,
      ...(parsed.gameAvailability || {}),
    };

    let importedOwner = false;
    let importedAdmin = false;

    const upsertSql = options?.overwrite
      ? `INSERT INTO staff_accounts (role, username, password_hash, salt, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (role) DO UPDATE
           SET username = EXCLUDED.username,
               password_hash = EXCLUDED.password_hash,
               salt = EXCLUDED.salt,
               updated_at = NOW()`
      : `INSERT INTO staff_accounts (role, username, password_hash, salt)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (role) DO NOTHING`;

    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE platform_settings
         SET global_player_limit = $1,
             maintenance_mode = $2,
             allow_private_rooms = $3,
             announcement_banner = $4,
             admin_can_change_password = $5,
             game_availability = $6::jsonb,
             updated_at = NOW()
         WHERE id = 1`,
        [
          Number(parsed.globalPlayerLimit ?? 12),
          Boolean(parsed.maintenanceMode ?? false),
          Boolean(parsed.allowPrivateRooms ?? true),
          String(parsed.announcementBanner ?? '').slice(0, 200),
          Boolean(parsed.adminCanChangePassword ?? false),
          JSON.stringify(mergedAvail),
        ]
      );

      if (parsed.ownerAccount?.username && parsed.ownerAccount.passwordHash && parsed.ownerAccount.salt) {
        const r = await client.query(upsertSql, [
          'owner',
          parsed.ownerAccount.username,
          parsed.ownerAccount.passwordHash,
          parsed.ownerAccount.salt,
        ]);
        importedOwner = (r.rowCount || 0) > 0;
      }

      if (parsed.adminAccount?.username && parsed.adminAccount.passwordHash && parsed.adminAccount.salt) {
        const r = await client.query(upsertSql, [
          'admin',
          parsed.adminAccount.username,
          parsed.adminAccount.passwordHash,
          parsed.adminAccount.salt,
        ]);
        importedAdmin = (r.rowCount || 0) > 0;
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    this.invalidateCache();
    return { importedSettings: true, importedOwner, importedAdmin };
  }
}

export const configStore = new ConfigStore();
