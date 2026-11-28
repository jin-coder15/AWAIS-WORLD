import crypto from 'node:crypto';

let devEphemeralSessionSecret: string | null = null;

const PLACEHOLDER_SECRET_FRAGMENTS = [
  'changeme',
  'change-me',
  'replace-me',
  'placeholder',
  'your-secret',
  'your_secret',
  'example',
  'default-secret',
];

export function isStrictProductionRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL === '1' || env.AWAIS_STRICT_PROD === '1';
}

export function sanitizeErrorMessage(message: string): string {
  return String(message || 'Internal server error.')
    .replace(/(postgres(?:ql)?:\/\/)([^:@\s]+):([^@\s]+)@/gi, '$1[redacted]:[redacted]@')
    .replace(/(rediss?:\/\/)([^:@\s]*):([^@\s]+)@/gi, '$1[redacted]:[redacted]@');
}

function isPlaceholderSecret(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return PLACEHOLDER_SECRET_FRAGMENTS.some((frag) => lower.includes(frag));
}

export function validatePostgresUrl(raw: string | undefined): string | null {
  const val = raw?.trim();
  if (!val) return 'DATABASE_URL is missing.';
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return 'DATABASE_URL must use the postgres:// or postgresql:// scheme.';
    }
    if (!parsed.hostname) {
      return 'DATABASE_URL must include a valid database host.';
    }
    return null;
  } catch {
    return 'DATABASE_URL is not a valid URL.';
  }
}

export function validateRedisUrl(raw: string | undefined): string | null {
  const val = raw?.trim();
  if (!val) return 'REDIS_URL is missing.';
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
      return 'REDIS_URL must use the redis:// or rediss:// scheme.';
    }
    if (!parsed.hostname) {
      return 'REDIS_URL must include a valid Redis host.';
    }
    return null;
  } catch {
    return 'REDIS_URL is not a valid URL.';
  }
}

export function validateAppUrl(raw: string | undefined, requireHttps = false): string | null {
  const val = raw?.trim();
  if (!val) return 'APP_URL is missing.';
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'APP_URL must start with https:// or http://.';
    }
    if (!parsed.hostname) {
      return 'APP_URL must include a valid hostname.';
    }
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (requireHttps && parsed.protocol !== 'https:' && !isLocal) {
      return 'APP_URL must use https:// in production.';
    }
    return null;
  } catch {
    return 'APP_URL is not a valid URL.';
  }
}

export function validateSecretValue(
  name: 'SESSION_SECRET' | 'CRON_SECRET',
  raw: string | undefined,
  minLength: number
): string | null {
  const val = raw?.trim();
  if (!val) return `${name} is missing.`;
  if (val.length < minLength) {
    return `${name} must be at least ${minLength} characters long.`;
  }
  if (isPlaceholderSecret(val)) {
    return `${name} cannot use a placeholder value.`;
  }
  return null;
}

export function validateProductionEnv(env: NodeJS.ProcessEnv = process.env): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  const dbErr = validatePostgresUrl(env.DATABASE_URL);
  if (dbErr) errors.push(dbErr);

  const redisErr = validateRedisUrl(env.REDIS_URL);
  if (redisErr) errors.push(redisErr);

  const sessionErr = validateSecretValue('SESSION_SECRET', env.SESSION_SECRET, 32);
  if (sessionErr) errors.push(sessionErr);

  const cronErr = validateSecretValue('CRON_SECRET', env.CRON_SECRET, 16);
  if (cronErr) errors.push(cronErr);

  const appErr = validateAppUrl(env.APP_URL, env.VERCEL === '1' || env.VERCEL_ENV === 'production');
  if (appErr) errors.push(appErr);

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  const result = validateProductionEnv(env);
  if (!result.valid) {
    throw new Error(
      `Production environment configuration error: ${result.errors.join(' ')}`
    );
  }
}

export function getSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured) {
    if (isStrictProductionRuntime(env)) {
      const err = validateSecretValue('SESSION_SECRET', configured, 32);
      if (err) throw new Error(`Production environment configuration error: ${err}`);
    }
    return configured;
  }

  if (isStrictProductionRuntime(env)) {
    throw new Error(
      'Production environment configuration error: SESSION_SECRET is missing (minimum 32 characters).'
    );
  }

  if (!devEphemeralSessionSecret) {
    devEphemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return devEphemeralSessionSecret;
}
