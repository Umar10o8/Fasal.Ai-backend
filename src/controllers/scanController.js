import multer from 'multer'
import { env } from '../config/env.js'
import { prisma } from '../lib/prisma.js'
import { ownedFieldId } from '../lib/fieldLink.js'
import { fromSpaceDisease, fromSpacePest, spaces } from '../lib/hfSpaces.js'
import { likelyLeaf } from '../lib/leafCheck.js'

/*
 * Photo scans: rice leaf disease and rice pest detection. The photo goes to the hosted
 * model API (lib/hfSpaces.js) when that is configured, otherwise to the Python ML service
 * (VISION_ML_SERVICE_URL). Its answer is relayed; the result, not the photo, is kept for
 * the user's history.
 */

// Under Vercel's 4.5 MB request limit. The web app shrinks photos well below this before sending.
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
// The pest model takes several seconds per photo on a CPU, and a sleeping host has to wake first.
const ML_TIMEOUT_MS = 60_000

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  fileFilter: (_req, file, done) => {
    if (PHOTO_TYPES.includes(file.mimetype)) return done(null, true)
    const err = new Error('Send a JPEG, PNG or WebP photo')
    err.statusCode = 400
    done(err)
  },
})

/** Reads one photo from the multipart field `image` into req.file, or answers 400/413. */
export function photoUpload(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE'
      return res.status(tooLarge ? 413 : 400).json({
        success: false,
        message: tooLarge ? 'The photo is too large (4 MB at most)' : err.statusCode === 400 ? err.message : 'Could not read the uploaded photo',
      })
    }
    if (!req.file?.buffer?.length) {
      return res.status(400).json({ success: false, message: 'Attach a photo in the "image" field' })
    }
    next()
  })
}

const isProbability = (value) => Number.isFinite(value) && value >= 0 && value <= 1

/** The disease model's answer, checked: { predicted_disease, confidence, top3 } or null if it is not usable. */
export function parseDiseaseResult(body) {
  if (!body || typeof body.predicted_disease !== 'string' || !isProbability(body.confidence)) return null
  const top3 = (Array.isArray(body.top3) ? body.top3 : [])
    .filter((o) => typeof o?.disease === 'string' && isProbability(o.probability))
    .slice(0, 3)
    .map((o) => ({ disease: o.disease, probability: o.probability }))
  // False when the model service's picture check says this is probably not a leaf at all.
  // Older model services do not send it; then nothing is flagged.
  const likely_leaf = body.leaf_check?.likely_leaf !== false
  return { predicted_disease: body.predicted_disease, confidence: body.confidence, top3, likely_leaf }
}

/** The pest model's answer, checked: { count, detections, summary, image } or null if it is not usable. */
export function parsePestResult(body) {
  if (!body || !Array.isArray(body.detections)) return null
  const detections = body.detections
    .filter(
      (d) =>
        typeof d?.pest === 'string' &&
        isProbability(d.confidence) &&
        Array.isArray(d.box) &&
        d.box.length === 4 &&
        d.box.every(isProbability),
    )
    .map((d) => ({ pest: d.pest, confidence: d.confidence, box: d.box }))

  // Counted here from the checked detections, so the totals always match the boxes.
  const byPest = new Map()
  for (const d of detections) {
    const row = byPest.get(d.pest) ?? { pest: d.pest, count: 0, max_confidence: 0 }
    row.count += 1
    row.max_confidence = Math.max(row.max_confidence, d.confidence)
    byPest.set(d.pest, row)
  }
  const summary = [...byPest.values()].sort((a, b) => b.count - a.count || b.max_confidence - a.max_confidence)

  const { width, height } = body.image ?? {}
  return {
    count: detections.length,
    detections,
    summary,
    image: Number.isFinite(width) && Number.isFinite(height) ? { width, height } : null,
  }
}

/** Status and message for an ML service answer that is not a success. */
export function mlFailure(status, detail, what) {
  // The service is up but this model is not loaded on it.
  if (status === 503) return { status: 503, message: `${what} is unavailable right now. Please try again shortly.` }
  // Our own key was refused by the hosted model API: not the user's fault, and not theirs to see.
  if (status === 401 || status === 403) return { status: 502, message: `${what} failed to respond` }
  // The photo was the problem (not an image, too large): the user's to fix.
  if ([400, 413, 415, 422].includes(status)) {
    return { status: 400, message: typeof detail === 'string' ? detail : 'The photo could not be read. Try another one.' }
  }
  return { status: 502, message: `${what} failed to respond` }
}

/**
 * Sends the photo to the model. `space` ({ kind, path, map }) is used when the hosted API
 * for that model is configured; its answer is mapped to the ML service's shape.
 * Resolves to { ok, status, body } or throws when the model cannot be reached.
 */
async function askModel(path, file, space) {
  const spaceUrl = spaces.urlFor(space.kind)
  const form = new FormData()
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), 'photo.jpg')
  const response = await fetch(spaceUrl ? `${spaceUrl}${space.path}` : `${env.visionMlServiceUrl}${path}`, {
    method: 'POST',
    headers: spaceUrl ? spaces.headers() : undefined,
    body: form,
    signal: AbortSignal.timeout(ML_TIMEOUT_MS),
  })
  const body = await response.json().catch(() => null)
  return { ok: response.ok, status: response.status, body: spaceUrl && response.ok ? space.map(body) : body }
}

/** One handler for both scans: ask the model, check the answer, save it, relay it. */
function scanHandler({ tag, what, path, space, parse, after, save }) {
  return async function scan(req, res, next) {
    let answer
    try {
      answer = await askModel(path, req.file, space)
    } catch (err) {
      console.error(`[${tag}] ML service unreachable:`, err.message)
      return res.status(503).json({ success: false, message: `${what} is unavailable right now. Please try again shortly.` })
    }

    try {
      if (!answer.ok) {
        if (answer.status === 401 || answer.status === 403) console.error(`[${tag}] the model API refused our key (${answer.status})`)
        const failure = mlFailure(answer.status, answer.body?.detail, what)
        return res.status(failure.status).json({ success: false, message: failure.message })
      }
      const result = parse(answer.body)
      if (!result) return res.status(502).json({ success: false, message: `${what} gave an answer we could not read` })
      if (after) Object.assign(result, await after(req.file, answer.body))

      // A failed save never costs the user the answer.
      // Multipart text field `fieldId`: the saved field this photo is from, optional.
      const fieldId = await ownedFieldId(req.user.id, req.body?.fieldId)
      const historyId = await save(req.user.id, result, fieldId).catch((err) => {
        console.error(`[${tag}] could not save scan:`, err.message)
        return null
      })
      res.json({ success: true, data: { ...result, historyId } })
    } catch (err) {
      next(err)
    }
  }
}

/** POST /api/disease/detect (multipart, field `image`) → { predicted_disease, confidence, top3, likely_leaf, historyId }. */
export const detectDisease = scanHandler({
  tag: 'disease',
  what: 'Disease detection',
  path: '/predict/disease',
  space: { kind: 'disease', path: '/api/v1/disease/predict', map: fromSpaceDisease },
  parse: parseDiseaseResult,
  // The hosted model has no "not a leaf" check of its own, so the photo is measured here.
  after: async (file, body) => (body.leaf_check ? {} : { likely_leaf: await likelyLeaf(file.buffer) }),
  save: async (userId, result, fieldId) => {
    const record = await prisma.diseaseScan.create({
      data: { userId, fieldId, predicted: result.predicted_disease, confidence: result.confidence, top3: result.top3 },
      select: { id: true },
    })
    return record.id
  },
})

/** POST /api/pests/detect (multipart, field `image`) → { count, detections, summary, image, historyId }. */
export const detectPests = scanHandler({
  tag: 'pests',
  what: 'Pest identification',
  path: '/predict/pest',
  space: { kind: 'pest', path: '/api/v1/pest/detect?conf=0.25&include_annotated_image=false', map: fromSpacePest },
  parse: parsePestResult,
  save: async (userId, result, fieldId) => {
    const record = await prisma.pestScan.create({
      data: { userId, fieldId, count: result.count, topPest: result.summary[0]?.pest ?? null, summary: result.summary },
      select: { id: true },
    })
    return record.id
  },
})

const historyLimit = (query) => Math.min(Math.max(Number.parseInt(query.limit, 10) || 8, 1), 50)

/** GET /api/disease/history?limit=8 → the user's latest leaf scans, newest first. */
export async function listDiseaseHistory(req, res, next) {
  try {
    const records = await prisma.diseaseScan.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: historyLimit(req.query),
      select: { id: true, predicted: true, confidence: true, createdAt: true },
    })
    res.json({ success: true, data: records })
  } catch (err) {
    next(err)
  }
}

/** GET /api/pests/history?limit=8 → the user's latest pest scans, newest first. */
export async function listPestHistory(req, res, next) {
  try {
    const records = await prisma.pestScan.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: historyLimit(req.query),
      select: { id: true, count: true, topPest: true, summary: true, createdAt: true },
    })
    res.json({ success: true, data: records })
  } catch (err) {
    next(err)
  }
}
