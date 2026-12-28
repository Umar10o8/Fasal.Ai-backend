import { Router } from 'express'
import { requireSession } from '../middleware/requireSession.js'
import { getPlaces, getWeather } from '../controllers/weatherController.js'

const router = Router()

router.use(requireSession)

// GET /api/weather?city=Lahore → current conditions, 7-day forecast, spray advice and alerts.
router.get('/', getWeather)

// GET /api/weather/places?q=gul → up to 6 places in Pakistan to choose from; each `label` works as `city` above.
router.get('/places', getPlaces)

export default router
