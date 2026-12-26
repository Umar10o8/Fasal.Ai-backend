// Harvest profit: what a harvest earns after growing and transport costs, the price
// below which selling loses money, and whether the market or the farm gate pays more.
// Pure functions; all money is in rupees and all weights end up in maunds.

export const PROFIT_CROPS = ['Cotton', 'Maize', 'Potato', 'Rice', 'Sugarcane', 'Tomato', 'Wheat']
export const KG_PER_MAUND = 40
export const COST_FIELDS = ['seed', 'fertilizer', 'spray', 'irrigation', 'labour', 'landRent', 'other']
export const TRANSPORT_MODES = ['none', 'fuel', 'fare']
export const DEFAULT_MARGIN_PERCENT = 20

const MAX_MONEY = 1_000_000_000
const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places

/** A number in [min, max], or undefined when the value is not one. '' and null count as missing. */
function numberIn(value, min, max) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return undefined
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined
}

/**
 * Checks a POST /api/profit body. Returns { value } with every number filled in
 * (missing costs count as 0) or { error }.
 */
export function validateProfitInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Request body must be a JSON object' }

  if (!PROFIT_CROPS.includes(body.crop)) return { error: `crop must be one of: ${PROFIT_CROPS.join(', ')}` }

  const yieldUnit = body.yieldUnit ?? 'maund'
  if (!['maund', 'kg'].includes(yieldUnit)) return { error: 'yieldUnit must be maund or kg' }
  const yieldAmount = numberIn(body.yieldAmount, 0.01, 10_000_000)
  if (yieldAmount === undefined) return { error: 'yieldAmount must be a number above 0' }

  let areaAcres = null
  if (body.areaAcres !== undefined && body.areaAcres !== null && body.areaAcres !== '') {
    areaAcres = numberIn(body.areaAcres, 0.01, 100_000)
    if (areaAcres === undefined) return { error: 'areaAcres must be a number above 0' }
  }

  const costs = {}
  const sentCosts = body.costs && typeof body.costs === 'object' && !Array.isArray(body.costs) ? body.costs : {}
  for (const field of COST_FIELDS) {
    const sent = sentCosts[field]
    if (sent === undefined || sent === null || sent === '') {
      costs[field] = 0
      continue
    }
    const amount = numberIn(sent, 0, MAX_MONEY)
    if (amount === undefined) return { error: `costs.${field} must be 0 or more` }
    costs[field] = amount
  }

  const sentTransport = body.transport && typeof body.transport === 'object' && !Array.isArray(body.transport) ? body.transport : {}
  const mode = sentTransport.mode ?? 'none'
  if (!TRANSPORT_MODES.includes(mode)) return { error: `transport.mode must be one of: ${TRANSPORT_MODES.join(', ')}` }
  const transport = { mode }
  if (mode !== 'none') {
    // Trips to the market; each is driven there and back.
    const trips = sentTransport.trips === undefined || sentTransport.trips === '' ? 1 : numberIn(sentTransport.trips, 1, 1000)
    if (trips === undefined || !Number.isInteger(trips)) return { error: 'transport.trips must be a whole number from 1 to 1000' }
    transport.trips = trips
  }
  if (mode === 'fuel') {
    transport.distanceKm = numberIn(sentTransport.distanceKm, 0.1, 5000)
    if (transport.distanceKm === undefined) return { error: 'transport.distanceKm must be a number above 0' }
    transport.mileageKmPerLitre = numberIn(sentTransport.mileageKmPerLitre, 0.1, 200)
    if (transport.mileageKmPerLitre === undefined) return { error: 'transport.mileageKmPerLitre must be a number above 0' }
    transport.fuelPricePerLitre = numberIn(sentTransport.fuelPricePerLitre, 1, 100_000)
    if (transport.fuelPricePerLitre === undefined) return { error: 'transport.fuelPricePerLitre must be a number above 0' }
  }
  if (mode === 'fare') {
    transport.farePerTrip = numberIn(sentTransport.farePerTrip, 0, MAX_MONEY)
    if (transport.farePerTrip === undefined) return { error: 'transport.farePerTrip must be 0 or more' }
  }

  const marketRate = numberIn(body.marketRate, 0.01, 10_000_000)
  if (marketRate === undefined) return { error: 'marketRate must be a number above 0 (rupees per maund)' }

  let farmGateRate = null
  if (body.farmGateRate !== undefined && body.farmGateRate !== null && body.farmGateRate !== '') {
    farmGateRate = numberIn(body.farmGateRate, 0.01, 10_000_000)
    if (farmGateRate === undefined) return { error: 'farmGateRate must be a number above 0 (rupees per maund)' }
  }

  const marginPercent = body.marginPercent === undefined || body.marginPercent === '' ? DEFAULT_MARGIN_PERCENT : numberIn(body.marginPercent, 0, 500)
  if (marginPercent === undefined) return { error: 'marginPercent must be from 0 to 500' }

  return { value: { crop: body.crop, yieldAmount, yieldUnit, areaAcres, costs, transport, marketRate, farmGateRate, marginPercent } }
}

/** Rupees spent taking the harvest to the market and coming back. */
export function transportCost(transport) {
  if (transport.mode === 'fuel') {
    const litres = (transport.distanceKm * 2 * transport.trips) / transport.mileageKmPerLitre
    return litres * transport.fuelPricePerLitre
  }
  if (transport.mode === 'fare') return transport.farePerTrip * transport.trips
  return 0
}

/**
 * The sums for a checked input (see validateProfitInput). Selling at the farm gate
 * saves the transport, so its profit is measured against the growing cost alone.
 */
export function calculateProfit(input) {
  const yieldMaunds = input.yieldUnit === 'kg' ? input.yieldAmount / KG_PER_MAUND : input.yieldAmount
  const productionCost = COST_FIELDS.reduce((sum, field) => sum + input.costs[field], 0)
  const transport = transportCost(input.transport)
  const totalCost = productionCost + transport

  const breakEvenPrice = totalCost / yieldMaunds
  const suggestedPrice = breakEvenPrice * (1 + input.marginPercent / 100)
  const marketRevenue = yieldMaunds * input.marketRate
  const marketProfit = marketRevenue - totalCost

  const result = {
    yieldMaunds: round(yieldMaunds),
    productionCost: round(productionCost),
    transportCost: round(transport),
    transportPerMaund: round(transport / yieldMaunds),
    fuelLitres: input.transport.mode === 'fuel' ? round((input.transport.distanceKm * 2 * input.transport.trips) / input.transport.mileageKmPerLitre) : null,
    totalCost: round(totalCost),
    costPerMaund: round(breakEvenPrice),
    breakEvenPrice: round(breakEvenPrice),
    suggestedPrice: round(suggestedPrice),
    marketRevenue: round(marketRevenue),
    marketProfit: round(marketProfit),
    marketProfitPercent: totalCost > 0 ? round((marketProfit / totalCost) * 100, 1) : null,
    profitPerAcre: input.areaAcres ? round(marketProfit / input.areaAcres) : null,
    // The lowest farm-gate price that earns as much as taking it to the market.
    farmGateMatchPrice: round(Math.max(0, input.marketRate - transport / yieldMaunds)),
    farmGate: null,
    best: 'market',
  }

  if (input.farmGateRate) {
    const revenue = yieldMaunds * input.farmGateRate
    const profit = revenue - productionCost
    result.farmGate = { revenue: round(revenue), profit: round(profit) }
    if (profit > marketProfit) result.best = 'farmGate'
  }
  result.bestProfit = result.best === 'farmGate' ? result.farmGate.profit : result.marketProfit
  return result
}

/** Checks a PUT /api/admin/market-rates body: { crop, pricePerMaund } (0 or '' removes the rate). */
export function validateMarketRate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Request body must be a JSON object' }
  if (!PROFIT_CROPS.includes(body.crop)) return { error: `crop must be one of: ${PROFIT_CROPS.join(', ')}` }
  if (body.pricePerMaund === '' || body.pricePerMaund === null || body.pricePerMaund === 0) return { value: { crop: body.crop, pricePerMaund: null } }
  const pricePerMaund = numberIn(body.pricePerMaund, 0.01, 10_000_000)
  if (pricePerMaund === undefined) return { error: 'pricePerMaund must be a number above 0, or empty to remove the rate' }
  return { value: { crop: body.crop, pricePerMaund } }
}
