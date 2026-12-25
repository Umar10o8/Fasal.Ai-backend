import { Router } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'
import { runWeatherAlertEmails } from '../lib/weatherAlertEmails.js'

const router = Router()

/** True when the request carries "Authorization: Bearer <CRON_SECRET>". */
export function hasCronSecret(header, secret) {
  if (!secret || typeof header !== 'string') return false
  const given = Buffer.from(header)
  const wanted = Buffer.from(`Bearer ${secret}`)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

// Scheduled jobs. They are called by a scheduler (Vercel Cron sends the secret itself),
// never by the frontend, so they take a shared secret and no session.
router.use((req, res, next) => {
  if (!env.cronSecret) {
    return res.status(503).json({ success: false, message: 'Scheduled jobs are not configured (CRON_SECRET is not set)' })
  }
  if (!hasCronSecret(req.headers.authorization, env.cronSecret)) {
    return res.status(401).json({ success: false, message: 'Not authorized' })
  }
  next()
})

// GET or POST /api/cron/weather-alerts → emails new weather warnings to users who asked for them.
router.all('/weather-alerts', async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Use GET or POST' })
  }
  try {
    const counts = await runWeatherAlertEmails()
    res.json({ success: true, data: counts })
  } catch (err) {
    next(err)
  }
})

export default router
