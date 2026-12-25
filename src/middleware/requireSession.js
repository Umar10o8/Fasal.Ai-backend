import { fromNodeHeaders } from 'better-auth/node'
import { auth } from '../lib/auth.js'
import { prisma } from '../lib/prisma.js'
import { env } from '../config/env.js'

/** Any signed-in user, verified or not. For the routes an unverified user still needs. */
export async function requireSignedIn(req, res, next) {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    })

    if (!session?.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      })
    }

    req.user = session.user
    next()
  } catch (err) {
    next(err)
  }
}

/**
 * A signed-in user. With REQUIRE_EMAIL_VERIFICATION=true the email must also be
 * verified, or the answer is 403 with code EMAIL_NOT_VERIFIED.
 */
export async function requireSession(req, res, next) {
  await requireSignedIn(req, res, async (err) => {
    if (err) return next(err)
    if (!env.requireEmailVerification || req.user.emailVerified) return next()

    try {
      // The session cookie caches the user for a few minutes, so it can still say
      // "unverified" just after the code was accepted. The database decides.
      const fresh = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { emailVerified: true },
      })
      if (fresh?.emailVerified) return next()
      res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Verify your email to continue',
      })
    } catch (lookupError) {
      next(lookupError)
    }
  })
}
