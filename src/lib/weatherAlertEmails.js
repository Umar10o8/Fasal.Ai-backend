import { prisma } from './prisma.js'
import { sendWeatherAlertEmail } from './email.js'
import { getWeatherFor } from '../controllers/weatherController.js'

// Only these are worth an email. High humidity is common and "clear" is not a warning.
const EMAIL_ALERT_IDS = ['heat', 'frost', 'rain', 'wind']
/** At most one email per user in this time, whatever the forecast does. */
export const MIN_HOURS_BETWEEN_EMAILS = 20
/** One run handles this many users, so a scheduled call always finishes in time. */
const RUN_LIMIT = 200

/** The alerts from a forecast (weatherAlerts in weatherController) that justify an email. */
export function alertsWorthEmailing(alerts) {
  return (alerts ?? []).filter((alert) => EMAIL_ALERT_IDS.includes(alert.id))
}

/** Identifies a set of warnings: the same risks starting on the same days give the same key. */
export function alertKey(alerts) {
  return alerts
    .map((alert) => `${alert.id}@${alert.date ?? ''}`)
    .sort()
    .join('|')
}

/**
 * Whether to email this profile now: there is something to warn about, it is not the
 * warning already sent, and the last email was long enough ago.
 */
export function shouldEmail(profile, alerts, now = new Date()) {
  if (alerts.length === 0) return false
  if (profile.lastAlertKey === alertKey(alerts)) return false
  if (profile.lastAlertEmailAt) {
    const hours = (now.getTime() - new Date(profile.lastAlertEmailAt).getTime()) / 3_600_000
    if (hours < MIN_HOURS_BETWEEN_EMAILS) return false
  }
  return true
}

/**
 * Checks the forecast for every user who asked for weather emails and sends the new
 * warnings. The place is the district saved in Settings. Only verified addresses are
 * emailed. Resolves to counts: { checked, sent, quiet, noPlace, failed }.
 */
export async function runWeatherAlertEmails({ now = new Date() } = {}) {
  const profiles = await prisma.userProfile.findMany({
    where: { emailAlerts: true, user: { emailVerified: true } },
    select: {
      id: true,
      district: true,
      lastAlertEmailAt: true,
      lastAlertKey: true,
      language: true,
      user: { select: { email: true, firstName: true } },
    },
    orderBy: { lastAlertEmailAt: { sort: 'asc', nulls: 'first' } },
    take: RUN_LIMIT,
  })

  const counts = { checked: profiles.length, sent: 0, quiet: 0, noPlace: 0, failed: 0 }
  const forecasts = new Map() // district (lower case) → forecast, or null when it could not be loaded

  for (const profile of profiles) {
    const district = profile.district?.trim()
    if (!district) {
      counts.noPlace += 1
      continue
    }
    const key = district.toLowerCase()
    if (!forecasts.has(key)) {
      forecasts.set(key, await getWeatherFor(district).catch(() => null))
    }
    const weather = forecasts.get(key)
    if (!weather) {
      counts.noPlace += 1
      continue
    }

    const alerts = alertsWorthEmailing(weather.alerts)
    if (!shouldEmail(profile, alerts, now)) {
      counts.quiet += 1
      continue
    }

    const sent = await sendWeatherAlertEmail(profile.user.email, {
      firstName: profile.user.firstName,
      place: weather.location.name,
      alerts,
      lang: profile.language,
    })
    if (!sent) {
      counts.failed += 1
      continue
    }
    await prisma.userProfile.update({
      where: { id: profile.id },
      data: { lastAlertEmailAt: now, lastAlertKey: alertKey(alerts) },
    })
    counts.sent += 1
  }

  return counts
}
