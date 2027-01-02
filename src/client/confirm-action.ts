/** Keep the game behind the dialog inert. Escape and Enter on the default button both cancel. */
export function confirmAction(message: string, accept: string, cancel = 'Để sau'): Promise<boolean> {
  const box = document.createElement('dialog');
  box.className = 'men confirm-action';
  box.setAttribute('aria-label', accept);
  const text = document.createElement('p');
  text.id = 'action-warning';
  text.textContent = message;
  box.setAttribute('aria-describedby', text.id);
  const buttons = document.createElement('div');
  buttons.className = 'nut';
  const no = document.createElement('button'), yes = document.createElement('button');
  no.className = 'phu'; no.textContent = cancel;
  yes.className = 'lam'; yes.textContent = accept;
  no.onclick = () => box.close();
  yes.onclick = () => box.close('yes');
  buttons.append(no, yes);
  box.append(text, buttons);
  box.onkeydown = event => event.stopPropagation();
  document.body.append(box);
  return new Promise(resolve => {
    box.onclose = () => { box.remove(); resolve(box.returnValue === 'yes'); };
    box.showModal();
    no.focus();
  });
}
