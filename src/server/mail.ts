// Transactional email through Brevo's HTTPS API: Render's free plan blocks the SMTP ports.
const env = () => ({
  key: process.env.BREVO_API_KEY,
  from: process.env.MAIL_FROM,
  // Never taken from the request: a forged Host header would send the reset token to another site.
  appUrl: (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, ''),
});

export function mailReady() {
  const { key, from, appUrl } = env();
  return Boolean(key && from && appUrl);
}

export async function sendResetMail(to: string, token: string) {
  const { key, from, appUrl } = env();
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key!, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      sender: { email: from, name: 'Vạn Hồn Vấn Đạo' },
      to: [{ email: to }],
      subject: 'Đặt lại mật khẩu Vạn Hồn Vấn Đạo',
      // The token sits after '#', which browsers never send, so it stays out of server logs and Referer headers.
      textContent: `Mở liên kết này để đặt mật khẩu mới. Liên kết chỉ dùng được một lần, trong 30 phút:\n\n${appUrl}/#reset=${token}\n\n`
        + 'Nếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu vẫn giữ nguyên.',
    }),
  });
  if (!r.ok) throw new Error(`Brevo answered ${r.status}`);
}
