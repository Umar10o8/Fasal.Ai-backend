import test from 'node:test'
import assert from 'node:assert/strict'

// Importing the routes builds the Better Auth and Prisma clients, which only need these to exist.
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
process.env.BETTER_AUTH_SECRET ??= 'test-secret-test-secret-test-secret'
process.env.BETTER_AUTH_URL ??= 'http://localhost:5000'

const { validateField } = await import('../src/routes/fieldRoutes.js')
const { validateProfile } = await import('../src/routes/profileRoutes.js')
const { validateFertilizerInput } = await import('../src/controllers/fertilizerController.js')
const { resendWaitSeconds, generateOTP, OTP_TTL_MS } = await import('../src/routes/otpRoutes.js')
const { isAllowedOrigin } = await import('../src/config/env.js')

const FERTILIZER_INPUT = {
  Soil_pH: 6.2, Soil_Moisture: 45, Organic_Carbon: 0.8, Electrical_Conductivity: 1.1,
  Nitrogen_Level: 55, Phosphorus_Level: 30, Potassium_Level: 40,
  Temperature: 28.5, Humidity: 78, Rainfall: 1500,
  Fertilizer_Used_Last_Season: 150, Yield_Last_Season: 4.2,
  Soil_Type: 'Clay', Crop_Type: 'Rice', Crop_Growth_Stage: 'Vegetative', Season: 'Kharif',
  Irrigation_Type: 'Canal', Previous_Crop: 'Wheat', Region: 'South',
}

test('field: a full valid field is accepted and trimmed', () => {
  const { data, error } = validateField({
    name: '  North plot ', crop: 'Wheat', area: 2.5, areaUnit: 'hectare',
    location: ' Multan ', season: '', plantingDate: '2026-11-01',
  })
  assert.equal(error, undefined)
  assert.equal(data.name, 'North plot')
  assert.equal(data.location, 'Multan')
  assert.equal(data.season, null)
  assert.equal(data.plantingDate.toISOString(), '2026-11-01T00:00:00.000Z')
})

test('field: name, crop and a positive area are required', () => {
  assert.match(validateField({ crop: 'Wheat', area: 1 }).error, /name is required/)
  assert.match(validateField({ name: 'A', area: 1 }).error, /crop is required/)
  assert.match(validateField({ name: 'A', crop: 'Wheat', area: 0 }).error, /area must be/)
  assert.match(validateField({ name: 'A', crop: 'Wheat', area: '2' }).error, /area must be/)
})

test('field: bad unit and impossible dates are rejected', () => {
  const base = { name: 'A', crop: 'Wheat', area: 1 }
  assert.match(validateField({ ...base, areaUnit: 'kanal' }).error, /areaUnit/)
  assert.match(validateField({ ...base, plantingDate: '2026-02-30' }).error, /valid calendar date/)
  assert.match(validateField({ ...base, plantingDate: '01/11/2026' }).error, /YYYY-MM-DD/)
})

test('field: a partial update keeps only the fields that were sent', () => {
  assert.deepEqual(validateField({ area: 4 }, true).data, { area: 4 })
  assert.match(validateField({}, true).error, /at least one field/)
  assert.match(validateField({ name: ' ' }, true).error, /name is required/)
})

test('profile: splits name fields from profile fields', () => {
  const { user, profile, error } = validateProfile({
    firstName: ' Ali ', phone: '+92 300 1234567', district: '', areaUnit: 'hectare', weatherAlerts: false,
  })
  assert.equal(error, undefined)
  assert.deepEqual(user, { firstName: 'Ali' })
  assert.deepEqual(profile, { phone: '+92 300 1234567', district: null, areaUnit: 'hectare', weatherAlerts: false })
})

test('profile: rejects empty bodies and bad values', () => {
  assert.match(validateProfile({}).error, /at least one field/)
  assert.match(validateProfile({ firstName: '' }).error, /firstName is required/)
  assert.match(validateProfile({ phone: 'call me' }).error, /phone/)
  assert.match(validateProfile({ areaUnit: 'kanal' }).error, /areaUnit/)
  assert.match(validateProfile({ weatherAlerts: 'yes' }).error, /weatherAlerts/)
})

test('fertilizer: the documented example passes unchanged', () => {
  assert.deepEqual(validateFertilizerInput(FERTILIZER_INPUT).data, FERTILIZER_INPUT)
})

test('fertilizer: wrong types are named in the error', () => {
  assert.match(validateFertilizerInput({ ...FERTILIZER_INPUT, Soil_pH: '6.2' }).error, /Soil_pH must be a number/)
  assert.match(validateFertilizerInput({ ...FERTILIZER_INPUT, Nitrogen_Level: 5.5 }).error, /Nitrogen_Level must be a whole number/)
  assert.match(validateFertilizerInput({ ...FERTILIZER_INPUT, Region: ' ' }).error, /Region is required/)
  assert.match(validateFertilizerInput([]).error, /JSON object/)
})

test('otp: codes are six digits', () => {
  for (let i = 0; i < 200; i += 1) assert.match(generateOTP(), /^[1-9]\d{5}$/)
})

test('otp: a new code may be sent only 60 seconds after the last one', () => {
  const now = Date.UTC(2026, 0, 1)
  const issued = (secondsAgo) => ({ verified: false, expiresAt: new Date(now - secondsAgo * 1000 + OTP_TTL_MS) })
  assert.equal(resendWaitSeconds(null, now), 0)
  assert.equal(resendWaitSeconds(issued(0), now), 60)
  assert.equal(resendWaitSeconds(issued(45), now), 15)
  assert.equal(resendWaitSeconds(issued(60), now), 0)
  assert.equal(resendWaitSeconds({ ...issued(5), verified: true }, now), 0)
})

test('cors: only listed frontends and localhost are allowed', () => {
  assert.equal(isAllowedOrigin('https://fasal-ai-lemon.vercel.app'), true)
  assert.equal(isAllowedOrigin('http://localhost:5173'), true)
  assert.equal(isAllowedOrigin('https://someone-else.vercel.app'), false)
  assert.equal(isAllowedOrigin('https://localhost.evil.com'), false)
  assert.equal(isAllowedOrigin('not a url'), false)
})

// ---- photo scans -----------------------------------------------------------

const { mlFailure, parseDiseaseResult, parsePestResult } = await import('../src/controllers/scanController.js')

test('parseDiseaseResult keeps a well-formed answer and at most three alternatives', () => {
  const result = parseDiseaseResult({
    predicted_disease: 'Leaf Blast',
    confidence: 0.91,
    top3: [
      { disease: 'Leaf Blast', probability: 0.91 },
      { disease: 'Brown Spot', probability: 0.05 },
      { disease: 'Healthy', probability: 0.02 },
      { disease: 'Tungro', probability: 0.01 },
      { disease: 7, probability: 0.5 },
    ],
    extra: 'dropped',
  })
  assert.deepEqual(result, {
    predicted_disease: 'Leaf Blast',
    confidence: 0.91,
    top3: [
      { disease: 'Leaf Blast', probability: 0.91 },
      { disease: 'Brown Spot', probability: 0.05 },
      { disease: 'Healthy', probability: 0.02 },
    ],
    likely_leaf: true,
  })
})

test('parseDiseaseResult flags a picture only when the model service says it is not a leaf', () => {
  const base = { predicted_disease: 'Leaf Blast', confidence: 0.7, top3: [] }
  assert.equal(parseDiseaseResult(base).likely_leaf, true)
  assert.equal(parseDiseaseResult({ ...base, leaf_check: { likely_leaf: true } }).likely_leaf, true)
  assert.equal(parseDiseaseResult({ ...base, leaf_check: { likely_leaf: false } }).likely_leaf, false)
  assert.equal(parseDiseaseResult({ ...base, leaf_check: 'nonsense' }).likely_leaf, true)
})

test('parseDiseaseResult refuses an answer without a class or a probability', () => {
  assert.equal(parseDiseaseResult(null), null)
  assert.equal(parseDiseaseResult({ confidence: 0.9 }), null)
  assert.equal(parseDiseaseResult({ predicted_disease: 'Tungro', confidence: 1.4 }), null)
  assert.equal(parseDiseaseResult({ predicted_disease: 'Tungro', confidence: 'high' }), null)
})

test('parsePestResult drops malformed boxes and counts what is left', () => {
  const result = parsePestResult({
    count: 99,
    detections: [
      { pest: 'Gryllotalpidae', confidence: 0.9, box: [0.1, 0.1, 0.4, 0.5] },
      { pest: 'Gryllotalpidae', confidence: 0.7, box: [0.5, 0.5, 0.8, 0.9] },
      { pest: 'Trichoptera', confidence: 0.95, box: [0, 0, 0.2, 0.2] },
      { pest: 'Trichoptera', confidence: 0.6, box: [0, 0, 1.7, 0.2] },
      { pest: 'Trichoptera', confidence: 0.6, box: [0, 0, 0.2] },
      { confidence: 0.6, box: [0, 0, 0.2, 0.2] },
    ],
    summary: [{ pest: 'made up', count: 50 }],
    image: { width: 1280, height: 960 },
  })
  assert.equal(result.count, 3)
  assert.equal(result.detections.length, 3)
  assert.deepEqual(result.summary, [
    { pest: 'Gryllotalpidae', count: 2, max_confidence: 0.9 },
    { pest: 'Trichoptera', count: 1, max_confidence: 0.95 },
  ])
  assert.deepEqual(result.image, { width: 1280, height: 960 })
})

test('parsePestResult accepts a photo with no pests and refuses a non-answer', () => {
  assert.deepEqual(parsePestResult({ detections: [] }), { count: 0, detections: [], summary: [], image: null })
  assert.equal(parsePestResult({ count: 2 }), null)
  assert.equal(parsePestResult(null), null)
})

test('mlFailure tells a bad photo from a model that is down', () => {
  assert.equal(mlFailure(503, 'Pest model is not loaded', 'Pest identification').status, 503)
  assert.deepEqual(mlFailure(400, 'The uploaded file is not a readable image', 'Disease detection'), {
    status: 400,
    message: 'The uploaded file is not a readable image',
  })
  assert.equal(mlFailure(413, [{ msg: 'x' }], 'Disease detection').status, 400)
  assert.equal(mlFailure(500, 'boom', 'Disease detection').status, 502)
})

const { bucketByWeek, weekStart } = await import('../src/controllers/analyticsController.js')

test('analytics: weekStart is the Monday of that week, in UTC', () => {
  assert.equal(weekStart(new Date('2026-12-26T15:00:00Z')).toISOString(), '2026-12-21T00:00:00.000Z') // Saturday
  assert.equal(weekStart(new Date('2026-12-21T00:00:00Z')).toISOString(), '2026-12-21T00:00:00.000Z') // Monday
  assert.equal(weekStart(new Date('2026-12-20T23:59:59Z')).toISOString(), '2026-12-14T00:00:00.000Z') // Sunday
})

test('analytics: bucketByWeek counts per week and ignores rows outside the window', () => {
  const firstWeek = new Date('2026-12-07T00:00:00Z')
  const at = (iso) => ({ createdAt: new Date(iso) })
  const counts = bucketByWeek(
    [
      at('2026-12-06T23:59:59Z'), // the week before: ignored
      at('2026-12-07T00:00:00Z'),
      at('2026-12-13T23:59:59Z'),
      at('2026-12-21T08:00:00Z'),
      at('2026-12-28T00:00:00Z'), // the week after: ignored
    ],
    firstWeek,
    3,
  )
  assert.deepEqual(counts, [2, 0, 1])
  assert.deepEqual(bucketByWeek([], firstWeek, 2), [0, 0])
})

test('weather alert emails: only real warnings, never the same one twice', async () => {
  const { alertsWorthEmailing, alertKey, shouldEmail } = await import('../src/lib/weatherAlertEmails.js')
  const { hasCronSecret } = await import('../src/routes/cronRoutes.js')
  const { weatherAlertHtml } = await import('../src/lib/email.js')
  const { validateProfile } = await import('../src/routes/profileRoutes.js')

  const forecast = [
    { id: 'rain', date: '2026-12-28', severity: 'amber', title: 'Rain likely', description: '80% chance <b>', dateLabel: 'Mon 28 Dec' },
    { id: 'humidity', date: '2026-12-26', severity: 'amber', title: 'High humidity', description: 'x' },
    { id: 'heat', date: '2026-12-27', severity: 'red', title: 'Heatwave warning', description: 'y' },
  ]
  const alerts = alertsWorthEmailing(forecast)
  assert.deepEqual(alerts.map((a) => a.id), ['rain', 'heat'])
  assert.deepEqual(alertsWorthEmailing([{ id: 'clear' }]), [])
  assert.equal(alertKey(alerts), 'heat@2026-12-27|rain@2026-12-28')

  const now = new Date('2026-12-26T06:00:00Z')
  assert.equal(shouldEmail({ lastAlertKey: null, lastAlertEmailAt: null }, alerts, now), true)
  assert.equal(shouldEmail({ lastAlertKey: null, lastAlertEmailAt: null }, [], now), false)
  // The same warnings were already sent.
  assert.equal(shouldEmail({ lastAlertKey: alertKey(alerts), lastAlertEmailAt: new Date('2026-12-24T06:00:00Z') }, alerts, now), false)
  // New warnings, but an email went out 5 hours ago.
  assert.equal(shouldEmail({ lastAlertKey: 'frost@2026-12-26', lastAlertEmailAt: new Date('2026-12-26T01:00:00Z') }, alerts, now), false)
  assert.equal(shouldEmail({ lastAlertKey: 'frost@2026-12-26', lastAlertEmailAt: new Date('2026-12-25T06:00:00Z') }, alerts, now), true)

  assert.equal(hasCronSecret('Bearer s3cret', 's3cret'), true)
  assert.equal(hasCronSecret('Bearer wrong!', 's3cret'), false)
  assert.equal(hasCronSecret('Bearer s3cret', ''), false)
  assert.equal(hasCronSecret(undefined, 's3cret'), false)

  const html = weatherAlertHtml({ firstName: '<Ali>', place: 'Multan', alerts, settingsUrl: 'https://example.com/settings' })
  assert.match(html, /Weather warning for Multan/)
  assert.match(html, /Hello &lt;Ali&gt;/)
  assert.match(html, /80% chance &lt;b&gt;/)
  assert.doesNotMatch(html, /<b>/)

  // The warning has its value: the email is written in the user's language, right to left.
  const rain = [{ id: 'rain', date: '2026-12-28', value: 80, severity: 'amber', title: 'Rain likely', description: 'x', dateLabel: 'Mon 28 Dec' }]
  const urdu = weatherAlertHtml({ firstName: 'Ali', place: 'Multan', alerts: rain, settingsUrl: 'https://example.com/settings', lang: 'ur' })
  assert.match(urdu, /dir="rtl"/)
  assert.match(urdu, /بارش کا امکان 80 فیصد/)
  assert.doesNotMatch(urdu, /Rain likely|Weather warning/)
  const sindhi = weatherAlertHtml({ place: 'Sukkur', alerts: rain, settingsUrl: 'https://example.com/settings', lang: 'sd' })
  assert.match(sindhi, /Sukkur لاءِ موسم جي خبرداري/)
  assert.match(sindhi, /برسات جو امڪان 80 سيڪڙو/)
  const english = weatherAlertHtml({ place: 'Multan', alerts: rain, settingsUrl: 'https://example.com/settings', lang: 'xx' })
  assert.match(english, /dir="ltr"/)
  assert.match(english, /80% chance of rain on Mon 28 Dec/)

  assert.deepEqual(validateProfile({ language: 'sd' }).profile, { language: 'sd' })
  assert.match(validateProfile({ language: 'fr' }).error, /language/)
  assert.deepEqual(validateProfile({ emailAlerts: true }).profile, { emailAlerts: true })
  assert.match(validateProfile({ emailAlerts: 'yes' }).error, /emailAlerts/)
})

test('admin: who is an admin, and what an advice correction may hold', async () => {
  const { isAdminEmail } = await import('../src/middleware/requireAdmin.js')
  const { validateAdvice } = await import('../src/routes/adminRoutes.js')

  assert.equal(isAdminEmail('Boss@Example.com ', ['boss@example.com']), true)
  assert.equal(isAdminEmail('farmer@example.com', ['boss@example.com']), false)
  assert.equal(isAdminEmail('boss@example.com', []), false)
  assert.equal(isAdminEmail(undefined, ['boss@example.com']), false)

  const good = { kind: 'disease', key: ' Leaf Blast ', lang: 'ur', field: 'action', text: '  نیا مشورہ  ' }
  assert.deepEqual(validateAdvice(good).value, { kind: 'disease', key: 'Leaf Blast', lang: 'ur', field: 'action', text: 'نیا مشورہ' })
  assert.equal(validateAdvice({ ...good, text: '' }).value.text, '')
  assert.match(validateAdvice({ ...good, kind: 'weather' }).error, /kind/)
  assert.match(validateAdvice({ ...good, kind: '__proto__' }).error, /kind/)
  assert.match(validateAdvice({ ...good, lang: 'fr' }).error, /lang/)
  assert.match(validateAdvice({ ...good, field: 'chemical' }).error, /field/)
  assert.equal(validateAdvice({ ...good, kind: 'pest', field: 'chemical' }).value.field, 'chemical')
  assert.match(validateAdvice({ ...good, text: 'x'.repeat(1501) }).error, /1500/)
  assert.match(validateAdvice({ ...good, text: 5 }).error, /text/)
  assert.match(validateAdvice([]).error, /JSON object/)
})

test('hosted model APIs: their answers become the shape the app already uses', async () => {
  const { fromSpaceDisease, fromSpaceFertilizer, fromSpacePest } = await import('../src/lib/hfSpaces.js')
  const { parseDiseaseResult, parsePestResult } = await import('../src/controllers/scanController.js')

  const disease = parseDiseaseResult(
    fromSpaceDisease({
      status: 'success',
      predicted_disease: 'Bacterial Blight',
      confidence_percentage: 99.99,
      top_3_predictions: [
        { class_id: 0, disease: 'Bacterial Blight', confidence_percentage: 99.99 },
        { class_id: 3, disease: 'Brown Spot', confidence_percentage: 0.01 },
      ],
      disease_details: { severity: 'High', treatment: 'x' },
    }),
  )
  assert.equal(disease.predicted_disease, 'Bacterial Blight')
  assert.ok(Math.abs(disease.confidence - 0.9999) < 1e-9)
  assert.deepEqual(disease.top3.map((o) => o.disease), ['Bacterial Blight', 'Brown Spot'])
  assert.equal(disease.likely_leaf, true)
  // An answer without the expected fields is refused, not passed on half-empty.
  assert.equal(parseDiseaseResult(fromSpaceDisease({ status: 'error' })), null)
  assert.equal(parseDiseaseResult(fromSpaceDisease(null)), null)

  const fertilizer = fromSpaceFertilizer({
    recommended_fertilizer: 'Urea',
    confidence_percentage: 82.08,
    application_tip: 'Apply in split doses.',
    top_3_recommendations: [
      { fertilizer: 'Urea', confidence_percentage: 82.08, tip: '...' },
      { fertilizer: 'DAP', confidence_percentage: 13.23, tip: '...' },
      { fertilizer: 'NPK', confidence_percentage: 3.53, tip: '...' },
    ],
  })
  assert.equal(fertilizer.recommended_fertilizer, 'Urea')
  assert.deepEqual(fertilizer.top3.map((o) => o.fertilizer), ['Urea', 'DAP', 'NPK'])
  assert.ok(Math.abs(fertilizer.top3[0].probability - 0.8208) < 1e-9)
  assert.equal(fertilizer.application_tip, 'Apply in split doses.')
  assert.deepEqual(fromSpaceFertilizer({ recommended_fertilizer: 'Urea', confidence_percentage: 70 }).top3, [{ fertilizer: 'Urea', probability: 0.7 }])
  assert.equal(fromSpaceFertilizer({ status: 'error' }), null)

  const pests = parsePestResult(
    fromSpacePest({
      image_dimensions: { width: 640, height: 547 },
      total_detections: 3,
      detections: [
        { scientific_name: 'Anomala corpulenta', common_name: 'Broad Leaf Chafer Beetle', confidence_percentage: 88.02, bbox_normalized: [0.1, 0.2, 0.3, 0.4] },
        { scientific_name: 'Anomala corpulenta', confidence_percentage: 60, bbox_normalized: [0.5, 0.5, 1.0004, 0.9] },
        { scientific_name: 'Chilo suppressalis', confidence_percentage: 75.5, bbox_normalized: [0, 0, 0.2, 0.2] },
        { scientific_name: 'Broken', confidence_percentage: 50 },
      ],
    }),
  )
  assert.equal(pests.count, 3)
  assert.deepEqual(pests.summary.map((row) => [row.pest, row.count]), [['Anomala corpulenta', 2], ['Chilo suppressalis', 1]])
  assert.deepEqual(pests.detections[1].box, [0.5, 0.5, 1, 0.9])
  assert.deepEqual(pests.image, { width: 640, height: 547 })
  assert.equal(parsePestResult(fromSpacePest({ status: 'error' })), null)
})

test('leaf check: flat or colourless pictures are flagged, leaf-coloured ones pass', async () => {
  const { measureLeaf, looksLikeLeaf } = await import('../src/lib/leafCheck.js')
  const limits = { minPlantFraction: 0.2, minTexture: 3 }
  const picture = (pixel) => Buffer.from(Array.from({ length: 64 * 64 }, (_, i) => pixel(i)).flat())

  // One flat green: all plant colour, no texture at all.
  const flat = measureLeaf(picture(() => [40, 125, 50]))
  assert.equal(flat.plantFraction, 1)
  assert.ok(flat.texture < 0.01)
  assert.equal(looksLikeLeaf(flat, limits), false)

  // Black text on white paper: texture, but no plant colour.
  const page = measureLeaf(picture((i) => (i % 5 === 0 ? [20, 20, 20] : [250, 250, 250])))
  assert.equal(page.plantFraction, 0)
  assert.equal(looksLikeLeaf(page, limits), false)

  // Greens of different brightness with brown spots.
  const leaf = measureLeaf(picture((i) => (i % 7 === 0 ? [120, 80, 30] : [30 + (i % 90), 110 + (i % 100), 40])))
  assert.ok(leaf.plantFraction > 0.9)
  assert.ok(leaf.texture > 3)
  assert.equal(looksLikeLeaf(leaf, limits), true)

  assert.deepEqual(measureLeaf(Buffer.alloc(0)), { plantFraction: 0, texture: 0 })
})

test('harvest profit: costs, break-even price, and market against farm gate', async () => {
  const { validateProfitInput, calculateProfit, transportCost, validateMarketRate } = await import('../src/lib/profit.js')

  const body = {
    crop: 'Wheat', yieldAmount: 100, yieldUnit: 'maund', areaAcres: 2,
    costs: { seed: 10000, fertilizer: 30000, spray: 5000, irrigation: 8000, labour: 20000, landRent: 40000 },
    transport: { mode: 'fuel', distanceKm: 50, mileageKmPerLitre: 10, fuelPricePerLitre: 300, trips: 2 },
    marketRate: 3900, farmGateRate: 3800,
  }
  const { value: input, error } = validateProfitInput(body)
  assert.equal(error, undefined)
  assert.equal(input.costs.other, 0)
  assert.equal(input.marginPercent, 20)

  // 50 km each way, twice: 200 km at 10 km a litre is 20 litres, 6,000 rupees.
  assert.equal(transportCost(input.transport), 6000)
  const result = calculateProfit(input)
  assert.equal(result.fuelLitres, 20)
  assert.equal(result.productionCost, 113000)
  assert.equal(result.totalCost, 119000)
  assert.equal(result.breakEvenPrice, 1190)
  assert.equal(result.suggestedPrice, 1428)
  assert.equal(result.marketRevenue, 390000)
  assert.equal(result.marketProfit, 271000)
  assert.equal(result.profitPerAcre, 135500)
  // At the farm gate there is no transport: 380,000 - 113,000.
  assert.deepEqual(result.farmGate, { revenue: 380000, profit: 267000 })
  assert.equal(result.best, 'market')
  // Transport costs 60 a maund, so 3,840 at the gate equals 3,900 at the market.
  assert.equal(result.farmGateMatchPrice, 3840)
  assert.equal(calculateProfit({ ...input, farmGateRate: 3850 }).best, 'farmGate')

  // Kilograms become maunds of 40 kg; a fare is paid per trip; a loss is a negative profit.
  const fare = validateProfitInput({ crop: 'Rice', yieldAmount: 2000, yieldUnit: 'kg', costs: { seed: 100000 }, transport: { mode: 'fare', farePerTrip: 5000, trips: 3 }, marketRate: 2000 }).value
  const loss = calculateProfit(fare)
  assert.equal(loss.yieldMaunds, 50)
  assert.equal(loss.transportCost, 15000)
  assert.equal(loss.marketProfit, -15000)
  assert.equal(loss.profitPerAcre, null)
  assert.equal(loss.farmGate, null)

  assert.match(validateProfitInput({ ...body, crop: 'Mango' }).error, /crop/)
  assert.match(validateProfitInput({ ...body, yieldAmount: 0 }).error, /yieldAmount/)
  assert.match(validateProfitInput({ ...body, costs: { seed: -1 } }).error, /costs.seed/)
  assert.match(validateProfitInput({ ...body, transport: { mode: 'fuel', distanceKm: 50 } }).error, /mileage/)
  assert.match(validateProfitInput({ ...body, transport: { mode: 'fare', farePerTrip: 100, trips: 1.5 } }).error, /trips/)
  assert.match(validateProfitInput({ ...body, marketRate: '' }).error, /marketRate/)
  assert.equal(validateProfitInput({ ...body, transport: undefined }).value.transport.mode, 'none')

  assert.deepEqual(validateMarketRate({ crop: 'Wheat', pricePerMaund: '3900' }).value, { crop: 'Wheat', pricePerMaund: 3900 })
  assert.deepEqual(validateMarketRate({ crop: 'Wheat', pricePerMaund: '' }).value, { crop: 'Wheat', pricePerMaund: null })
  assert.match(validateMarketRate({ crop: 'Wheat', pricePerMaund: -5 }).error, /pricePerMaund/)
  assert.match(validateMarketRate({ crop: 'Grass', pricePerMaund: 5 }).error, /crop/)
})
