import { env } from '../config/env.js'

/*
 * The hosted model APIs (two Hugging Face Spaces): one serves the rice disease and
 * fertilizer models, the other the pest model. They take an X-API-KEY header and answer
 * in their own shape; the functions here turn each answer into the shape the rest of
 * this API already uses (the one the fasal-ai-ml service gives), so the routes, the
 * saved history and the web app stay the same whichever service is behind them.
 *
 * Used when AI_API_KEY and the Space's URL are set; otherwise the ML service URLs are used.
 */

const clamp01 = (value) => Math.min(1, Math.max(0, value))
/** A percentage (0..100) as a probability (0..1), or null when it is not a number. */
const fraction = (percentage) => (Number.isFinite(percentage) ? clamp01(percentage / 100) : null)

export const spaces = {
  /** Base URL of the Space for a model, or '' when the hosted APIs are not configured for it. */
  urlFor(kind) {
    if (!env.aiApiKey) return ''
    return kind === 'pest' ? env.pestApiUrl : env.diseaseFertApiUrl
  },
  headers: () => ({ 'X-API-KEY': env.aiApiKey }),
}

/** Disease Space answer → { predicted_disease, confidence, top3: [{ disease, probability }] }. */
export function fromSpaceDisease(body) {
  if (!body || typeof body !== 'object') return null
  return {
    predicted_disease: body.predicted_disease,
    confidence: fraction(body.confidence_percentage),
    top3: (Array.isArray(body.top_3_predictions) ? body.top_3_predictions : []).map((o) => ({
      disease: o?.disease,
      probability: fraction(o?.confidence_percentage),
    })),
  }
}

/** Fertilizer Space answer → { recommended_fertilizer, top3: [{ fertilizer, probability }], application_tip }. */
export function fromSpaceFertilizer(body) {
  if (!body || typeof body !== 'object') return null
  const top3 = (Array.isArray(body.top_3_recommendations) ? body.top_3_recommendations : [])
    .map((o) => ({ fertilizer: o?.fertilizer, probability: fraction(o?.confidence_percentage) }))
    .filter((o) => typeof o.fertilizer === 'string' && o.probability !== null)
    .slice(0, 3)
  if (typeof body.recommended_fertilizer !== 'string') return null
  // The Space may answer without the list; the recommended one then stands alone.
  if (top3.length === 0) {
    const probability = fraction(body.confidence_percentage)
    if (probability === null) return null
    top3.push({ fertilizer: body.recommended_fertilizer, probability })
  }
  return {
    recommended_fertilizer: body.recommended_fertilizer,
    top3,
    application_tip: typeof body.application_tip === 'string' ? body.application_tip : null,
  }
}

/** Pest Space answer → { detections: [{ pest, confidence, box }], image: { width, height } }. */
export function fromSpacePest(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.detections)) return null
  return {
    detections: body.detections.map((d) => ({
      // The scientific name is the class name the app's pest notes are keyed by.
      pest: d?.scientific_name,
      confidence: fraction(d?.confidence_percentage),
      box: Array.isArray(d?.bbox_normalized) ? d.bbox_normalized.map((n) => (Number.isFinite(n) ? clamp01(n) : n)) : null,
    })),
    image: body.image_dimensions ?? null,
  }
}
