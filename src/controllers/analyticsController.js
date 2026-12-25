import { prisma } from '../lib/prisma.js'

// Same threshold as the Fertilizer page's "low confidence" note.
const LOW_CONFIDENCE = 0.5
const WEEKS = 8
const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * DAY_MS
// The disease model's class for a leaf with nothing wrong.
const HEALTHY = 'Healthy'

/** Monday 00:00 UTC of the week `date` falls in. */
export function weekStart(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d
}

/**
 * Counts `rows` (each with a `createdAt` Date) per week, for `weeks` weeks starting
 * at `firstWeek` (a Monday 00:00 UTC). Rows outside that window are ignored.
 */
export function bucketByWeek(rows, firstWeek, weeks = WEEKS) {
  const counts = new Array(weeks).fill(0)
  for (const { createdAt } of rows) {
    const index = Math.floor((weekStart(createdAt).getTime() - firstWeek.getTime()) / WEEK_MS)
    if (index >= 0 && index < weeks) counts[index] += 1
  }
  return counts
}

/**
 * GET /api/analytics/summary → the signed-in user's activity: totals, counts per
 * fertilizer and per crop and the 5 latest recommendations; leaf and pest scan
 * totals with the most common results; and weekly counts of all three for the
 * last 8 weeks (zero weeks included).
 */
export async function getAnalyticsSummary(req, res, next) {
  const userId = req.user.id
  const now = new Date()
  const firstWeek = new Date(weekStart(now).getTime() - (WEEKS - 1) * WEEK_MS)
  const since30Days = new Date(now.getTime() - 30 * DAY_MS)

  try {
    const [
      stats, lowConfidence, last30Days, byFertilizer, byCrop, recentWeeks, recent,
      diseaseTotal, diseaseLast30, diseaseHealthy, byDisease, diseaseWeeks,
      pestTotal, pestLast30, pestWithPests, byPest, pestWeeks,
    ] = await Promise.all([
      prisma.fertilizerRecommendation.aggregate({
        where: { userId },
        _count: { _all: true },
        _avg: { confidence: true },
      }),
      prisma.fertilizerRecommendation.count({ where: { userId, confidence: { lt: LOW_CONFIDENCE } } }),
      prisma.fertilizerRecommendation.count({ where: { userId, createdAt: { gte: since30Days } } }),
      prisma.fertilizerRecommendation.groupBy({
        by: ['recommended'],
        where: { userId },
        _count: { _all: true },
        orderBy: { _count: { recommended: 'desc' } },
      }),
      prisma.fertilizerRecommendation.groupBy({
        by: ['crop'],
        where: { userId },
        _count: { _all: true },
        orderBy: { _count: { crop: 'desc' } },
      }),
      prisma.fertilizerRecommendation.findMany({
        where: { userId, createdAt: { gte: firstWeek } },
        select: { createdAt: true },
      }),
      prisma.fertilizerRecommendation.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, recommended: true, confidence: true, crop: true, season: true, region: true, createdAt: true },
      }),

      prisma.diseaseScan.count({ where: { userId } }),
      prisma.diseaseScan.count({ where: { userId, createdAt: { gte: since30Days } } }),
      prisma.diseaseScan.count({ where: { userId, predicted: HEALTHY } }),
      prisma.diseaseScan.groupBy({
        by: ['predicted'],
        where: { userId },
        _count: { _all: true },
        orderBy: { _count: { predicted: 'desc' } },
      }),
      prisma.diseaseScan.findMany({ where: { userId, createdAt: { gte: firstWeek } }, select: { createdAt: true } }),

      prisma.pestScan.count({ where: { userId } }),
      prisma.pestScan.count({ where: { userId, createdAt: { gte: since30Days } } }),
      prisma.pestScan.count({ where: { userId, count: { gt: 0 } } }),
      prisma.pestScan.groupBy({
        by: ['topPest'],
        where: { userId, topPest: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { topPest: 'desc' } },
      }),
      prisma.pestScan.findMany({ where: { userId, createdAt: { gte: firstWeek } }, select: { createdAt: true } }),
    ])

    const recommendationWeeks = bucketByWeek(recentWeeks, firstWeek)
    const diseaseScanWeeks = bucketByWeek(diseaseWeeks, firstWeek)
    const pestScanWeeks = bucketByWeek(pestWeeks, firstWeek)
    const weekly = Array.from({ length: WEEKS }, (_, i) => ({
      weekStart: new Date(firstWeek.getTime() + i * WEEK_MS).toISOString().slice(0, 10),
      count: recommendationWeeks[i],
      diseaseScans: diseaseScanWeeks[i],
      pestScans: pestScanWeeks[i],
    }))

    res.json({
      success: true,
      data: {
        totals: {
          recommendations: stats._count._all,
          last30Days,
          crops: byCrop.length,
          averageConfidence: stats._avg.confidence,
          lowConfidence,
          diseaseScans: diseaseTotal,
          pestScans: pestTotal,
        },
        byFertilizer: byFertilizer.map((row) => ({ fertilizer: row.recommended, count: row._count._all })),
        byCrop: byCrop.map((row) => ({ crop: row.crop, count: row._count._all })),
        scans: {
          disease: {
            total: diseaseTotal,
            last30Days: diseaseLast30,
            healthy: diseaseHealthy,
            byDisease: byDisease.map((row) => ({ disease: row.predicted, count: row._count._all })),
          },
          pests: {
            total: pestTotal,
            last30Days: pestLast30,
            withPests: pestWithPests,
            byPest: byPest.map((row) => ({ pest: row.topPest, count: row._count._all })),
          },
        },
        weekly,
        recent,
      },
    })
  } catch (err) {
    next(err)
  }
}
