import dotenv from 'dotenv'

dotenv.config()

const parseOrigins = (value) =>
  (value || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
    .map((origin) => {
      // FRONTEND_URL must be a full origin (scheme + host). Bare hosts break CORS matching.
      if (/^https?:\/\//i.test(origin)) return origin
      if (origin.includes('localhost') || origin.startsWith('127.')) {
        return `http://${origin}`
      }
      return `https://${origin}`
    })

const frontendOrigins = parseOrigins(process.env.FRONTEND_URL)
const defaultDevOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173']

/**
 * The page origin inside the Android app (Capacitor serves the bundled site from here).
 * The app signs in with a bearer token, not a cookie; see lib/auth.js.
 */
const nativeAppOrigins = ['https://localhost']

/** Exact origins always allowed for CORS / Better Auth */
export const env = {
  nativeAppOrigins,
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  betterAuthSecret: process.env.BETTER_AUTH_SECRET,
  betterAuthUrl: process.env.BETTER_AUTH_URL,
  resendApiKey: process.env.RESEND_API_KEY,
  resendFromEmail: process.env.RESEND_FROM_EMAIL || 'FasalAI <onboarding@resend.dev>',
  /** When true, API routes answer 403 EMAIL_NOT_VERIFIED until the user enters their emailed code. */
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  frontendUrl: frontendOrigins[0] || defaultDevOrigins[0],
  /** Verified addresses allowed into /api/admin/* (comma-separated, lower-cased here). */
  adminEmails: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
  /** Shared secret for /api/cron/* (scheduled jobs). Unset, those routes answer 503. */
  cronSecret: process.env.CRON_SECRET || '',
  /** Internal Python ML service (fasal.ai-ml); never called by the frontend directly. */
  fertilizerMlServiceUrl: (process.env.FERTILIZER_ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
  /**
   * The ML service that holds the disease and pest models. They need far more memory
   * than the fertilizer model, so they may run on a different host; unset, the same one is used.
   */
  visionMlServiceUrl: (
    process.env.VISION_ML_SERVICE_URL ||
    process.env.FERTILIZER_ML_SERVICE_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/$/, ''),
  /**
   * Hosted model APIs (Hugging Face Spaces). With AI_API_KEY and a URL set, that model is
   * asked there instead of at the ML service URLs above. The key never leaves this server.
   */
  diseaseFertApiUrl: (process.env.DISEASE_FERT_API_URL || '').replace(/\/$/, ''),
  pestApiUrl: (process.env.PEST_API_URL || '').replace(/\/$/, ''),
  aiApiKey: process.env.AI_API_KEY || '',
  /**
   * Limits of the "may not be a rice leaf" check on disease photos (lib/leafCheck.js).
   * Raise them to warn more often, lower them to warn less.
   */
  leafCheck: {
    minPlantFraction: Number(process.env.LEAF_MIN_PLANT_FRACTION) || 0.2,
    minTexture: Number(process.env.LEAF_MIN_TEXTURE) || 3,
  },
  frontendOrigins: [...new Set([
    ...frontendOrigins,
    ...defaultDevOrigins,
    // Known production frontends (also set FRONTEND_URL on Railway)
    'https://fasal-ai-lemon.vercel.app',
    'https://fasal-ai-one.vercel.app',
  ])],
  /** Local dev on any port. Other deployments (e.g. Vercel previews) go in FRONTEND_URL. */
  trustedOriginPatterns: [
    'http://localhost:*',
    'http://127.0.0.1:*',
  ],
}

export const isAllowedOrigin = (origin) => {
  if (!origin) return true
  if (env.frontendOrigins.includes(origin)) return true
  if (env.nativeAppOrigins.includes(origin)) return true

  try {
    const { hostname, protocol } = new URL(origin)
    if (protocol !== 'http:' && protocol !== 'https:') return false
    // Any other site, including other *.vercel.app projects, must be listed in FRONTEND_URL:
    // these requests carry the user's session cookie.
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return true
  } catch {
    return false
  }

  return false
}

const REQUIRED = [
  'DATABASE_URL',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
]

export const assertRequiredEnv = () => {
  const missing = REQUIRED.filter((key) => !process.env[key])

  if (missing.length === 0) return

  console.error(
    `[env] Missing required environment variables:\n` +
      missing.map((key) => `  - ${key}`).join('\n') +
      `\n\nSet these in your host's Environment Variables panel (not only in local .env).`
  )
  process.exit(1)
}
