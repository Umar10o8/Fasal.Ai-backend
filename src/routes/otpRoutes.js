import { randomInt } from 'node:crypto'
import express from 'express'
import { prisma } from '../lib/prisma.js'
import { sendVerificationEmail } from '../lib/email.js'
import { env } from '../config/env.js'

const router = express.Router()

export const OTP_TTL_MS = 10 * 60 * 1000
export const RESEND_WAIT_MS = 60 * 1000
export const MAX_ATTEMPTS = 5

export const generateOTP = () => randomInt(100000, 1000000).toString()

const normalizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '')

/** Seconds until a new code may be sent, 0 when one may be sent now. `record` is the current code, if any. */
export function resendWaitSeconds(record, now = Date.now()) {
  if (!record || record.verified) return 0
  const issuedAt = record.expiresAt.getTime() - OTP_TTL_MS
  return Math.max(0, Math.ceil((issuedAt + RESEND_WAIT_MS - now) / 1000))
}

// POST /api/otp/send
router.post('/send', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email)
    if (!email) return res.status(400).json({ message: 'Email required' })

    // Only accounts waiting for verification get a code; the answer is the same either
    // way, so this endpoint cannot be used to find out who has an account or to mail strangers.
    const user = await prisma.user.findUnique({ where: { email }, select: { emailVerified: true } })
    if (!user) return res.status(200).json({ message: 'OTP sent successfully', emailSent: true })
    if (user.emailVerified) {
      return res.status(200).json({ message: 'Email already verified', emailSent: false, alreadyVerified: true })
    }

    const existing = await prisma.oTPVerification.findUnique({ where: { email } })
    const wait = resendWaitSeconds(existing)
    if (wait > 0) {
      return res.status(429).json({
        message: `Please wait ${wait} seconds before asking for a new code.`,
        retryAfter: wait,
      })
    }

    const otp = generateOTP()
    const expiresAt = new Date(Date.now() + OTP_TTL_MS)

    await prisma.oTPVerification.upsert({
      where: { email },
      update: { otp, expiresAt, verified: false, attempts: 0 },
      create: { email, otp, expiresAt, verified: false },
    })

    const result = await sendVerificationEmail(email, otp)

    const response = {
      message: result.emailSent
        ? 'OTP sent successfully'
        : 'Verification code generated, but email delivery failed. Check the mail provider and verified sender configuration.',
      emailSent: result.emailSent,
    }
    if (env.nodeEnv !== 'production' && result.debugCode) {
      response.otp = result.debugCode
    }
    res.status(200).json(response)
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to send OTP' })
  }
})

// POST /api/otp/verify
router.post('/verify', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email)
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : ''
    if (!email || !otp) return res.status(400).json({ message: 'Email and OTP required' })

    const record = await prisma.oTPVerification.findUnique({ where: { email } })

    if (!record) return res.status(404).json({ message: 'No OTP found for this email' })
    if (record.verified) return res.status(400).json({ message: 'Email already verified' })
    if (new Date() > record.expiresAt) return res.status(400).json({ message: 'OTP expired. Request a new one.' })
    if (record.attempts >= MAX_ATTEMPTS) {
      return res.status(429).json({ message: 'Too many wrong codes. Request a new one.' })
    }

    if (record.otp !== otp) {
      await prisma.oTPVerification.update({ where: { email }, data: { attempts: { increment: 1 } } })
      const left = MAX_ATTEMPTS - record.attempts - 1
      return res.status(400).json({
        message: left > 0 ? `Invalid OTP code. ${left} attempts left.` : 'Too many wrong codes. Request a new one.',
      })
    }

    await prisma.$transaction([
      prisma.oTPVerification.update({ where: { email }, data: { verified: true } }),
      prisma.user.update({ where: { email }, data: { emailVerified: true } }),
    ])

    res.status(200).json({ message: 'Email verified successfully' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Verification failed' })
  }
})

export default router
