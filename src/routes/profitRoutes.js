import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { requireSession } from '../middleware/requireSession.js'
import { ownedFieldId } from '../lib/fieldLink.js'
import { calculateProfit, validateProfitInput } from '../lib/profit.js'

const router = Router()
router.use(requireSession)

export const RATE_SELECT = { crop: true, pricePerMaund: true, updatedAt: true }
export const listMarketRates = () => prisma.marketRate.findMany({ select: RATE_SELECT, orderBy: { crop: 'asc' } })

// GET /api/profit/rates → reference market rates (rupees per maund) kept by an admin.
router.get('/rates', async (_req, res, next) => {
  try {
    res.json({ success: true, data: { rates: await listMarketRates() } })
  } catch (err) {
    next(err)
  }
})

/**
 * POST /api/profit → works out the profit of a harvest and saves it.
 * Body: { crop, yieldAmount, yieldUnit, areaAcres?, costs{}, transport{}, marketRate,
 * farmGateRate?, marginPercent?, fieldId? }. Answers { input, result, historyId }.
 */
router.post('/', async (req, res, next) => {
  try {
    const { value: input, error } = validateProfitInput(req.body)
    if (error) return res.status(400).json({ success: false, message: error })
    const result = calculateProfit(input)

    // A failed save never costs the user the answer.
    const fieldId = await ownedFieldId(req.user.id, req.body.fieldId)
    const historyId = await prisma.profitEstimate
      .create({
        data: {
          userId: req.user.id,
          fieldId,
          crop: input.crop,
          yieldMaunds: result.yieldMaunds,
          totalCost: result.totalCost,
          marketRate: input.marketRate,
          profit: result.bestProfit,
          input,
          result,
        },
        select: { id: true },
      })
      .then((record) => record.id)
      .catch((err) => {
        console.error('[profit] could not save estimate:', err.message)
        return null
      })

    res.json({ success: true, data: { input, result, historyId } })
  } catch (err) {
    next(err)
  }
})

// GET /api/profit/history → the user's saved estimates, newest first.
router.get('/history', async (req, res, next) => {
  try {
    const history = await prisma.profitEstimate.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, crop: true, yieldMaunds: true, totalCost: true, marketRate: true, profit: true, fieldId: true, createdAt: true },
    })
    res.json({ success: true, data: { history } })
  } catch (err) {
    next(err)
  }
})

export default router
