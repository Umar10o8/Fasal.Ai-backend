import { prisma } from './prisma.js'

/**
 * The id of the saved field a recommendation or scan is for, or null.
 * `raw` comes from the request; it only counts when it names a field of this user,
 * so a wrong or foreign id is dropped instead of failing the whole request.
 */
export async function ownedFieldId(userId, raw) {
  if (typeof raw !== 'string' || raw.trim() === '' || raw.length > 64) return null
  try {
    const field = await prisma.fieldRecord.findFirst({ where: { id: raw.trim(), userId }, select: { id: true } })
    return field?.id ?? null
  } catch (err) {
    console.error('[fields] could not check field ownership:', err.message)
    return null
  }
}
