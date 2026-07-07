// moderation.js — minimal user-generated-content safety for App Store guideline 1.2.
// Covers: content filter, block + mute (text AND voice), and report-to-server.
// Drop this file in client/js/ and wire the 5 hookups (see XYPHOS-7-Moderation.md).

const BLOCK_KEY = 'xy7_blocked';
export const blocked = new Map(JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]')); // id -> name
function persist() { localStorage.setItem(BLOCK_KEY, JSON.stringify([...blocked])); }

export const isBlocked = (id) => id != null && blocked.has(id);
export function blockUser(id, name) { if (id != null) { blocked.set(id, name || '?'); persist(); } }
export function unblockUser(id) { blocked.delete(id); persist(); }

// --- content filter: mask a basic profanity/slur list. Extend as you see fit. ---
const BAD = ['fuck','shit','bitch','cunt','nigger','faggot','retard','asshole',
             'dick','whore','slut','bastard'];
const RE = new RegExp('\\b(' + BAD.join('|') + ')\\b', 'gi');
export function filterText(s) {
  return String(s || '').replace(RE, (w) => w[0] + '*'.repeat(Math.max(1, w.length - 1)));
}

// --- report: send to server, which logs it (and can ping your Discord/email). ---
export function reportUser(net, id, name, msg) {
  net.send({ t: 'report', id, name, msg });
}

// --- optional: render a "Blocked players" manager (drop into the pause menu). ---
export function renderBlockList(container) {
  container.innerHTML = '';
  if (!blocked.size) { container.textContent = 'No blocked players.'; return; }
  for (const [id, name] of blocked) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;gap:8px;margin:4px 0';
    row.append(Object.assign(document.createElement('span'), { textContent: name }));
    const u = Object.assign(document.createElement('button'), { textContent: 'unblock' });
    u.onclick = () => { unblockUser(id); renderBlockList(container); };
    row.appendChild(u);
    container.appendChild(row);
  }
}

// --- first-launch community rules gate (App Store guideline 1.2, #4) ---
// Shows once; records agreement in localStorage. Call at startup.
export function showRulesGate() {
  if (localStorage.getItem('xy7_agreed')) return;
  const ov = document.createElement('div');
  ov.style.cssText = `position:fixed;inset:0;z-index:99999;display:flex;align-items:center;
    justify-content:center;background:rgba(4,2,10,0.92);backdrop-filter:blur(4px);
    font-family:'Courier New',monospace;color:#c8fff5;padding:24px;box-sizing:border-box`;
  const box = document.createElement('div');
  box.style.cssText = `max-width:440px;border:1px solid #23e8d0;border-radius:12px;
    background:#0b0620;box-shadow:0 0 40px rgba(35,232,208,0.35);padding:26px 24px;box-sizing:border-box`;
  box.innerHTML = `
    <h2 style="margin:0 0 12px;color:#35e6d2;letter-spacing:2px;font-size:20px">COMMUNITY RULES</h2>
    <p style="line-height:1.5;font-size:14px;color:#a8f0e6;margin:0 0 8px">
      XYPHOS-7 has live text and voice chat. By entering, you agree to:</p>
    <ul style="line-height:1.6;font-size:14px;color:#a8f0e6;margin:0 0 10px;padding-left:18px">
      <li>No harassment, hate speech, threats, or sexual content.</li>
      <li>No spam or sharing anyone's personal information.</li>
    </ul>
    <p style="line-height:1.5;font-size:13px;color:#7fd9cd;margin:0">
      You can report (&#9873;) and block any player &mdash; blocking mutes their chat
      and voice. Reports are reviewed and abusive players removed.</p>`;
  const btn = document.createElement('button');
  btn.textContent = 'I AGREE \u2014 ENTER';
  btn.style.cssText = `margin-top:16px;width:100%;padding:12px;border:none;border-radius:8px;
    background:#23e8d0;color:#042418;font-weight:bold;font-size:15px;cursor:pointer;
    font-family:inherit;letter-spacing:1px`;
  btn.onclick = () => { localStorage.setItem('xy7_agreed', '1'); ov.remove(); };
  box.appendChild(btn);
  ov.appendChild(box);
  (document.body || document.documentElement).appendChild(ov);
}
