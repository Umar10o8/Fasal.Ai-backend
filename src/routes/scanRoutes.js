import { Router } from 'express'
import { requireSession } from '../middleware/requireSession.js'
import {
  detectDisease,
  detectPests,
  listDiseaseHistory,
  listPestHistory,
  photoUpload,
} from '../controllers/scanController.js'

// The session is checked before the upload is read, so an anonymous request never costs a model run.

/** /api/disease: rice leaf disease detection. */
export const diseaseRoutes = Router()
diseaseRoutes.use(requireSession)
diseaseRoutes.post('/detect', photoUpload, detectDisease)
diseaseRoutes.get('/history', listDiseaseHistory)

/** /api/pests: rice pest identification. */
export const pestRoutes = Router()
pestRoutes.use(requireSession)
pestRoutes.post('/detect', photoUpload, detectPests)
pestRoutes.get('/history', listPestHistory)
