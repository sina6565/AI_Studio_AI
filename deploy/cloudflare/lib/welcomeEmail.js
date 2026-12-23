/**
 * Welcome email adapter (free tiers): Brevo (300/day) or Resend (3,000/month).
 * WELCOME_EMAIL_PROVIDER = brevo | resend, WELCOME_EMAIL_API_KEY, WELCOME_EMAIL_FROM
 * (a sender verified with the provider), optional WELCOME_EMAIL_FROM_NAME,
 * WELCOME_EMAIL_REPLY_TO, SITE_URL. Anything missing → no-op (sent: false).
 */
const COPY = {
  en: {
    subject: "You're on the SINA AI STUDIO early-access list ✦",
    hello: 'Welcome to SINA AI STUDIO',
    body: [
      'Thank you for joining early access. Your place on the list is saved.',
      'For the next days we reveal one SINA capability a day — film, games, characters, 3D worlds, music, voice and websites, all from a single idea.',
      'On launch day we will send your free early-access invitation to this address.',
    ],
    cta: 'Follow the launch',
    foot: 'You received this because you registered for early access. Reply "unsubscribe" and we will remove you.',
  },
  fa: {
    subject: 'نام شما در فهرست دسترسی زودهنگام سینا استودیو ثبت شد ✦',
    hello: 'به سینا استودیو خوش آمدید',
    body: [
      'ممنون که برای دسترسی زودهنگام ثبت‌نام کردید. جای شما در فهرست ذخیره شد.',
      'در روزهای پیش رو هر روز یکی از توانایی‌های سینا را رونمایی می‌کنیم — فیلم، بازی، شخصیت، جهان سه‌بعدی، موسیقی، صدا و وب‌سایت، همه از یک ایده.',
      'روز رونمایی، دعوت‌نامهٔ دسترسی رایگان را به همین نشانی می‌فرستیم.',
    ],
    cta: 'دنبال کردن رونمایی',
    foot: 'این ایمیل را دریافت کردید چون برای دسترسی زودهنگام ثبت‌نام کرده‌اید. اگر نمی‌خواهید، به این ایمیل با «لغو» پاسخ دهید.',
  },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderWelcome(locale, siteUrl = 'https://sina-ai-studio.pages.dev') {
  const c = COPY[locale === 'fa' ? 'fa' : 'en'];
  const rtl = locale === 'fa';
  const link = `${siteUrl.replace(/\/$/, '')}/launch${rtl ? '?lang=fa' : ''}`;
  const html = `<!doctype html><html lang="${rtl ? 'fa' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><body style="margin:0;background:#04060f;color:#eef1ff;font-family:${rtl ? 'Vazirmatn,Tahoma' : 'Segoe UI,Arial'},sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#0b0f24;border:1px solid #6b5420;border-radius:20px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px;text-align:${rtl ? 'right' : 'left'}">
<div style="font:700 13px/1 Arial,sans-serif;letter-spacing:4px;color:#f5c451" dir="ltr">SINA AI STUDIO</div>
<h1 style="margin:16px 0 12px;font-size:24px;color:#ffffff">${esc(c.hello)}</h1>
${c.body.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.7;color:#d8ddf5">${esc(p)}</p>`).join('')}
<p style="margin:24px 0"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#f5c451;color:#1a1204;font-weight:700;text-decoration:none">${esc(c.cta)}</a></p>
<p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#8a90ad">${esc(c.foot)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `${c.hello}\n\n${c.body.join('\n\n')}\n\n${c.cta}: ${link}\n\n${c.foot}`;
  return { subject: c.subject, html, text };
}

export async function sendWelcome(env, entry, fetchImpl = fetch) {
  const provider = String(env.WELCOME_EMAIL_PROVIDER || '').toLowerCase();
  const key = env.WELCOME_EMAIL_API_KEY;
  const from = env.WELCOME_EMAIL_FROM;
  if (!provider || !key || !from) return { sent: false, provider: provider || 'none', error: 'not_configured' };
  const name = env.WELCOME_EMAIL_FROM_NAME || 'SINA AI STUDIO';
  const { subject, html, text } = renderWelcome(entry.locale, env.SITE_URL);
  let res;
  if (provider === 'brevo') {
    res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: from, name },
        to: [{ email: entry.email }],
        subject, htmlContent: html, textContent: text,
        ...(env.WELCOME_EMAIL_REPLY_TO ? { replyTo: { email: env.WELCOME_EMAIL_REPLY_TO } } : {}),
        tags: ['waitlist-welcome'],
      }),
    });
  } else if (provider === 'resend') {
    res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: `${name} <${from}>`, to: [entry.email], subject, html, text,
        ...(env.WELCOME_EMAIL_REPLY_TO ? { reply_to: env.WELCOME_EMAIL_REPLY_TO } : {}),
      }),
    });
  } else {
    return { sent: false, provider, error: 'unknown_provider' };
  }
  return res.ok ? { sent: true, provider } : { sent: false, provider, error: `http_${res.status}` };
}
