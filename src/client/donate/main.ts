import './donate.css';
import { ACCOUNT, type Account } from './info';

const status = document.getElementById('status')!;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};

/** A value with its copy button. Where the clipboard is refused the text ends up selected, ready to copy by hand. */
function copyable(label: string, value: string) {
  const text = el('span', value), button = el('button', 'Sao chép'), cell = el('dd');
  button.type = 'button';
  button.setAttribute('aria-label', `Sao chép ${label.toLowerCase()}`);
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = `Đã chép ${label.toLowerCase()}.`;
    } catch {
      getSelection()?.selectAllChildren(text);
      status.textContent = `Không chép tự động được. ${label} đã được bôi đen, hãy chép tay.`;
    }
  };
  cell.append(text, button);
  return [el('dt', label), cell];
}

function show({ bank, number, holder, note, qr, demo }: Account) {
  const picture = el('img'), list = el('dl');
  picture.src = qr;
  picture.alt = `Mã QR chuyển khoản tới ${holder}, ${bank}, số tài khoản ${number}`;
  list.append(el('dt', 'Ngân hàng'), el('dd', bank), ...copyable('Số tài khoản', number),
    el('dt', 'Chủ tài khoản'), el('dd', holder), ...copyable('Nội dung chuyển khoản', note));
  const box = document.getElementById('account')!;
  box.replaceChildren(picture, list);
  if (demo) {
    const warning = el('p', 'Đây là thông tin demo, vui lòng không chuyển tiền.');
    warning.className = 'demo';
    box.prepend(warning);
  }
}

if (ACCOUNT) show(ACCOUNT);
