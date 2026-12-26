import { Resend } from 'resend'
import { env } from '../config/env.js'
import { emailText, translateAlert } from './alertEmailText.js'

let resend = null

const getResend = () => {
  if (!env.resendApiKey) {
    throw new Error(
      'RESEND_API_KEY is not set. Add it to your environment to send emails.'
    )
  }

  if (!resend) {
    resend = new Resend(env.resendApiKey)
  }

  return resend
}

const FROM_ADDRESS = env.resendFromEmail

export const sendVerificationEmail = async (email, otp) => {
  try {
    const { data, error } = await getResend().emails.send({
      from: FROM_ADDRESS,
      to: email,
      subject: 'Your FasalAI Verification Code',
      html: `
        <div style="margin:0;padding:0;background-color:#f4f6f4;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f4;padding:32px 0;">
            <tr>
              <td align="center">
                <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">

                  <!-- Header -->
                  <tr>
                    <td style="background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);padding:32px;text-align:center;">
                      <div style="font-size:28px;font-weight:700;color:#ffffff;letter-spacing:-0.5px;">
                        FasalAI
                      </div>
                      <div style="font-size:12px;font-weight:600;color:#dcfce7;letter-spacing:2px;margin-top:6px;">
                        AGRICULTURAL ADVISORY
                      </div>
                    </td>
                  </tr>

                  <!-- Body -->
                  <tr>
                    <td style="padding:40px 40px 32px;text-align:center;">
                      <div style="font-size:40px;line-height:1;margin-bottom:16px;">📧</div>
                      <h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#111827;">
                        Verify Your Email
                      </h1>
                      <p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#4b5563;">
                        Use the code below to verify your FasalAI account.<br />
                        This code expires in 10 minutes.
                      </p>

                      <!-- OTP -->
                      <div style="display:inline-block;background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:18px 40px;">
                        <span style="font-size:34px;font-weight:700;letter-spacing:10px;color:#15803d;">
                          ${otp}
                        </span>
                      </div>

                      <p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#9ca3af;">
                        If you didn't create a FasalAI account, ignore this email.
                      </p>
                    </td>
                  </tr>

                  <!-- Footer -->
                  <tr>
                    <td style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #f0f0f0;">
                      <p style="margin:0;font-size:12px;color:#9ca3af;">
                        © 2026 FasalAI — Smart Farming for Pakistan 🌾
                      </p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </div>
      `
    })

    if (error) {
      throw error
    }

    return { emailSent: true, data }
  } catch (error) {
    const message = error?.message || 'Failed to send verification email'
    const fallback = env.nodeEnv !== 'production' || error?.statusCode === 422 || error?.statusCode === 403

    if (fallback) {
      console.warn(`[email] Falling back to local OTP delivery: ${message}`)
      return { emailSent: false, debugCode: otp, fallbackReason: message }
    }

    throw new Error(message)
  }
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/**
 * Emails the link that opens the reset-password page. Never throws: Better Auth
 * answers the same whether or not the address has an account, and a mail failure
 * must not change that. Outside production the link is also logged, so the flow
 * can be tested without a mail sender.
 */
export const sendPasswordResetEmail = async (email, url) => {
  if (env.nodeEnv !== 'production') {
    console.log(`[email] Password reset link for ${email}: ${url}`)
  }
  try {
    const { error } = await getResend().emails.send({
      from: FROM_ADDRESS,
      to: email,
      subject: 'Reset your FasalAI password',
      html: `
        <div style="margin:0;padding:32px 0;background-color:#f4f6f4;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" align="center" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);padding:32px;text-align:center;font-size:28px;font-weight:700;color:#ffffff;">
                FasalAI
              </td>
            </tr>
            <tr>
              <td style="padding:40px;text-align:center;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#111827;">Reset your password</h1>
                <p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#4b5563;">
                  Press the button below to choose a new password. This link works for 1 hour.
                </p>
                <a href="${escapeHtml(url)}" style="display:inline-block;background-color:#15803d;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 32px;border-radius:10px;">
                  Choose a new password
                </a>
                <p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#9ca3af;">
                  If you didn't ask to reset your password, ignore this email. Your password stays the same.
                </p>
              </td>
            </tr>
          </table>
        </div>
      `,
    })
    if (error) throw error
    return { emailSent: true }
  } catch (error) {
    console.warn(`[email] Password reset email not sent: ${error?.message || error}`)
    return { emailSent: false }
  }
}

const ALERT_COLOURS = { red: '#b91c1c', amber: '#b45309' }

/**
 * The warning email as HTML, in the user's language ("en", "ur", "sd"; right to left
 * for the last two). Exported for tests; all forecast text is escaped.
 */
export function weatherAlertHtml({ firstName, place, alerts, settingsUrl, lang = 'en' }) {
  const text = emailText(lang)
  const rtl = text.dir === 'rtl'
  const side = rtl ? 'right' : 'left'
  const rows = alerts
    .map((alert) => translateAlert(alert, lang))
    .map(
      (alert) => `
            <tr>
              <td style="padding:14px 16px;border-${side}:4px solid ${ALERT_COLOURS[alert.severity] || ALERT_COLOURS.amber};background-color:#f9fafb;text-align:${side};">
                <div style="font-size:15px;font-weight:700;color:#111827;">${escapeHtml(alert.title)}${alert.day ? ` · ${escapeHtml(alert.day)}` : ''}</div>
                <div style="margin-top:4px;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(alert.description)}</div>
              </td>
            </tr>
            <tr><td style="height:10px;"></td></tr>`,
    )
    .join('')
  return `
        <div dir="${text.dir}" lang="${escapeHtml(lang)}" style="margin:0;padding:32px 0;background-color:#f4f6f4;font-family:${rtl ? "'Noto Nastaliq Urdu','Noto Naskh Arabic',Tahoma," : ''}'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" dir="${text.dir}" width="600" cellpadding="0" cellspacing="0" align="center" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);padding:28px 32px;font-size:24px;font-weight:700;color:#ffffff;text-align:${side};">
                FasalAI
              </td>
            </tr>
            <tr>
              <td style="padding:32px;text-align:${side};">
                <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#111827;">${escapeHtml(text.fill(text.heading, { place }))}</h1>
                <p style="margin:0 0 20px;font-size:15px;line-height:${rtl ? 2 : 1.6};color:#4b5563;">
                  ${escapeHtml(firstName ? text.fill(text.introNamed, { name: firstName }) : text.intro)}
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
                </table>
                <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#6b7280;">
                  ${escapeHtml(text.source)}
                </p>
                <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#9ca3af;">
                  ${escapeHtml(text.why)}
                  <a href="${escapeHtml(settingsUrl)}" style="color:#15803d;">${escapeHtml(text.turnOff)}</a>
                </p>
              </td>
            </tr>
          </table>
        </div>
      `
}

/**
 * Emails the weather warnings for a user's district. Resolves to true when the mail
 * service accepted it. Never throws: one failed address must not stop the run.
 */
export const sendWeatherAlertEmail = async (email, { firstName, place, alerts, lang = 'en' }) => {
  const text = emailText(lang)
  const titles = alerts.map((alert) => translateAlert(alert, lang).title).join(', ')
  try {
    const { error } = await getResend().emails.send({
      from: FROM_ADDRESS,
      to: email,
      subject: text.fill(text.subject, { place, titles }),
      html: weatherAlertHtml({ firstName, place, alerts, lang, settingsUrl: `${env.frontendUrl}/settings` }),
    })
    if (error) throw error
    return true
  } catch (error) {
    console.warn(`[email] Weather alert email not sent: ${error?.message || error}`)
    return false
  }
}
