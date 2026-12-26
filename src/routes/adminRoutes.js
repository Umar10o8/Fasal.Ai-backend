import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { requireSession } from '../middleware/requireSession.js'
import { requireAdmin } from '../middleware/requireAdmin.js'
import { validateMarketRate } from '../lib/profit.js'
import { listMarketRates } from './profitRoutes.js'

const ADVICE_FIELDS = { disease: ['signs', 'action', 'prevention'], pest: ['signs', 'chemical', 'ipm'] }
const LANGS = ['en', 'ur', 'sd']
const MAX_TEXT = 1500
const MAX_KEY = 80

/**
 * Checks a PUT /api/admin/advice body. Returns { value: { kind, key, lang, field, text } }
 * (text '' means "go back to the built-in text") or { error }.
 */
export function validateAdvice(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Request body must be a JSON object' }
  const { kind, key, lang, field, text } = body
  if (!Object.hasOwn(ADVICE_FIELDS, kind)) return { error: 'kind must be disease or pest' }
  if (typeof key !== 'string' || !key.trim() || key.length > MAX_KEY) return { error: 'key must be a class name' }
  if (!LANGS.includes(lang)) return { error: 'lang must be en, ur or sd' }
  if (!ADVICE_FIELDS[kind].includes(field)) return { error: `field must be one of: ${ADVICE_FIELDS[kind].join(', ')}` }
  if (typeof text !== 'string') return { error: 'text must be a string' }
  const trimmed = text.trim()
  if (trimmed.length > MAX_TEXT) return { error: `text must be ${MAX_TEXT} characters or fewer` }
  return { value: { kind, key: key.trim(), lang, field, text: trimmed } }
}

const ADVICE_SELECT = { kind: true, key: true, lang: true, field: true, text: true, updatedAt: true }
const listAdvice = () => prisma.adviceOverride.findMany({ select: ADVICE_SELECT, orderBy: [{ kind: 'asc' }, { key: 'asc' }] })

/** GET /api/advice → every correction, for any signed-in user (the app merges them into its advice). */
export const adviceRoutes = Router()
adviceRoutes.use(requireSession)
adviceRoutes.get('/', async (_req, res, next) => {
  try {
    res.json({ success: true, data: { overrides: await listAdvice() } })
  } catch (err) {
    next(err)
  }
})

const adminRoutes = Router()
adminRoutes.use(requireSession, requireAdmin)

const DAY_MS = 24 * 60 * 60 * 1000
const top = (rows, name) =>
  rows
    .filter((row) => row[name])
    .map((row) => ({ name: row[name], count: row._count._all }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

// GET /api/admin/summary → usage numbers across all users. Counts only: no names or addresses.
adminRoutes.get('/summary', async (_req, res, next) => {
  try {
    const since = new Date(Date.now() - 30 * DAY_MS)
    const recent = { createdAt: { gte: since } }
    const [
      users, verified, newUsers, fields,
      recommendations, recentRecommendations, diseaseScans, recentDiseaseScans, pestScans, recentPestScans,
      emailAlerts, byFertilizer, byDisease, byPest, overrides,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { emailVerified: true } }),
      prisma.user.count({ where: recent }),
      prisma.fieldRecord.count(),
      prisma.fertilizerRecommendation.count(),
      prisma.fertilizerRecommendation.count({ where: recent }),
      prisma.diseaseScan.count(),
      prisma.diseaseScan.count({ where: recent }),
      prisma.pestScan.count(),
      prisma.pestScan.count({ where: recent }),
      prisma.userProfile.count({ where: { emailAlerts: true } }),
      prisma.fertilizerRecommendation.groupBy({ by: ['recommended'], _count: { _all: true } }),
      prisma.diseaseScan.groupBy({ by: ['predicted'], _count: { _all: true } }),
      prisma.pestScan.groupBy({ by: ['topPest'], _count: { _all: true } }),
      prisma.adviceOverride.count(),
    ])
    res.json({
      success: true,
      data: {
        users: { total: users, verified, last30Days: newUsers, emailAlerts },
        fields,
        recommendations: { total: recommendations, last30Days: recentRecommendations, top: top(byFertilizer, 'recommended') },
        diseaseScans: { total: diseaseScans, last30Days: recentDiseaseScans, top: top(byDisease, 'predicted') },
        pestScans: { total: pestScans, last30Days: recentPestScans, top: top(byPest, 'topPest') },
        adviceOverrides: overrides,
      },
    })
  } catch (err) {
    next(err)
  }
})

// PUT /api/admin/advice → saves one correction; an empty text removes it. Answers with the full list.
adminRoutes.put('/advice', async (req, res, next) => {
  try {
    const { value, error } = validateAdvice(req.body)
    if (error) return res.status(400).json({ success: false, message: error })
    const { text, ...where } = value
    if (text) {
      await prisma.adviceOverride.upsert({
        where: { kind_key_lang_field: where },
        create: { ...where, text, updatedById: req.user.id },
        update: { text, updatedById: req.user.id },
      })
    } else {
      await prisma.adviceOverride.deleteMany({ where })
    }
    res.json({ success: true, data: { overrides: await listAdvice() } })
  } catch (err) {
    next(err)
  }
})

// PUT /api/admin/market-rates → sets (or, with an empty price, removes) a crop's reference rate.
adminRoutes.put('/market-rates', async (req, res, next) => {
  try {
    const { value, error } = validateMarketRate(req.body)
    if (error) return res.status(400).json({ success: false, message: error })
    if (value.pricePerMaund === null) {
      await prisma.marketRate.deleteMany({ where: { crop: value.crop } })
    } else {
      await prisma.marketRate.upsert({
        where: { crop: value.crop },
        create: { crop: value.crop, pricePerMaund: value.pricePerMaund, updatedById: req.user.id },
        update: { pricePerMaund: value.pricePerMaund, updatedById: req.user.id },
      })
    }
    res.json({ success: true, data: { rates: await listMarketRates() } })
  } catch (err) {
    next(err)
  }
})

export default adminRoutes
