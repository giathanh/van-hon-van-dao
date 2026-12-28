// The one place that says where donations go. Everything here is public: it ships to every visitor.
export interface Account {
  bank: string;
  number: string;
  holder: string;
  /** Suggested transfer message. */
  note: string;
  /** The QR picture, a file in this folder: `new URL('./qr.png', import.meta.url).href`. */
  qr: string;
  /** Made-up details: the page warns visitors not to send money. */
  demo?: boolean;
}

/** `null`: the page says donations are not open yet. */
// Demo values for now. Replace all of them, the picture included, and drop `demo` before going live.
export const ACCOUNT: Account | null = {
  bank: 'Ngân hàng Demo',
  number: '0000000000',
  holder: 'TAI KHOAN DEMO',
  note: 'Ung ho Van Hon Van Dao',
  qr: new URL('./qr-demo.svg', import.meta.url).href,
  demo: true,
};
