// The HUD has seven font sizes and one look for whatever is chosen; both live in one place of hud.css.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/client/hud.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\{[^}]*\}/g, '');

test('every font size is one of the seven variables, except the name of the game', () => {
  assert.deepEqual([...css.matchAll(/--co-(\d+):(\d+)px/g)].map(([, name, px]) => (assert.equal(name, px), +px)), [10, 12, 14, 16, 18, 22, 28]);
  for (const [rule, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g))
    for (const [, value] of body.matchAll(/(?:^|;)\s*font(?:-size)?:([^;]*)/g))
      assert.ok(/var\(--co-\d+\)|^inherit/.test(value) || selector.trim() === '.brand h1', rule);
});

test('one rule draws the chosen tab, slot or button', () => {
  const rules = [...css.matchAll(/([^{}]*\[aria-pressed=true\][^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => !/\] b$/.test(selector));
  assert.equal(rules.length, 2, rules.map((r) => r[1]).join());
  assert.match(rules[1][2], /content:"✓"/); // told apart without colour
});

// Whatever is pressed or typed in has one corner, cards and small panels the other. These keep their own, with the reason.
const OWN_CORNER: Record<string, string> = {
  // the wooden frame is the corner; a rounder ground leaves a gap inside it
  ':is(#system,.to,.thoai,#more,.card,.ban-lon,.giai,#logout,.confirm-action).men': '4px', ':is(.viec,.than,.ru).men': '4px',
  // bars and lines
  '.do': '2px', '.do i': '1px', '.thanh::before,.thanh::after': '2px', '#chat-tabs [aria-selected=true]::after': '2px', '#loading-bar': '6px',
  // the portrait mount and its gold corners
  '.mat': '5px', '.mat::before': '6px 0 0', '.mat::after': '0 0 6px', '.mat span': '2px',
  // pills; on a phone held sideways 4px of the chip is a clear border
  '.boss p': '12px', '.chip': '14px 22px', '#system .chip': '8px', '.chu em': '9px', '.hoso-hinh em': '9px', '.cho-nhan': '9px', '.the.con button': '14px',
  // tags, key caps and lines of the chat
  '.ban-do i': '3px', '.canh': '2px', '.phim kbd': '3px', '.announce b': '2px', '#chatlog': '4px', '#chatlog>.moi': '4px', '#chatlog .tin-he b': '4px',
  // on a phone the picture inside draws the tablet
  '.bai,.bai.lon': '0',
};

test('every corner is one of the two variables, a circle, or a listed exception', () => {
  assert.match(css, /--bo-nut:6px;--bo-the:10px/);
  assert.match(css, /(?:^|\})\s*button\{[^}]*border-radius:var\(--bo-nut\)/);
  assert.match(css, /(?:^|\})\s*input,select,textarea\{[^}]*border-radius:var\(--bo-nut\)/);
  const own: Record<string, string> = {};
  for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g))
    for (const [, value] of body.matchAll(/(?:^|;)\s*border(?:-[a-z]+){0,2}-radius:([^;]*)/g))
      if (!/var\(--bo-(?:nut|the)\)/.test(value) && value !== '50%') own[selector.trim()] = [own[selector.trim()], value].filter(Boolean).join(' ');
  assert.deepEqual(own, OWN_CORNER);
});
