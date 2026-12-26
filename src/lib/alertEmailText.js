// The weather warning email in the three languages of the app. The warning wording
// matches the frontend dictionaries (weather.alerts.*).

export const EMAIL_LANGUAGES = ['en', 'ur', 'sd']

const TEXT = {
  en: {
    dir: 'ltr',
    subject: 'Weather warning for {place}: {titles}',
    heading: 'Weather warning for {place}',
    introNamed: 'Hello {name}, the 7-day forecast shows the following for your district.',
    intro: 'The 7-day forecast shows the following for your district.',
    source: 'Forecast from Open-Meteo. A forecast can be wrong, so check conditions in your own field before acting.',
    why: 'You get this email because weather warning emails are turned on in your FasalAI settings.',
    turnOff: 'Turn them off',
    alerts: {
      heat: { title: 'Heatwave warning', description: 'Temperatures up to {value}°C expected. Irrigate in the early morning or evening and watch for heat stress.' },
      frost: { title: 'Frost risk', description: 'Night temperatures down to {value}°C expected. Light irrigation in the evening can protect young crops.' },
      rain: { title: 'Rain likely', description: '{value}% chance of rain on {day}. Hold irrigation and avoid spraying before it.' },
      wind: { title: 'Strong winds', description: 'Wind up to {value} km/h from {day}. Support tall crops and postpone spraying.' },
    },
  },
  ur: {
    dir: 'rtl',
    subject: '{place} کے لیے موسم کا انتباہ: {titles}',
    heading: '{place} کے لیے موسم کا انتباہ',
    introNamed: 'السلام علیکم {name}، اگلے 7 دن کی پیشگوئی آپ کے ضلع کے لیے یہ بتاتی ہے۔',
    intro: 'اگلے 7 دن کی پیشگوئی آپ کے ضلع کے لیے یہ بتاتی ہے۔',
    source: 'پیشگوئی Open-Meteo سے لی گئی ہے۔ پیشگوئی غلط بھی ہو سکتی ہے، اس لیے کوئی قدم اٹھانے سے پہلے اپنے کھیت کی حالت خود دیکھ لیں۔',
    why: 'یہ ای میل آپ کو اس لیے ملی ہے کہ آپ کی FasalAI سیٹنگز میں موسم کے انتباہ کی ای میلز آن ہیں۔',
    turnOff: 'انہیں بند کریں',
    alerts: {
      heat: { title: 'شدید گرمی کا انتباہ', description: 'درجہ حرارت {value} ڈگری سینٹی گریڈ تک جانے کا امکان ہے۔ صبح سویرے یا شام کو پانی دیں اور فصل پر گرمی کے اثرات پر نظر رکھیں۔' },
      frost: { title: 'کورے کا خطرہ', description: 'رات کا درجہ حرارت {value} ڈگری سینٹی گریڈ تک گرنے کا امکان ہے۔ شام کو ہلکی آبپاشی نئی فصل کو بچا سکتی ہے۔' },
      rain: { title: 'بارش کا امکان', description: '{day} کو بارش کا امکان {value} فیصد ہے۔ اس سے پہلے آبپاشی روک دیں اور اسپرے نہ کریں۔' },
      wind: { title: 'تیز ہوائیں', description: '{day} سے ہوا کی رفتار {value} کلومیٹر فی گھنٹہ تک ہو سکتی ہے۔ لمبی فصلوں کو سہارا دیں اور اسپرے مؤخر کریں۔' },
    },
  },
  sd: {
    dir: 'rtl',
    subject: '{place} لاءِ موسم جي خبرداري: {titles}',
    heading: '{place} لاءِ موسم جي خبرداري',
    introNamed: 'السلام عليڪم {name}، ايندڙ 7 ڏينهن جي اڳڪٿي توهان جي ضلعي لاءِ هي ٻڌائي ٿي.',
    intro: 'ايندڙ 7 ڏينهن جي اڳڪٿي توهان جي ضلعي لاءِ هي ٻڌائي ٿي.',
    source: 'اڳڪٿي Open-Meteo کان ورتل آهي. اڳڪٿي غلط به ٿي سگهي ٿي، تنهنڪري ڪو قدم کڻڻ کان اڳ پنهنجي ٻنيءَ جي حالت پاڻ ڏسو.',
    why: 'هي اي ميل توهان کي ان ڪري ملي آهي جو توهان جي FasalAI سيٽنگن ۾ موسم جي خبرداريءَ جون اي ميلون آن آهن.',
    turnOff: 'انهن کي بند ڪريو',
    alerts: {
      heat: { title: 'سخت گرميءَ جي خبرداري', description: 'گرمي پد {value} ڊگري سينٽي گريڊ تائين ٿيڻ جو امڪان آهي. صبح سوير يا شام جو پاڻي ڏيو ۽ فصل تي گرميءَ جا اثر ڏسو.' },
      frost: { title: 'ڪَري جو خطرو', description: 'رات جو گرمي پد {value} ڊگري سينٽي گريڊ تائين گهٽجڻ جو امڪان آهي. شام جو هلڪي آبپاشي نون فصلن کي بچائي سگهي ٿي.' },
      rain: { title: 'برسات جو امڪان', description: '{day} تي برسات جو امڪان {value} سيڪڙو آهي. ان کان اڳ آبپاشي روڪيو ۽ اسپري نه ڪريو.' },
      wind: { title: 'تيز هوائون', description: '{day} کان هوا جي رفتار {value} ڪلوميٽر في ڪلاڪ تائين ٿي سگهي ٿي. ڊگهن فصلن کي سهارو ڏيو ۽ اسپري ملتوي ڪريو.' },
    },
  },
}

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match))

/** The email's fixed wording for a language; English for anything unknown. */
export function emailText(lang) {
  const text = TEXT[lang] || TEXT.en
  return { ...text, fill }
}

/** "Mon 28 Dec" in the email's language. `date` is "2026-12-28", local to the place. */
export function alertDay(date, lang) {
  if (!date) return ''
  // Western digits in every language, and day before month (some systems print Sindhi dates month first).
  const locale = { ur: 'ur-PK-u-nu-latn', sd: 'sd-PK-u-nu-latn' }[lang] || 'en-GB'
  const parts = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .formatToParts(new Date(`${date}T00:00:00Z`))
  const part = (type) => parts.find((p) => p.type === type)?.value || ''
  return `${part('weekday')} ${part('day')} ${part('month')}`.trim()
}

/**
 * One warning in the email's language. Falls back to the English text the forecast
 * came with when the warning is of a kind this file has no wording for.
 */
export function translateAlert(alert, lang) {
  const day = alertDay(alert.date, lang) || alert.dateLabel || ''
  const wording = (TEXT[lang] || TEXT.en).alerts[alert.id]
  if (!wording || alert.value === undefined || alert.value === null) {
    return { severity: alert.severity, title: alert.title, description: alert.description, day: alert.dateLabel || day }
  }
  return {
    severity: alert.severity,
    title: wording.title,
    description: fill(wording.description, { value: alert.value, day }),
    day,
  }
}
