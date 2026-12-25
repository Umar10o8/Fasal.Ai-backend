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
