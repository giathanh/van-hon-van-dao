import { Conversations } from './chat-state';

type Channel = 'world' | 'guild' | 'friend';
type Contacts = { name: string; friends: string[]; guildId?: string | null; blocked?: string[] };
type Message = { channel: Channel; from: string; to?: string; text: string; guildId?: string };

export function mountChat() {
  const element = (id: string) => document.getElementById(id)!;
  const channel = element('chat-channel') as HTMLSelectElement;
  const friend = element('chat-friend') as HTMLSelectElement;
  const recipient = element('chat-recipient');
  const input = element('chatinput') as HTMLInputElement;
  const log = element('chatlog');
  const news = element('sale-news');
  let hideNews: number, newsCount = 0, newsRow: HTMLElement | undefined;
  const button = element('chattoggle');
  const labels = ['Thế giới', 'Bang hội', 'Bạn bè'];
  const state = new Conversations<HTMLElement>();
  const { unread, lines } = state;
  let contacts: Contacts = { name: '', friends: [] };
  let open = true, sequence = 0;

  function indicators() {
    const mark = (label: string, active: boolean) => active ? '● ' + label : label;
    Array.from(channel.options).forEach((option, i) => {
      option.textContent = mark(labels[i], i === 2
        ? [...unread].some(key => key.startsWith('friend:')) : unread.has(option.value));
    });
    for (const option of Array.from(friend.options)) {
      if (option.value) option.textContent = mark(option.value, unread.has('friend:' + option.value));
    }
    element('chatdot').hidden = !unread.size;
    button.setAttribute('aria-label', unread.size ? 'Khung chat, có tin mới' : 'Khung chat');
  }

  function render() {
    const visible = [...lines.get('system') ?? [], ...lines.get(state.current) ?? []];
    log.replaceChildren(...visible.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order)));
    if (open && log.getClientRects().length) state.read();
    indicators();
    log.scrollTop = log.scrollHeight;
  }

  new ResizeObserver(() => {
    if (open && log.getClientRects().length) {
      state.read();
      indicators();
      log.scrollTop = log.scrollHeight;
    }
  }).observe(log);

  function select() {
    recipient.hidden = channel.value !== 'friend';
    element('chat-name').textContent = recipient.hidden ? '' : friend.value || 'Chọn bạn';
    const current = recipient.hidden ? channel.value : 'friend:' + friend.value;
    const reason = current === 'guild' && !contacts.guildId ? 'Hãy vào bang để trò chuyện'
      : current === 'friend:' ? (contacts.friends.length ? 'Chọn người nhận' : 'Hãy thêm bạn trước') : '';
    input.disabled = (element('chatsend') as HTMLButtonElement).disabled =
      (element('chatemo') as HTMLButtonElement).disabled = !!reason;
    input.placeholder = reason || (current === 'world' ? 'Nhắn cả thế giới' : current === 'guild' ? 'Nhắn trong bang' : 'Nhắn ' + friend.value);
    input.setAttribute('aria-label', input.placeholder);
    input.value = state.select(current, input.value);
    render();
  }
  channel.onchange = friend.onchange = select;

  function append(key: string, label: string, text: string, sender?: string) {
    // Another player's name is a button: it takes the player to blocking and reporting with that name filled in.
    const row = document.createElement('div'), name = document.createElement(sender ? 'button' : 'b');
    if (sender) {
      row.dataset.from = sender;
      name.className = 'ten-chat';
      name.title = 'Chặn hoặc báo cáo ' + sender;
      (name as HTMLButtonElement).type = 'button';
      name.onclick = () => window.dispatchEvent(new CustomEvent('cuutieu-player', { detail: sender }));
    }
    row.dataset.order = String(++sequence);
    if (key === 'system') row.className = 'tin-he';
    name.textContent = label;
    row.append(name, document.createTextNode(' ' + text));
    state.append(key, row, !!element('hud').hidden || (open && !!log.getClientRects().length));
    if (key === state.current || key === 'system') render();
    else indicators();
    return row;
  }
  (window as any).__sysLog = (text: string) => append('system', 'Hệ thống', text);

  function send() {
    const text = input.value.trim();
    if (!text || input.disabled) return;
    const emoji = element('emo');
    if (emoji.matches(':popover-open')) emoji.hidePopover();
    const detail = { channel: channel.value, text, ...(channel.value === 'guild' ? { guildId: contacts.guildId } : recipient.hidden ? {} : { to: friend.value }) };
    window.dispatchEvent(new CustomEvent('cuutieu-chat', { detail }));
    input.value = '';
  }
  element('chatsend').onclick = send;
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) { send(); input.blur(); }
  };

  return {
    economy(messages: string[]) {
      // A burst of offline deliveries occupies one history slot, even across multiple batches.
      const newlyUnread = (!open || !log.getClientRects().length) && !unread.has('system');
      if (!newsRow || newsRow !== log.lastElementChild || newlyUnread) newsRow = append('system', 'Giao dịch', '');
      for (const message of messages) {
        if (newsRow.childElementCount > 1) newsRow.append(document.createElement('br'));
        const line = document.createElement('span');
        line.textContent = message;
        newsRow.append(line);
      }
      log.scrollTop = log.scrollHeight;
      newsCount += messages.length;
      news.textContent = newsCount === 1 ? messages[0] : `Có ${newsCount} thông báo giao dịch. Xem trong khung chat.`;
      news.hidden = false;
      clearTimeout(hideNews);
      hideNews = window.setTimeout(() => { news.hidden = true; newsRow = undefined; newsCount = 0; }, 5000);
    },
    announce(label: string, text: string) { append('system', label, text); },
    toggle(value: boolean) { open = value; render(); },
    isFriend: (name: string) => contacts.friends.includes(name),
    /** Turns to the private conversation with a friend. */
    talkTo(name: string) {
      channel.value = 'friend'; friend.value = name;
      select(); input.focus();
    },
    contacts(next: Contacts) {
      if (contacts.guildId !== next.guildId) {
        state.clearGuild();
        if (state.current === 'guild') input.value = '';
      }
      contacts = next;
      // A block also takes back what was already on screen, and a lost friend takes the private conversation along.
      const gone = (key: string) => key.startsWith('friend:') && !next.friends.includes(key.slice(7));
      if (gone(state.current)) input.value = '';
      state.prune(key => !gone(key), row => !next.blocked?.includes(row.dataset.from ?? ''));
      const previous = friend.value;
      friend.replaceChildren(new Option('Chọn bạn', ''), ...next.friends.map(name => new Option(name, name)));
      friend.value = next.friends.includes(previous) ? previous : '';
      select();
    },
    receive(message: Message) {
      const { channel, from, to, text } = message;
      if (channel === 'guild' && (!contacts.guildId || contacts.guildId !== message.guildId)) return;
      const peer = from === contacts.name ? to : from;
      if (channel === 'friend' && (!peer || !contacts.friends.includes(peer))) return;
      append(channel === 'friend' ? 'friend:' + peer : channel, from + ':', text, from === contacts.name ? undefined : from);
    },
    reset() {
      clearTimeout(hideNews); newsRow = undefined; newsCount = 0; news.hidden = true; news.textContent = '';
      state.reset();
      contacts = { name: '', friends: [] };
      friend.replaceChildren();
      channel.value = 'world';
      input.value = '';
      select();
    },
  };
}
