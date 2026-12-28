import test from 'node:test'
import assert from 'node:assert/strict'
import { describeCode, isInArea, parseCityQuery, pickPlace, sprayAdvice, toSuggestion, toSuggestions, weatherAlerts } from '../src/controllers/weatherController.js'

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

// Geocoder results as Open-Meteo returns them for "Gulshan e iqbal" (trimmed to the fields used).
const GULSHAN = [
  { name: 'Gulshan-e-Iqbal', feature_code: 'PPL', admin1: 'Khyber Pakhtunkhwa', admin2: 'Abbottabad District', country: 'Pakistan', latitude: 34.1, longitude: 73.2 },
  { name: 'Gulshan-e-Iqbal', feature_code: 'PPLX', admin1: 'Sindh', admin2: 'Karachi East District', country: 'Pakistan', latitude: 24.9, longitude: 67.1 },
  { name: 'Gulshan-e-Iqbāl Park', feature_code: 'PRK', admin1: 'Punjab', admin2: 'Lahore District', country: 'Pakistan', latitude: 31.5, longitude: 74.3 },
  { name: 'Gulshan-e-Iqbal Town', feature_code: 'PPLX', admin1: 'Punjab', admin2: 'Gujranwala District', country: 'Pakistan', latitude: 32.1, longitude: 74.2 },
]

test('a city query splits into the name and the words that narrow it down', () => {
  assert.deepEqual(parseCityQuery('Lahore'), { name: 'Lahore', qualifiers: [] })
  assert.deepEqual(parseCityQuery(' Gulshan e iqbal ,  Karachi East, Sindh '), { name: 'Gulshan e iqbal', qualifiers: ['Karachi East', 'Sindh'] })
  assert.deepEqual(parseCityQuery('Multan,'), { name: 'Multan', qualifiers: [] })
})

test('suggestions are populated places only, labelled with district and province', () => {
  const suggestions = toSuggestions(GULSHAN)
  assert.deepEqual(suggestions.map((s) => s.label), [
    'Gulshan-e-Iqbal, Abbottabad, Khyber Pakhtunkhwa',
    'Gulshan-e-Iqbal, Karachi East, Sindh',
    'Gulshan-e-Iqbal Town, Gujranwala, Punjab',
  ])
  assert.deepEqual(suggestions[1], {
    name: 'Gulshan-e-Iqbal', district: 'Karachi East', region: 'Sindh',
    label: 'Gulshan-e-Iqbal, Karachi East, Sindh', latitude: 24.9, longitude: 67.1,
  })
})

test('suggestions drop a district named after its town, repeat no label and stop at the limit', () => {
  const multan = { name: 'Multan', feature_code: 'PPLA2', admin1: 'Punjab', admin2: 'Multan District' }
  assert.deepEqual(toSuggestions([multan, multan]).map((s) => s.label), ['Multan, Punjab'])
  assert.equal(toSuggestions(GULSHAN, 2).length, 2)
  assert.deepEqual(toSuggestions(undefined), [])
})

test('a plain city name means the first populated place', () => {
  assert.equal(pickPlace(GULSHAN).admin1, 'Khyber Pakhtunkhwa')
  assert.equal(pickPlace([GULSHAN[2], GULSHAN[1]]).admin1, 'Sindh')
  assert.equal(pickPlace([]), undefined)
})

test('words after the comma choose the place in that district or province', () => {
  assert.equal(pickPlace(GULSHAN, ['Karachi'], 'Gulshan e iqbal').admin1, 'Sindh')
  assert.equal(pickPlace(GULSHAN, ['karachi east', 'SINDH'], 'Gulshan-e-Iqbal').admin2, 'Karachi East District')
  assert.equal(pickPlace(GULSHAN, ['Pakistan'], 'Gulshan-e-Iqbal').admin1, 'Khyber Pakhtunkhwa')
})

test('a place outside the named area is not offered instead', () => {
  assert.equal(pickPlace(GULSHAN, ['Quetta'], 'Gulshan-e-Iqbal'), undefined)
  assert.equal(pickPlace(GULSHAN, ['Karachi', 'Punjab'], 'Gulshan-e-Iqbal'), undefined)
})

test('a chosen label finds the place with exactly that name', () => {
  const town = { ...GULSHAN[3], admin2: 'Karachi East District', admin1: 'Sindh' }
  assert.equal(pickPlace([town, GULSHAN[1]], ['Karachi East', 'Sindh'], 'Gulshan-e-Iqbal').name, 'Gulshan-e-Iqbal')
  for (const suggestion of toSuggestions(GULSHAN)) {
    const { name, qualifiers } = parseCityQuery(suggestion.label)
    assert.equal(toSuggestion(pickPlace(GULSHAN, qualifiers, name)).label, suggestion.label)
  }
})

test('part of a district or province name is enough to narrow the places', () => {
  assert.equal(isInArea(GULSHAN[1], ['kar']), true)
  assert.equal(isInArea(GULSHAN[1], ['kar', 'sin']), true)
  assert.equal(isInArea(GULSHAN[0], ['kar']), false)
  assert.equal(isInArea(GULSHAN[0], []), true)
})
