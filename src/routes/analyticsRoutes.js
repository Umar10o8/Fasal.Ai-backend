import { Router } from 'express'
import { requireSession } from '../middleware/requireSession.js'
import { getAnalyticsSummary } from '../controllers/analyticsController.js'

const router = Router()

router.use(requireSession)

// GET /api/analytics/summary → recommendation totals and charts, leaf and pest scan totals, weekly activity, latest 5.
router.get('/summary', getAnalyticsSummary)

export default router
