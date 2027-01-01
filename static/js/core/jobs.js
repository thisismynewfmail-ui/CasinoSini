// Tonight's three jobs and the house match, drawn the same way in the lobby and in
// the bar of every game.
import { $, el, icon, chips, fmt, esc } from './util.js';

/** How far along tonight is, 0 to 1, and how many rewards are waiting. */
export const jobProgress = b => b.quests.reduce((sum, q) => sum + q.done / q.target, 0) / b.quests.length;
export const jobsReady = b => b.ready + (b.match.ready ? 1 : 0);

export function paintJobs(list, card, board, { collect, visit, here }) {
  const { quests, match } = board;
  list.replaceChildren(...quests.map((q, i) => {
    const li = el('li', { class: `plate job ${q.claimed ? 'claimed' : q.complete ? 'ready' : ''}`, style: `--i:${i};--v:${q.done / q.target}`, html: `<div class="badge">${icon(q.claimed ? 'check' : q.icon)}</div><div class="what"><b>${esc(q.label)}</b><div class="bar"><i></i></div></div><em>${fmt(q.done)}<small>/${fmt(q.target)}</small></em>${chips(q.reward)}` });
    if (q.complete && !q.claimed) { const b = el('button', { class: 'go' }, 'Collect'); b.addEventListener('click', () => collect(q.id, b)); li.append(b); }
    else if (!q.claimed && q.game && q.game !== here) li.append(el('button', { class: 'btn', onclick: () => visit(q.game) }, 'Go there'));
    else li.append(el('span', { class: 'muted' }, q.claimed ? 'Collected' : q.game ? 'This game' : 'Any game'));
    return li;
  }));
  const v = match.total ? match.earned / match.total : 0;
  card.innerHTML = `<h3>House match</h3><div class="tubes" style="--v:${v}">
      <div class="tube"><div><i></i></div><b>${fmt(match.earned)}</b><span>You</span></div><div class="eq">${match.claimed ? icon('check') : '='}</div>
      <div class="tube house"><div><i></i></div><b>${fmt(match.earned)}</b><span>House</span></div></div>
    ${match.ready ? `<button class="go">Collect the match, ${fmt(match.total)}</button>` : `<p>${match.claimed ? 'Matched in full. New jobs tomorrow.' : match.earned ? `${fmt(match.total - match.earned)} to go and ${fmt(match.total)} more is yours.` : `Worth up to ${fmt(match.total)} on top.`}</p>`}`;
  const b = $('.go', card); b?.addEventListener('click', () => collect('match', b));
}
