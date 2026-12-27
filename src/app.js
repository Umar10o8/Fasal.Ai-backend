import express from 'express'
import morgan from 'morgan'
import { toNodeHandler } from 'better-auth/node'
import { env, isAllowedOrigin } from './config/env.js'
import { auth } from './lib/auth.js'
import rootRoutes from './routes/index.js'
import otpRoutes from './routes/otpRoutes.js'
import fieldRoutes from './routes/fieldRoutes.js'
import fertilizerRoutes from './routes/fertilizerRoutes.js'
import { diseaseRoutes, pestRoutes } from './routes/scanRoutes.js'
import weatherRoutes from './routes/weatherRoutes.js'
import analyticsRoutes from './routes/analyticsRoutes.js'
import profileRoutes from './routes/profileRoutes.js'
import cronRoutes from './routes/cronRoutes.js'
import adminRoutes, { adviceRoutes } from './routes/adminRoutes.js'
import profitRoutes from './routes/profitRoutes.js'
import { notFound, errorHandler } from './middleware/errorHandler.js'

const app = express()

// Helps diagnose Railway 502s: if this never appears when you curl the public URL, traffic is not reaching the container (port/domain mismatch).
app.use((req, _res, next) => {
  console.log(`[req] ${req.method} ${req.url}`)
  next()
})

// Railway healthchecks often hit `/` — must respond before any proxy timeout / restart loop
app.get('/', (_req, res) => {
  res.status(200).type('text').send('ok')
})

// Explicit CORS so headers apply even when Better Auth's node handler writes the response
app.use((req, res, next) => {
  const origin = req.headers.origin

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
    // Lets the Android app read its sign-in token (see lib/auth.js).
    res.setHeader('Access-Control-Expose-Headers', 'set-auth-token')
  }

  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET,POST,PUT,PATCH,DELETE,OPTIONS'
  )
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, X-CSRF-Token'
  )
  res.setHeader('Access-Control-Max-Age', '86400')

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204)
  }

  next()
})

// Better Auth handles all /api/auth/* routes automatically
// Must be registered before express.json() so the body is not consumed first
// Express 5 requires named wildcard syntax: /api/auth/{*any}
app.all('/api/auth/{*any}', toNodeHandler(auth))

app.use(express.json())
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'))

app.use('/api', rootRoutes)
app.use('/api/otp', otpRoutes)
app.use('/api/fields', fieldRoutes)
app.use('/api/fertilizer', fertilizerRoutes)
app.use('/api/disease', diseaseRoutes)
app.use('/api/pests', pestRoutes)
app.use('/api/weather', weatherRoutes)
app.use('/api/analytics', analyticsRoutes)
app.use('/api/profile', profileRoutes)
app.use('/api/cron', cronRoutes)
app.use('/api/advice', adviceRoutes)
app.use('/api/profit', profitRoutes)
app.use('/api/admin', adminRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
