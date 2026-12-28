/** Asks the server whether the donate page is open. No answer counts as closed, so payment details never show by mistake. */
export const donateOpen = (): Promise<boolean> => fetch('/api/donate', { cache: 'no-store' })
  .then(async r => r.ok && (await r.json()).enabled === true)
  .catch(() => false);
