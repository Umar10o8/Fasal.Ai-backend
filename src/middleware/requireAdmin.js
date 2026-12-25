import { env } from '../config/env.js'

/** True when the address is listed in ADMIN_EMAILS (case does not matter). */
export function isAdminEmail(email, admins = env.adminEmails) {
  return typeof email === 'string' && admins.includes(email.trim().toLowerCase())
}

/**
 * After requireSession: lets through only a user whose verified email is in ADMIN_EMAILS.
 * The address must be verified, so signing up with an admin's address gives nothing.
 */
export function requireAdmin(req, res, next) {
  if (!req.user?.emailVerified || !isAdminEmail(req.user.email)) {
    return res.status(403).json({ success: false, code: 'NOT_ADMIN', message: 'Admin access required' })
  }
  next()
}
