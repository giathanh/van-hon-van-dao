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

async function send(to: string, subject: string, textContent: string) {
  const { key, from } = env();
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key!, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      sender: { email: from, name: 'Vạn Hồn Vấn Đạo' },
      to: [{ email: to }],
      subject,
      textContent,
    }),
  });
  if (!r.ok) throw new Error(`Brevo answered ${r.status}`);
}

// The token sits after '#', which browsers never send, so it stays out of server logs and Referer headers.
export const sendResetMail = (to: string, token: string) => send(to, 'Đặt lại mật khẩu Vạn Hồn Vấn Đạo',
  `Mở liên kết này để đặt mật khẩu mới. Liên kết chỉ dùng được một lần, trong 30 phút:\n\n${env().appUrl}/#reset=${token}\n\n`
  + 'Nếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu vẫn giữ nguyên.');

export const sendVerifyMail = (to: string, token: string) => send(to, 'Xác nhận email Vạn Hồn Vấn Đạo',
  `Mở liên kết này để xác nhận email của tài khoản. Liên kết chỉ dùng được một lần, trong 24 giờ:\n\n${env().appUrl}/#verify=${token}\n\n`
  + 'Nếu bạn không tạo tài khoản này, hãy bỏ qua thư và đừng mở liên kết.');
