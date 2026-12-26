import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { bearer } from "better-auth/plugins"
import { env } from "../config/env.js"
import { prisma } from "./prisma.js"
import { sendPasswordResetEmail } from "./email.js"

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql"
  }),
  secret: env.betterAuthSecret,
  baseURL: env.betterAuthUrl,
  trustedOrigins: [
    ...env.frontendOrigins,
    ...env.nativeAppOrigins,
    ...env.trustedOriginPatterns,
  ],
  // The Android app cannot keep a cross-site cookie in its webview. Sign-in answers
  // with a `set-auth-token` header; the app stores it and sends it back as
  // `Authorization: Bearer <token>`, which this plugin reads as the session.
  plugins: [bearer()],
  emailAndPassword: {
    enabled: true,
    // Verification is by emailed code (routes/otpRoutes.js) and enforced in
    // middleware/requireSession.js, so sign-in itself stays open.
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail(user.email, url)
    },
  },
  // Cross-site cookies needed when frontend (Vercel) and API (Railway) differ
  ...(env.nodeEnv === 'production'
    ? {
        advanced: {
          defaultCookieAttributes: {
            sameSite: 'none',
            secure: true,
          },
        },
      }
    : {}),
  session: {
    expiresIn: 60 * 60 * 24 * 7,        // 7 days
    updateAge: 60 * 60 * 24,             // refresh every 1 day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60
    }
  },
  user: {
    additionalFields: {
      firstName: { type: "string", required: true },
      lastName:  { type: "string", required: true }
    }
  }
})
