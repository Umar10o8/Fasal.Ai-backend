// Weather comes from Open-Meteo (free, no API key). Advice is rule-based on that forecast.
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const WEATHER_TIMEOUT_MS = 10_000
const CACHE_MS = 10 * 60 * 1000
const CACHE_MAX_CITIES = 200
// How many geocoder results to read for one name, and how many suggestions to offer from them.
const GEOCODE_COUNT = 20
const SUGGESTION_LIMIT = 6
const MIN_SEARCH_CHARS = 2

// Spray and alert thresholds.
const SPRAY_MAX_HUMIDITY = 80
const SPRAY_MAX_WIND_KPH = 20
const SPRAY_MAX_RAIN_CHANCE = 50
const HEAT_C = 40
const FROST_C = 2
const RAIN_LIKELY = 70
const STRONG_WIND_KPH = 40

const cache = new Map()
const placeCache = new Map()

class WeatherError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** WMO weather code → label and the icon name the frontend draws. */
export function describeCode(code) {
  if (code === 0) return { condition: 'Clear sky', icon: 'sun' }
  if (code === 1) return { condition: 'Mainly clear', icon: 'sun' }
  if (code === 2) return { condition: 'Partly cloudy', icon: 'cloud-sun' }
  if (code === 3) return { condition: 'Overcast', icon: 'cloud' }
  if (code === 45 || code === 48) return { condition: 'Fog', icon: 'cloud-fog' }
  if (code >= 51 && code <= 57) return { condition: 'Drizzle', icon: 'cloud-drizzle' }
  if (code >= 61 && code <= 67) return { condition: 'Rain', icon: 'cloud-rain' }
  if (code >= 71 && code <= 77) return { condition: 'Snow', icon: 'cloud-snow' }
  if (code >= 80 && code <= 82) return { condition: 'Rain showers', icon: 'cloud-rain' }
  if (code === 85 || code === 86) return { condition: 'Snow showers', icon: 'cloud-snow' }
  if (code >= 95) return { condition: 'Thunderstorm', icon: 'cloud-lightning' }
  return { condition: 'Unknown', icon: 'cloud' }
}

async function getJson(url) {
  let response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) })
  } catch {
    throw new WeatherError(503, 'Weather service is unavailable. Please try again shortly.')
  }
  if (!response.ok) {
    throw new WeatherError(502, 'Weather service returned an error. Please try again shortly.')
  }
  return response.json()
}

/** Lower case, without accents, with hyphens and repeated spaces as one space, so "Gulshan e iqbal" matches "Gulshan-e-Iqbāl". */
function plain(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-\s]+/g, ' ')
    .trim()
}

/** "Gulshan e iqbal, Karachi" → the place name and the words after it that narrow it down. */
export function parseCityQuery(city) {
  const [name = '', ...rest] = String(city || '').split(',').map((part) => part.trim())
  return { name, qualifiers: rest.filter(Boolean) }
}

/** Towns, villages and city areas only: a name search also returns parks, peaks and streams. */
const isPopulatedPlace = (place) => typeof place.feature_code === 'string' && place.feature_code.startsWith('PPL')

const shortDistrict = (admin2) => String(admin2 || '').replace(/\s+District$/i, '')

/** One geocoder result as the frontend shows it. `label` is also what GET /api/weather?city= accepts back. */
export function toSuggestion(place) {
  const district = shortDistrict(place.admin2)
  const region = place.admin1 || ''
  // A district named after its own town ("Multan, Multan") adds nothing.
  const parts = [place.name, plain(district) === plain(place.name) ? '' : district, region].filter(Boolean)
  return {
    name: place.name,
    district,
    region,
    label: parts.join(', '),
    latitude: place.latitude,
    longitude: place.longitude,
  }
}

/** Geocoder results → at most `limit` suggestions, populated places only, one per label. */
export function toSuggestions(results, limit = SUGGESTION_LIMIT) {
  const seen = new Set()
  const suggestions = []
  for (const place of results || []) {
    if (!isPopulatedPlace(place)) continue
    const suggestion = toSuggestion(place)
    if (seen.has(suggestion.label)) continue
    seen.add(suggestion.label)
    suggestions.push(suggestion)
    if (suggestions.length === limit) break
  }
  return suggestions
}

/** True when every qualifier appears in the place's district, province or country ("kar" matches "Karachi East District"). */
export function isInArea(place, qualifiers) {
  const areas = [place.admin1, place.admin2, place.admin3, place.admin4, place.country].map(plain)
  return qualifiers.map(plain).every((word) => areas.some((area) => area.includes(word)))
}

/**
 * The result a city query means. Without qualifiers that is the first populated place
 * (the geocoder lists the best match first). With them, the first place whose district,
 * province or country contains every qualifier, preferring an exact name; undefined when
 * none does, so a search for "Gulshan-e-Iqbal, Karachi" never answers with the
 * Gulshan-e-Iqbal in another province.
 */
export function pickPlace(results, qualifiers = [], name = '') {
  const places = (results || []).filter(isPopulatedPlace)
  const candidates = places.length > 0 ? places : results || []
  if (qualifiers.length === 0) return candidates[0]
  const inArea = candidates.filter((place) => isInArea(place, qualifiers))
  // A chosen suggestion comes back as its label; the place with exactly that name wins over a longer one.
  return inArea.find((place) => plain(place.name) === plain(name)) || inArea[0]
}

async function searchGeocoder(name, count) {
  const params = new URLSearchParams({ name, count: String(count), language: 'en', format: 'json', countryCode: 'PK' })
  const body = await getJson(`${GEOCODE_URL}?${params}`)
  return body.results || []
}

async function findPlace(city) {
  const { name, qualifiers } = parseCityQuery(city)
  const results = name ? await searchGeocoder(name, GEOCODE_COUNT) : []
  const place = pickPlace(results, qualifiers, name)
  if (!place) throw new WeatherError(404, `We couldn't find "${city}" in Pakistan. Check the spelling.`)
  return place
}

async function getForecast(place) {
  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,uv_index,visibility',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: '7',
  })
  return getJson(`${FORECAST_URL}?${params}`)
}

function dayLabel(date) {
  // Dates are local to the place ("2026-10-28"); read them as UTC so the weekday doesn't shift.
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

export function sprayAdvice(current, today) {
  const reasons = []
  // Stable ids beside the English text, so clients can show the reasons in their own language.
  const reasonIds = []
  if (current.humidity >= SPRAY_MAX_HUMIDITY) {
    reasonIds.push('humidity')
    reasons.push(`Humidity ${current.humidity}% is at or above ${SPRAY_MAX_HUMIDITY}%, so spray may not dry on the leaves.`)
  }
  if (current.windKph >= SPRAY_MAX_WIND_KPH) {
    reasonIds.push('wind')
    reasons.push(`Wind ${current.windKph} km/h is at or above ${SPRAY_MAX_WIND_KPH} km/h, so spray may drift.`)
  }
  if (today && today.rainChance >= SPRAY_MAX_RAIN_CHANCE) {
    reasonIds.push('rain')
    reasons.push(`${today.rainChance}% chance of rain today, which may wash the spray off.`)
  }
  return { safe: reasons.length === 0, reasons, reasonIds }
}

/**
 * The first day each risk appears in the forecast, with its worst value over the week.
 * `value` is the number in the description (°C, %, km/h), for clients that word it themselves.
 */
export function weatherAlerts(current, daily) {
  const alerts = []
  const first = (test) => daily.find(test)

  const hot = first((d) => d.high >= HEAT_C)
  if (hot) {
    const peak = Math.max(...daily.map((d) => d.high))
    alerts.push({
      id: 'heat',
      value: peak,
      severity: 'red',
      title: 'Heatwave warning',
      description: `Temperatures up to ${peak}°C expected. Irrigate in the early morning or evening and watch for heat stress.`,
      date: hot.date,
    })
  }

  const frost = first((d) => d.low <= FROST_C)
  if (frost) {
    const lowest = Math.min(...daily.map((d) => d.low))
    alerts.push({
      id: 'frost',
      value: lowest,
      severity: 'red',
      title: 'Frost risk',
      description: `Night temperatures down to ${lowest}°C expected. Light irrigation in the evening can protect young crops.`,
      date: frost.date,
    })
  }

  const rain = first((d) => d.rainChance >= RAIN_LIKELY)
  if (rain) {
    alerts.push({
      id: 'rain',
      value: rain.rainChance,
      severity: 'amber',
      title: 'Rain likely',
      description: `${rain.rainChance}% chance of rain on ${dayLabel(rain.date)}. Hold irrigation and avoid spraying before it.`,
      date: rain.date,
    })
  }

  const windy = first((d) => d.windMaxKph >= STRONG_WIND_KPH)
  if (windy) {
    const peak = Math.max(...daily.map((d) => d.windMaxKph))
    alerts.push({
      id: 'wind',
      value: peak,
      severity: 'amber',
      title: 'Strong winds',
      description: `Wind up to ${peak} km/h from ${dayLabel(windy.date)}. Support tall crops and postpone spraying.`,
      date: windy.date,
    })
  }

  if (current.humidity >= SPRAY_MAX_HUMIDITY) {
    alerts.push({
      id: 'humidity',
      value: current.humidity,
      severity: 'amber',
      title: 'High humidity',
      description: `Humidity is ${current.humidity}%. Fungal disease risk is higher, so check leaves for spots or mould.`,
      date: daily[0]?.date,
    })
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'clear',
      severity: 'green',
      title: 'No weather risks',
      description: 'No heat, frost, heavy rain or strong wind expected in the next 7 days.',
      date: daily[0]?.date,
    })
  }

  return alerts.map((alert) => ({ ...alert, dateLabel: alert.date ? dayLabel(alert.date) : '' }))
}

async function buildWeather(city) {
  const place = await findPlace(city)
  const forecast = await getForecast(place)
  const c = forecast.current
  const d = forecast.daily

  const current = {
    temp: Math.round(c.temperature_2m),
    humidity: Math.round(c.relative_humidity_2m),
    windKph: Math.round(c.wind_speed_10m),
    uvIndex: Math.round(c.uv_index),
    visibilityKm: Math.round(c.visibility / 1000),
    ...describeCode(c.weather_code),
  }

  const daily = d.time.map((date, i) => ({
    date,
    high: Math.round(d.temperature_2m_max[i]),
    low: Math.round(d.temperature_2m_min[i]),
    // null when the model has no rain estimate for that day
    rainChance: d.precipitation_probability_max[i] ?? null,
    windMaxKph: Math.round(d.wind_speed_10m_max[i]),
    ...describeCode(d.weather_code[i]),
  }))

  return {
    location: {
      name: place.name,
      district: shortDistrict(place.admin2),
      region: place.admin1 || '',
      country: place.country || '',
      latitude: place.latitude,
      longitude: place.longitude,
    },
    current,
    daily,
    spray: sprayAdvice(current, daily[0]),
    alerts: weatherAlerts(current, daily),
    source: 'Open-Meteo',
    updatedAt: c.time,
  }
}

/** The forecast for a city name, from the short-lived cache when it is there. Throws WeatherError. */
export async function getWeatherFor(city) {
  const key = city.toLowerCase()
  const cached = cache.get(key)
  if (cached && cached.expires > Date.now()) return cached.data

  const data = await buildWeather(city)
  // Oldest entry out first, so a stream of different city names cannot grow the cache without limit.
  if (cache.size >= CACHE_MAX_CITIES) cache.delete(cache.keys().next().value)
  cache.set(key, { data, expires: Date.now() + CACHE_MS })
  return data
}

/**
 * Places in Pakistan whose name starts like `query`, for the search box. Words after a comma
 * narrow the list to that district or province ("Gulshan e iqbal, kar"). Throws WeatherError.
 */
export async function getPlaceSuggestions(query) {
  const { name, qualifiers } = parseCityQuery(query)
  if (name.length < MIN_SEARCH_CHARS) return []

  const key = [name, ...qualifiers].map(plain).join(",")
  const cached = placeCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.data

  const results = await searchGeocoder(name, GEOCODE_COUNT)
  const data = toSuggestions(results.filter((place) => isInArea(place, qualifiers)))
  if (placeCache.size >= CACHE_MAX_CITIES) placeCache.delete(placeCache.keys().next().value)
  placeCache.set(key, { data, expires: Date.now() + CACHE_MS })
  return data
}

export async function getPlaces(req, res, next) {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (query.length > 80) {
    return res.status(400).json({ success: false, message: 'Enter a shorter place name' })
  }

  try {
    return res.json({ success: true, data: await getPlaceSuggestions(query) })
  } catch (err) {
    if (err instanceof WeatherError) {
      return res.status(err.status).json({ success: false, message: err.message })
    }
    return next(err)
  }
}

export async function getWeather(req, res, next) {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : ''
  if (!city || city.length > 80) {
    return res.status(400).json({ success: false, message: 'Enter a city name' })
  }

  try {
    const data = await getWeatherFor(city)
    return res.json({ success: true, data })
  } catch (err) {
    if (err instanceof WeatherError) {
      return res.status(err.status).json({ success: false, message: err.message })
    }
    return next(err)
  }
}
