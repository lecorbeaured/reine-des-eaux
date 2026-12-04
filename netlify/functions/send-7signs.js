// Netlify Function: emails the free PDF (7 Signs guide or sample chapter) via Resend.
// Required env vars (Netlify → Site configuration → Environment variables):
//   RESEND_API_KEY  – Resend API key
//   RESEND_FROM_EMAIL (or FROM_EMAIL) – optional, e.g. "Know Mami Wata <guide@knowmamiwata.com>" (domain must be verified in Resend)
//   NOTIFY_EMAIL    – optional, your inbox: gets a copy of every signup (and failures) so none are lost
//   REPLY_TO        – optional, inbox that replies to the guide email go to
//   SITE_URL        – optional, defaults to https://knowmamiwata.com

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { success: false, error: 'Method not allowed' });

  let payload;
  try { payload = JSON.parse(event.body || '{}'); }
  catch { return json(400, { success: false, error: 'Invalid request' }); }

  const email = String(payload.email || '').trim();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return json(400, { success: false, error: 'Please enter a valid email address.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('send-7signs: RESEND_API_KEY is not set');
    return json(500, { success: false, error: 'Email service not configured' });
  }

  const site = (process.env.SITE_URL || 'https://knowmamiwata.com').replace(/\/$/, '');
  const from = process.env.RESEND_FROM_EMAIL || process.env.FROM_EMAIL || 'Know Mami Wata <guide@knowmamiwata.com>';

  const isSample = payload.type === 'sample';
  const item = isSample
    ? { subject: 'Your free sample chapter 🌊', title: 'Your Free Sample', file: '/files/mami-wata-sample.pdf', button: 'Download Your Free Sample' }
    : { subject: 'Your free guide: 7 Signs of a Spiritual Calling 🌊', title: '7 Signs of a Spiritual Calling', file: '/7-signs-spiritual-calling.pdf', button: 'Download the Free Guide' };
  const link = site + item.file;

  const html = `
  <div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:32px 24px;background:#0f3d33;color:#e8f1ee;border-radius:12px">
    <h1 style="color:#d4af37;font-size:24px;margin:0 0 16px">${esc(item.title)}</h1>
    <p style="font-size:16px;line-height:1.6">Thank you for reaching out. Your PDF is ready:</p>
    <p style="text-align:center;margin:28px 0">
      <a href="${esc(link)}" style="background:#f1c40f;color:#0f3d33;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:999px;display:inline-block">${esc(item.button)}</a>
    </p>
    <p style="font-size:14px;line-height:1.6;color:#b9cfc8">If the button doesn't work, copy this link into your browser:<br>${esc(link)}</p>
    <p style="font-size:12px;color:#8fb0a6;margin-top:28px">You received this because this address was entered at knowmamiwata.com.</p>
  </div>`;
  const text = `${item.title}\n\nDownload your PDF here:\n${link}\n\nYou received this because this address was entered at knowmamiwata.com.`;

  const resend = (msg) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(process.env.REPLY_TO ? { reply_to: process.env.REPLY_TO, ...msg } : msg),
  });

  // Copy to the site owner so every signup is recorded, even if delivery to the visitor fails.
  const notify = async (status) => {
    const to = process.env.NOTIFY_EMAIL;
    if (!to) return;
    try {
      await resend({
        from, to: [to],
        subject: `[${status}] ${isSample ? 'Sample' : '7 Signs'} signup: ${email}`,
        text: `Signup: ${email}\nGuide: ${isSample ? 'sample' : '7 Signs'}\nStatus: ${status}\nTime: ${new Date().toISOString()}`,
      });
    } catch (err) { console.error('send-7signs: notify failed', err); }
  };

  try {
    const res = await resend({ from, to: [email], subject: item.subject, html, text });
    if (!res.ok) {
      console.error('send-7signs: Resend error', res.status, await res.text());
      await notify('FAILED - send them the guide manually');
      return json(502, { success: false, error: 'Could not send email' });
    }
    await notify('sent');
    return json(200, { success: true });
  } catch (err) {
    console.error('send-7signs: request failed', err);
    await notify('FAILED - send them the guide manually');
    return json(502, { success: false, error: 'Could not send email' });
  }
};
