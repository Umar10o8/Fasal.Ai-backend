import test from 'node:test'
import assert from 'node:assert/strict'
import { describeCode, sprayAdvice, weatherAlerts } from '../src/controllers/weatherController.js'

const calm = { humidity: 50, windKph: 8 }
const day = (over = {}) => ({ date: '2026-06-01', high: 32, low: 20, rainChance: 10, windMaxKph: 12, ...over })

test('weather codes map to a label and an icon', () => {
  assert.deepEqual(describeCode(0), { condition: 'Clear sky', icon: 'sun' })
  assert.deepEqual(describeCode(63), { condition: 'Rain', icon: 'cloud-rain' })
  assert.deepEqual(describeCode(96), { condition: 'Thunderstorm', icon: 'cloud-lightning' })
  assert.equal(describeCode(4).condition, 'Unknown')
})

test('spraying is safe in calm, dry weather', () => {
  assert.deepEqual(sprayAdvice(calm, day()), { safe: true, reasons: [], reasonIds: [] })
})

test('humidity, wind and rain each stop spraying, at their thresholds', () => {
  assert.deepEqual(sprayAdvice({ humidity: 80, windKph: 8 }, day()).reasonIds, ['humidity'])
  assert.deepEqual(sprayAdvice({ humidity: 50, windKph: 20 }, day()).reasonIds, ['wind'])
  assert.deepEqual(sprayAdvice(calm, day({ rainChance: 50 })).reasonIds, ['rain'])
  assert.deepEqual(sprayAdvice({ humidity: 90, windKph: 30 }, day({ rainChance: 80 })).reasonIds, ['humidity', 'wind', 'rain'])
})

test('a day with no rain estimate does not block spraying', () => {
  assert.equal(sprayAdvice(calm, day({ rainChance: null })).safe, true)
})

test('a quiet week gives the single "clear" alert', () => {
  const alerts = weatherAlerts(calm, [day(), day({ date: '2026-06-02' })])
  assert.deepEqual(alerts.map((a) => a.id), ['clear'])
  assert.equal(alerts[0].severity, 'green')
})

test('alerts carry the first risky day and the worst value of the week', () => {
  const week = [day(), day({ date: '2026-06-02', high: 41 }), day({ date: '2026-06-03', high: 44, windMaxKph: 45 })]
  const alerts = weatherAlerts(calm, week)
  const heat = alerts.find((a) => a.id === 'heat')
  assert.equal(heat.date, '2026-06-02')
  assert.equal(heat.value, 44)
  assert.equal(heat.severity, 'red')
  assert.equal(alerts.find((a) => a.id === 'wind').date, '2026-06-03')
  assert.equal(alerts.some((a) => a.id === 'clear'), false)
})

test('frost, rain and humidity alerts', () => {
  const alerts = weatherAlerts({ humidity: 85, windKph: 5 }, [day({ low: 1, rainChance: 75 })])
  assert.deepEqual(alerts.map((a) => a.id), ['frost', 'rain', 'humidity'])
  assert.equal(alerts[0].dateLabel, 'Mon 1 Jun')
})
