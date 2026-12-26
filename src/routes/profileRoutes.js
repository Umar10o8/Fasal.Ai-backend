import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { requireSession } from '../middleware/requireSession.js'
import { isAdminEmail } from '../middleware/requireAdmin.js'

const router = Router()

const MAX_LENGTH = { firstName: 50, lastName: 50, phone: 20, district: 80, farmLocation: 150 }
const PROFILE_TEXT = ['phone', 'district', 'farmLocation']
const DEFAULTS = { phone: null, district: null, farmLocation: null, areaUnit: 'acre', weatherAlerts: true, emailAlerts: false, language: 'en' }
const LANGUAGES = ['en', 'ur', 'sd']

/**
 * Checks a PATCH /api/profile body. Returns { user, profile } holding only the
 * fields that were sent, or { error }.
 */
export function validateProfile(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object' }
  }

  const user = {}
  const profile = {}

  for (const field of ['firstName', 'lastName']) {
    if (!Object.hasOwn(body, field)) continue
    const value = typeof body[field] === 'string' ? body[field].trim() : ''
    if (!value) return { error: `${field} is required` }
    if (value.length > MAX_LENGTH[field]) return { error: `${field} must be ${MAX_LENGTH[field]} characters or fewer` }
    user[field] = value
  }

  for (const field of PROFILE_TEXT) {
    if (!Object.hasOwn(body, field)) continue
    const value = body[field]
    if (value == null) {
      profile[field] = null
      continue
    }
    if (typeof value !== 'string') return { error: `${field} must be a string` }
    const trimmed = value.trim()
    if (trimmed.length > MAX_LENGTH[field]) return { error: `${field} must be ${MAX_LENGTH[field]} characters or fewer` }
    profile[field] = trimmed || null
  }

  if (profile.phone && !/^\+?[0-9][0-9 -]{6,18}$/.test(profile.phone)) {
    return { error: 'phone must be a valid phone number' }
  }

  if (Object.hasOwn(body, 'areaUnit')) {
    if (!['acre', 'hectare'].includes(body.areaUnit)) return { error: 'areaUnit must be acre or hectare' }
    profile.areaUnit = body.areaUnit
  }

  if (Object.hasOwn(body, 'weatherAlerts')) {
    if (typeof body.weatherAlerts !== 'boolean') return { error: 'weatherAlerts must be true or false' }
    profile.weatherAlerts = body.weatherAlerts
  }

  if (Object.hasOwn(body, 'emailAlerts')) {
    if (typeof body.emailAlerts !== 'boolean') return { error: 'emailAlerts must be true or false' }
    profile.emailAlerts = body.emailAlerts
  }

  // The language the app is used in; emails are written in it.
  if (Object.hasOwn(body, 'language')) {
    if (!LANGUAGES.includes(body.language)) return { error: `language must be one of: ${LANGUAGES.join(', ')}` }
    profile.language = body.language
  }

  if (Object.keys(user).length === 0 && Object.keys(profile).length === 0) {
    return { error: 'Provide at least one field to update' }
  }

  return { user, profile }
}

function toProfile(user, profile) {
  const fallback = (user.name || '').trim().split(/\s+/)
  return {
    firstName: user.firstName || fallback[0] || '',
    lastName: user.lastName || fallback.slice(1).join(' '),
    email: user.email,
    emailVerified: user.emailVerified,
    // Shows the admin page in the app; the API checks again on every admin request.
    isAdmin: Boolean(user.emailVerified) && isAdminEmail(user.email),
    phone: profile?.phone ?? DEFAULTS.phone,
    district: profile?.district ?? DEFAULTS.district,
    farmLocation: profile?.farmLocation ?? DEFAULTS.farmLocation,
    areaUnit: profile?.areaUnit ?? DEFAULTS.areaUnit,
    weatherAlerts: profile?.weatherAlerts ?? DEFAULTS.weatherAlerts,
    emailAlerts: profile?.emailAlerts ?? DEFAULTS.emailAlerts,
    language: profile?.language ?? DEFAULTS.language,
  }
}

const USER_FIELDS = { id: true, name: true, firstName: true, lastName: true, email: true, emailVerified: true, profile: true }

router.use(requireSession)

// GET /api/profile → the signed-in user's name, contact details and farm defaults.
router.get('/', async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: USER_FIELDS })
    if (!user) return res.status(404).json({ success: false, message: 'User not found' })
    res.json({ success: true, data: { profile: toProfile(user, user.profile) } })
  } catch (err) {
    next(err)
  }
})

// PATCH /api/profile → updates the fields that were sent.
router.patch('/', async (req, res, next) => {
  try {
    const { user: userData, profile: profileData, error } = validateProfile(req.body)
    if (error) return res.status(400).json({ success: false, message: error })

    const current = await prisma.user.findUnique({ where: { id: req.user.id }, select: USER_FIELDS })
    if (!current) return res.status(404).json({ success: false, message: 'User not found' })

    if (Object.keys(userData).length > 0) {
      const before = toProfile(current, null)
      const firstName = userData.firstName ?? before.firstName
      const lastName = userData.lastName ?? before.lastName
      userData.name = `${firstName} ${lastName}`.trim()
    }

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        ...userData,
        ...(Object.keys(profileData).length > 0
          ? { profile: { upsert: { create: profileData, update: profileData } } }
          : {}),
      },
      select: USER_FIELDS,
    })

    res.json({ success: true, data: { profile: toProfile(user, user.profile) } })
  } catch (err) {
    next(err)
  }
})

export default router
