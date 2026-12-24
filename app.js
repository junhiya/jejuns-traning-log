/*
 * 수련로그 화면
 *
 * 문항과 규칙은 gate.js에, 문지기에게 말을 거는 방법은 SURYEON(실제: live.js, 시험용: trial.js)에 있습니다.
 *   1. 도구      글자 다루기, 날짜, 저장 칸
 *   2. 드나들기  번호, 비밀번호, 저절로 잠그기
 *   3. 쓰는 칸   문항 그리기, 쓰다 만 글, 내기
 *   4. 전공의    내 기록, 쓰기, 고치기
 *   5. 지도전문의 쓴 글, 피드백, 면담, 제출현황, 월간 보고서(면담 가이드), 명단
 *   6. 화면 바꾸기
 */
const APP = (() => {
  'use strict';
  const { FORMS, ITEMS, LEVELS, EPA } = Gate;
  const app = document.getElementById('app');
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];

  /* ───────── 1. 도구 ───────── */

  // 쓴 글은 모두 esc를 거칩니다. 글에 <, > 가 있어도 글자 그대로 보입니다.
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
  const show = v => v == null || v === false || v === true ? '' : Array.isArray(v) ? v.map(show).join('') : v instanceof Html ? v.s : esc(v);
  const html = (p, ...v) => new Html(p.reduce((o, s, i) => o + s + (i < v.length ? show(v[i]) : ''), ''));
  const raw = s => new Html(s);

  const box = name => { // 기기에 적어 두는 칸. 막혀 있으면 화면이 떠 있는 동안만 기억합니다
    const mem = {};
    let s = null;
    try { s = window[name]; s.setItem('suryeon.t', '1'); s.removeItem('suryeon.t'); } catch (e) { s = null; }
    return {
      get(k) { try { return JSON.parse(s ? s.getItem('suryeon.' + k) : mem[k] || 'null'); } catch (e) { return null; } },
      set(k, v) {
        try {
          if (!s) { if (v == null) delete mem[k]; else mem[k] = JSON.stringify(v); }
          else if (v == null) s.removeItem('suryeon.' + k); else s.setItem('suryeon.' + k, JSON.stringify(v));
        } catch (e) { /* 칸이 가득 차도 화면은 그대로 씁니다 */ }
      },
      wipe() {
        Object.keys(mem).forEach(k => delete mem[k]);
        try { Object.keys(s).filter(k => k.startsWith('suryeon.')).forEach(k => s.removeItem(k)); } catch (e) { /* 없으면 그만 */ }
      }
    };
  };
  const keep = box('localStorage'), tab = box('sessionStorage'); // 계속 기억, 창을 닫을 때까지만 기억

  /* 페이지를 나갔다 오면 로그아웃입니다. 새로고침일 때만 로그인을 이어 갑니다.
     다른 사이트에 다녀오기, 뒤로 가기, 닫은 탭 되살리기, 탭 복제는 모두 나갔다 온 것으로 봅니다 */
  {
    const nav = performance.getEntriesByType('navigation')[0], left = tab.get('left');
    if (!(nav && nav.type === 'reload' && left && Date.now() - left < 20000)) ['R', 'T', 'pick', 'f'].forEach(k => tab.set(k, null));
    tab.set('left', null);
  }

  const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const plus = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const today = () => Gate.day(Date.now());
  const md = s => (s.slice(0, 4) === today().slice(0, 4) ? '' : +s.slice(0, 4) + '년 ') + `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
  const full = s => `${md(s)}(${'일월화수목금토'[D(s).getUTCDay()]})`;
  const week = s => { const e = plus(s, 6); return `${md(s)}~${s.slice(0, 7) === e.slice(0, 7) ? +e.slice(8) + '일' : md(e)}`; };
  const nth = s => { const t = D(plus(s, 3)); return `${t.getUTCMonth() + 1}월 ${'첫둘셋넷다섯'.match(/첫|둘|셋|넷|다섯/g)[Math.ceil(t.getUTCDate() / 7) - 1]}째 주`; };
  const clock = ms => { const d = new Date(ms + 9 * 3600000); return `${d.getUTCHours()}시 ${d.getUTCMinutes()}분`; };
  const month = m => `${+m.slice(0, 4)}년 ${+m.slice(5)}월`;
  const near = (m, base) => m.slice(0, 4) === base.slice(0, 4) ? `${+m.slice(5)}월` : month(m);
  const step = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

  const isOp = p => p.kind === '수술' || p.kind === '시술';
  const prof = n => n === '기타' ? '지도전문의' : n + ' 교수님';
  const profs = n => n === '기타' ? '기타' : n + ' 교수';
  const tally = g => {
    const n = LEVELS.map(l => g.filter(x => x === l).length);
    const weak = ITEMS.filter((_, i) => g[i] === '보완 필요');
    return LEVELS.map((l, i) => n[i] && `${l} ${n[i]}`).filter(Boolean).join(' · ') + (weak.length ? ` (${weak.join(', ')})` : '');
  };

  const S = { mine: null, all: null, body: {}, at: {}, note: {}, open: new Set(), n: 30, mode: '', f: tab.get('f') };
  // 지도전문의가 들어오면 처음 보이는 것: 모든 전공의, 이번 달, 모든 글, 내가 지도한 글
  const firstFilter = () => ({ pid: '', month: today().slice(0, 7), kind: '', fresh: false, mine: true });
  const DO = {};    // data-do 이름마다 할 일
  const VIEWS = {}; // 주소의 # 뒤 이름마다 그릴 화면

  let toastTimer;
  function toast(text, act) { // act: { label, run }
    const t = $('#toast');
    t.innerHTML = html`<span>${text}</span>${act && html`<button class="txt" type="button">${act.label}</button>`}`;
    if (act) $('button', t).onclick = () => { t.classList.remove('on'); act.run(); };
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), act ? 9000 : 4200);
  }

  /* ───────── 2. 드나들기 ───────── */

  const who = { R: tab.get('R'), T: tab.get('T') }; // R 전공의, T 지도전문의. 창을 닫으면 잊습니다
  function enter(role, v) { who[role] = v; tab.set(role, v); S.note[role] = ''; }
  function leave(role, note) {
    who[role] = null; tab.set(role, null);
    if (role === 'R') { S.pick = ''; tab.set('pick', null); S.mine = null; S.open.clear(); } else { S.all = null; S.mode = ''; S.roster = null; S.adm = ''; S.f = null; tab.set('f', null); }
    S.pin = null; S.body[role] = ''; S.note[role] = note || '';
  }
  class Shut extends Error {}
  async function ask(role, req) {
    const me = role && who[role];
    const res = await SURYEON.ask(role ? { ...req, token: me && me.token, ...(role === 'T' && S.adm ? { adm: S.adm } : {}) } : req);
    if (role && who[role] !== me) throw new Shut(); // 기다리는 사이에 로그아웃했으면 늦게 온 글은 버립니다
    if (res.why === 'busy') throw new Error('busy'); // 여러 사람이 한꺼번에 저장하는 중. 다시 누르면 됩니다
    if (res.why === 'admin') { S.adm = ''; S.roster = null; draw(); throw new Shut(); }
    if (role && res.why === 'auth') { leave(role, '시간이 지나 로그아웃됐습니다. 다시 들어와 주세요.'); draw(); throw new Shut(); }
    // 한 기기에서 두 화면을 오갈 때, 한쪽에서 저장하면 다른 쪽은 새로 받아 옵니다
    if (role && res.ok && !['mine', 'all', 'people'].includes(req.do)) S[role === 'R' ? 'all' : 'mine'] = null;
    return res;
  }
  const links = () => keep.get('links') || []; // 이 기기에서 연 적 있는 내 링크
  const remember = l => keep.set('links', [l, ...links().filter(x => x.key !== l.key && x.name !== l.name)].slice(0, 12));

  let last = Date.now();
  ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(x => addEventListener(x, () => { last = Date.now(); }, { passive: true, capture: true }));
  function idle() {
    if (Date.now() - last < 10 * 60000) return;
    let shut = false;
    ['R', 'T'].forEach(r => { if (who[r]) { leave(r, '10분 동안 쓰지 않아 로그아웃했습니다.'); shut = true; } });
    if (shut) draw();
  }
  setInterval(idle, 15000);

  /* 번호 4자리 */
  function pinView(l) {
    const p = S.pin && S.pin.key === l.key ? S.pin : (S.pin = { key: l.key, name: l.name, d: '', one: '', first: l.set ? false : null, bad: S.note.R || '' });
    if (!p.asked) { // 링크가 아직 살아 있는지, 번호를 정했는지 물어봅니다. 정한 적 있는 링크면 기다리지 않고 번호판을 먼저 보여 줍니다
      p.asked = true;
      ask(null, { do: 'hello', key: l.key }).then(r => {
        if (r.why === 'out') { p.out = true; p.name = r.name; if (S.pin === p) draw(); return; }
        if (!r.ok) { keep.set('links', links().filter(x => x.key !== l.key)); S.pin = null; S.other = true; S.note.R = '이 링크는 더 쓸 수 없습니다. 책임지도전문의에게 새 링크를 부탁해 주세요.'; draw(); return; }
        const same = p.name === r.name && p.first === r.first && !r.until;
        p.name = r.name; p.first = r.first; remember({ key: l.key, name: r.name, set: !r.first });
        if (r.until) p.bad = lockedText(r.until);
        if (S.pin === p && !same) draw();
      }).catch(() => { if (p.first !== null) return; p.asked = false; p.bad = '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.'; if (S.pin === p) draw(); });
    }
    if (p.out) return outView(p.name);
    const say = p.first === null ? '확인하는 중입니다' : !p.first ? '숫자 4자리를 넣어 주세요' : p.one ? '한 번 더 넣어 주세요' : '앞으로 쓸 숫자 4자리를 정해 주세요';
    return html`<main class="lock"><div>
      <a class="back" href="#home">← 로그북 입구</a>
      <h1>${p.name ? `${p.name} 선생님의 기록` : '내 기록 열기'}</h1>
      <p class="say">${say}</p>
      <p class="bad" role="alert" ${raw(p.bad ? '' : 'hidden')}>${p.bad}</p>
      <div class="dots" role="status"></div>
      <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => html`<button type="button" data-do="digit" data-v="${n}">${n}</button>`)}
        <span></span><button type="button" data-do="digit" data-v="0">0</button><button type="button" class="del" data-do="undigit">지우기</button></div>
      <button type="button" class="btn blue wide" id="pinGo" data-do="pin" disabled></button>
      ${hint('pin', l.key)}
      <p class="foot">${p.first ? '지금 정한 숫자가 내 번호가 됩니다.' : '번호를 잊으면 책임지도전문의에게 말씀해 주세요.'}</p>
      ${links().length > 0 && html`<button type="button" class="txt" style="align-self:center;color:#C9D9E8" data-do="other">다른 선생님으로 열기</button>`}
    </div></main>`;
  }
  const lockedText = until => `번호가 여러 번 틀려 잠겼습니다. ${clock(until)}부터 다시 열 수 있습니다. 급하면 책임지도전문의에게 번호를 새로 정해 달라고 말씀해 주세요.`;
  function paintPin() {
    const p = S.pin, box = $('.dots');
    if (!p || !box) return;
    box.innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < p.d.length ? 'on' : ''}"></i>`).join('');
    box.setAttribute('aria-label', `${p.d.length}자리 넣음`);
    const go = $('#pinGo');
    go.disabled = p.d.length < 4 || p.first === null || p.busy;
    go.textContent = p.busy ? '여는 중입니다' : p.first && !p.one ? '다음' : '내 기록 열기';
  }
  DO.digit = b => { const p = S.pin; if (p.busy || p.d.length > 3) return; p.d += b.dataset.v; paintPin(); };
  DO.undigit = () => { const p = S.pin; if (p.busy) return; p.d = p.d.slice(0, -1); paintPin(); };
  DO.pin = async () => {
    const p = S.pin;
    if (!p || p.busy || p.d.length < 4 || p.first === null) return;
    const again = bad => { p.d = ''; p.one = ''; p.bad = bad; p.busy = false; draw(); };
    if (p.first && !p.one && Gate.easy(p.d)) { again('남이 쉽게 맞힐 수 있는 번호입니다. 다른 숫자로 정해 주세요.'); return; }
    if (p.first && !p.one) { p.one = p.d; p.d = ''; p.bad = ''; draw(); return; }
    if (p.first && p.one !== p.d) { again('두 번이 서로 다릅니다. 처음부터 다시 정해 주세요.'); return; }
    p.busy = true; paintPin();
    let r;
    try { r = await ask(null, { do: 'pin', key: p.key, pin: p.d }); } catch (e) { again('연결하지 못했습니다. 다시 넣어 주세요.'); return; }
    if (S.pin !== p) return;
    if (r.ok) {
      remember({ key: p.key, name: r.name, set: true });
      enter('R', { token: r.token, name: r.name, key: p.key });
      take('R', r); S.pin = null; draw(true);
    } else if (r.why === 'locked') again(lockedText(r.until));
    else if (r.why === 'pin') { p.first = false; again(`번호가 다릅니다. ${r.left}번 더 틀리면 30분 동안 잠깁니다.`); }
    else { p.first = null; p.asked = false; again(''); }
  };
  const outText = '지금은 이번 달 전공의 명단에 없어 열 수 없습니다. 쓰신 기록은 그대로 보관되어 있습니다.';
  const outView = name => html`<main class="lock"><div><a class="back" href="#home">← 로그북 입구</a><h1>${name} 선생님의 기록</h1>
    <p class="bad" role="alert">${outText}</p><p class="foot">명단에 다시 넣어야 하면 책임지도전문의에게 말씀해 주세요.</p>
    <button type="button" class="txt" style="color:#C9D9E8" data-do="other">다른 선생님으로 열기</button></div></main>`;
  addEventListener('keydown', e => {
    if (!S.pin || !$('.dots') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) DO.digit({ dataset: { v: e.key } });
    else if (e.key === 'Backspace') DO.undigit();
    else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('a,button'))) DO.pin();
  });
  DO.other = () => { S.pin = null; S.other = true; draw(true); };

  /* 이름과 번호로 열기: 내 링크가 없는 컴퓨터 */
  function enterView() {
    const l = links(), key = S.pick || tab.get('pick'), one = l.find(x => x.key === key); // 링크를 눌러 들어온 때만 그 사람의 번호판이 나옵니다
    if (one && !S.other) return pinView(one);
    const note = S.note.R; S.note.R = '';
    return html`<main class="lock"><div>
      <a class="back" href="#home">← 로그북 입구</a>
      <h1>전공의 로그인</h1>
      <p class="say">이름과 내 번호 4자리를 넣어 주세요</p>
      <p class="bad" id="nameBad" role="alert" ${raw(note ? '' : 'hidden')}>${note}</p>
      <form data-send="name" autocomplete="off" style="margin-top:24px">
        <label class="lab" for="myName">이름</label>
        <input type="text" id="myName" name="name" class="gap" autocomplete="off" maxlength="20">
        <label class="lab" for="myPin">번호 4자리</label>
        <input type="text" id="myPin" name="pin" class="gap dotted" inputmode="numeric" autocomplete="off" maxlength="4">
        <button class="btn blue wide">로그인</button>
      </form>
      ${hint('name')}
      <p class="foot">번호를 아직 정하지 않았으면 메일이나 카카오톡으로 받은 내 링크를 먼저 눌러 주세요.<br>링크를 못 받았거나 번호를 잊으면 책임지도전문의에게 말씀해 주세요.</p>
    </div></main>`;
  }
  const SEND = {};
  SEND.name = async (form, btn) => {
    const d = new FormData(form), bad = m => { const b = $('#nameBad'); if (b) { b.textContent = m; b.hidden = false; } };
    if (!d.get('name').trim()) { bad('이름을 넣어 주세요.'); $('#myName').focus(); return; }
    if (!/^\d{4}$/.test(d.get('pin'))) { bad('번호는 숫자 4자리입니다.'); $('#myPin').focus(); return; }
    const r = await busy(btn, '여는 중입니다', () => ask(null, { do: 'name', name: d.get('name'), pin: d.get('pin') }));
    if (!r) return bad('연결하지 못했습니다. 다시 눌러 주세요.');
    if (r.ok) { enter('R', { token: r.token, name: r.name, key: '' }); take('R', r); S.other = false; draw(true); return; }
    $('#myPin').value = '';
    if (r.why === 'locked') return bad(lockedText(r.until));
    if (r.why === 'out') return bad(outText);
    if (r.why === 'link') return bad('번호가 너무 많이 틀려 이름으로는 열 수 없습니다. 받은 내 링크로 한 번 열면 풀립니다.');
    bad('이름이나 번호가 맞지 않습니다. 여러 번 틀리면 30분 동안 잠깁니다.'); $('#myPin').focus();
  };
  function openLink(key, name, set) { // 내 링크로 들어온 것과 같습니다
    if (who.R && who.R.key !== key) leave('R');
    if (!links().some(l => l.key === key)) remember({ key, name: name || '', set: !!set });
    S.pick = key; tab.set('pick', key); S.other = false; S.pin = null;
    if (/^#(write|week)/.test(location.hash)) draw(true); else go('my'); // 쓰러 온 길이면 쓰는 화면으로 이어집니다
  }

  /* 교수용 비밀번호 */
  function doorView() {
    const bad = S.note.T; S.note.T = '';
    const was = keep.get('sup');
    return html`<main class="lock"><div>
      <a class="back" href="#home">← 로그북 입구</a>
      <h1>지도전문의 로그인</h1>
      <p class="say">교수용 비밀번호를 넣어 주세요</p>
      <p class="bad" id="doorBad" role="alert" ${raw(bad ? '' : 'hidden')}>${bad}</p>
      <form data-send="door" style="margin-top:24px">
        <label class="lab" for="pw">교수용 비밀번호</label>
        <div class="pwbox"><input type="password" id="pw" name="pw" autocomplete="current-password" autocapitalize="off"><button type="button" data-do="peek">보기</button></div>
        <fieldset class="t-side"><legend>어느 교수님이신가요?</legend>
          <div class="chips">${SURYEON.sups.map(s => html`<label class="chip"><input type="radio" name="who" value="${s}" ${raw(s === was ? 'checked' : '')}><span>${s}</span></label>`)}</div></fieldset>
        <button class="btn teal wide">로그인</button>
      </form>
      ${hint('door')}
    </div></main>`;
  }
  DO.peek = b => { const i = $('#pw'); const on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? '숨기기' : '보기'; i.focus(); };
  SEND.door = async (form, btn) => {
    const d = new FormData(form), name = d.get('who');
    const bad = m => { const b = $('#doorBad'); b.textContent = m; b.hidden = false; };
    if (!d.get('pw')) { bad('비밀번호를 넣어 주세요.'); $('#pw').focus(); return; }
    if (!name) return bad('어느 교수님이신지 골라 주세요.');
    const r = await busy(btn, '여는 중입니다', () => ask(null, { do: 'pw', pw: d.get('pw'), who: name }));
    if (!r) return bad('연결하지 못했습니다. 다시 눌러 주세요.');
    if (r.why === 'locked') return bad(`비밀번호가 여러 번 틀려 잠겼습니다. ${clock(r.until)}부터 다시 열 수 있습니다.`);
    if (!r.ok) { bad('비밀번호가 다릅니다.'); $('#pw').select(); return; }
    keep.set('sup', name);
    enter('T', { token: r.token, name: r.who });
    take('T', r); draw(true);
  };
  DO.lockR = () => { leave('R'); S.other = false; go('home'); toast('로그아웃했습니다.'); };
  DO.lockT = () => { leave('T'); go('home'); toast('로그아웃했습니다.'); };
  const hint = (what, v) => { // 시험용 사이트에서만 번호를 알려 줍니다
    const h = SURYEON.hint && SURYEON.hint(what, v);
    return h && html`<div class="hint">${h.text}${h.fill && html` <button type="button" class="txt" data-do="fill" data-w="${what}" data-v="${h.fill}">넣기</button>`}
      ${h.open && html`<div class="row" style="justify-content:center;gap:0 16px">${h.open.map(([key, name]) => html`<button type="button" class="txt" data-do="tryLink" data-v="${key}">${name}</button>`)}</div>`}</div>`;
  };
  DO.fill = b => {
    if (b.dataset.w === 'admin') { $('#adminPw').value = b.dataset.v; return; }
    if (b.dataset.w === 'name') { [$('#myName').value, $('#myPin').value] = b.dataset.v.split(' '); return; }
    if (b.dataset.w === 'door') { $('#pw').value = b.dataset.v; const c = $('[name=who]'); if (!$('[name=who]:checked')) c.checked = true; return; }
    if (S.pin && !S.pin.busy) { S.pin.d = b.dataset.v; paintPin(); }
  };

  /* ───────── 3. 쓰는 칸 ───────── */

  async function busy(btn, text, run) { // 누른 단추를 잠시 멈춰 두 번 눌리지 않게 합니다. 연결이 안 되면 null
    const was = btn.innerHTML;
    btn.disabled = true; btn.textContent = text;
    try { return await run(); } catch (e) { if (e instanceof Shut) throw e; return null; } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = was; } }
  }

  function field(f, v, x) {
    const id = 'f-' + f.k, val = v[f.k] == null ? '' : v[f.k];
    const name = html`${f.t}${!f.must && html` <small>(선택)</small>`}`;
    const help = f.h && html`<span class="help" id="${id}-h">${f.h}</span>`;
    const tail = html`<p class="err" id="${id}-e" hidden></p>`;
    const desc = raw(`aria-describedby="${f.h ? id + '-h ' : ''}${id}-e"`);
    const one = (inner, below) => html`<div class="fld" data-k="${f.k}"><label class="lab" for="${id}">${name}</label>${!below && help}${inner}${below && help}${tail}</div>`;
    const chips = opts => html`<fieldset class="fld" data-k="${f.k}"><legend class="lab">${name}</legend>${help}
      <div class="chips">${opts.map(([a, b]) => chip(f.k, a, b, String(a) === String(val), !f.must))}</div>${tail}</fieldset>`;
    if (f.y === 'date') return one(html`<input type="date" id="${id}" name="${f.k}" value="${val}" max="${today()}" ${desc}>`);
    if (f.y === 'line') return one(html`<input type="text" id="${id}" name="${f.k}" value="${val}" maxlength="200" autocomplete="off" ${desc}>`, true);
    if (f.y === 'text') return one(html`<textarea id="${id}" name="${f.k}" rows="4" maxlength="5000" ${desc}>${val}</textarea>`);
    if (f.y === 'pick') return chips(f.o.map(o => [o, o]));
    if (f.y === 'sup') return chips(x.sups.map(o => [o, o]));
    if (f.y === 'epa') return chips(EPA.map((o, i) => [i + 1, o]));
    if (f.y === 'person') return chips(x.people.map(p => [p.id, `${p.name} (${p.year}년차)`]));
    if (f.y === 'week') {
      const now = Gate.monday(today()), list = Array.from({ length: 10 }, (_, i) => plus(now, -7 * i));
      if (val && !list.includes(val)) list.push(val);
      return one(html`<select id="${id}" name="${f.k}" ${desc}>${list.map((w, i) => html`<option value="${w}" ${raw(w === val ? 'selected' : '')}>${i === 0 ? '이번 주 · ' : i === 1 ? '지난주 · ' : ''}${week(w)}${(x.done || []).includes(w) && ' · 이미 냄'}</option>`)}</select>`);
    }
    return html`<fieldset class="fld" data-k="${f.k}"><legend class="lab">${name}</legend>${help}
      <div class="grid7">${ITEMS.map((t, i) => html`<div role="radiogroup" aria-labelledby="${id}-${i}"><span id="${id}-${i}">${t}</span><div class="chips">${LEVELS.map(l => chip(f.k + i, l, l, !!val && val[i] === l, true))}</div></div>`)}</div>${tail}</fieldset>`;
  }
  const chip = (n, v, text, on, free) => html`<label class="chip"><input type="radio" name="${n}" value="${v}" ${raw((on ? 'checked' : '') + (free ? ' data-free' : ''))}><span>${text}</span></label>`;
  // 고르지 않아도 되는 칸은 한 번 더 누르면 풀립니다
  app.addEventListener('pointerdown', e => { const l = e.target.closest('.chip'), i = l && $('input[data-free]', l); if (i) i.was = i.checked; });
  app.addEventListener('click', e => {
    const i = e.target;
    if (i.matches('input[data-free]') && i.was) { i.checked = false; i.was = false; i.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  const readForm = (form, fields) => {
    const d = new FormData(form), out = {};
    fields.forEach(f => { out[f.k] = f.y === 'grid' ? ITEMS.map((_, i) => d.get(f.k + i) || '') : d.get(f.k) || ''; });
    if (d.get('kind')) out.kind = d.get('kind');
    return out;
  };
  function fit(t) { t.style.height = 'auto'; t.style.height = Math.max(112, t.scrollHeight + 2) + 'px'; }

  /* 폼 하나: 무엇을 어디로 보내는지. 화면을 그릴 때마다 새로 적어 둡니다 */
  let FORM = null; // { fields, kind, draft, build, req, done }
  function sheet(o) {
    FORM = o;
    return html`<form class="sheet" data-send="sheet" novalidate>${o.body}
      <div class="ask" aria-live="polite"></div>
      ${o.foot}</form>`;
  }
  const draftOf = k => tab.get('draft.' + k);
  const typed = new Set(); // 이 화면에서 지금 쓰고 있는 글. 다시 그릴 때 "불러왔습니다"를 띄우지 않으려고 적어 둡니다
  let draftTimer, dirty = false;
  function flush() { // 손댄 글이 있으면 바로 적어 둡니다
    clearTimeout(draftTimer);
    const form = dirty && $('form.sheet');
    dirty = false;
    if (form && FORM && FORM.draft) { tab.set('draft.' + FORM.draft, readForm(form, FORM.fields)); typed.add(FORM.draft); }
  }
  function toss(k) { clearTimeout(draftTimer); dirty = false; tab.set('draft.' + k, null); typed.delete(k); }
  app.addEventListener('input', e => {
    if (e.target.tagName === 'TEXTAREA') fit(e.target);
    const form = e.target.closest('form.sheet');
    if (!form) return;
    const f = e.target.closest('.fld.bad');
    if (f) { f.classList.remove('bad'); $$('.err', f).forEach(x => { x.hidden = true; }); }
    dirty = true;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(flush, 250);
  });
  addEventListener('pagehide', e => {
    flush(); tab.set('left', Date.now());
    if (e.persisted) app.style.visibility = 'hidden'; // 브라우저가 화면째 넣어 두었다가 뒤로 가기 때 꺼내도 글이 비치지 않게 합니다
  });
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    tab.set('left', null); S.pick = ''; tab.set('pick', null);
    ['R', 'T'].forEach(r => { if (who[r]) leave(r); });
    draw(true); app.style.visibility = '';
  });

  function showErrs(form, errs) {
    $$('.fld.bad', form).forEach(x => x.classList.remove('bad'));
    $$('.err', form).forEach(x => { x.hidden = true; });
    let first;
    errs.forEach(e => {
      const f = $(`.fld[data-k="${e.k}"]`, form);
      if (!f) return;
      const p = f.querySelector(':scope > .err');
      p.textContent = e.m; p.hidden = false; f.classList.add('bad');
      first = first && first.compareDocumentPosition(f) & 4 ? first : f;
    });
    if (first) { first.scrollIntoView({ block: 'center' }); const i = $('input,select,textarea', first); if (i) i.focus({ preventScroll: true }); }
  }
  SEND.sheet = async (form, btn, ok = {}) => {
    const o = FORM, kind = o.kind;
    flush();
    const v = Gate.clean(kind, o.build ? o.build(readForm(form, o.fields)) : readForm(form, o.fields));
    const box = $('.ask', form);
    box.innerHTML = '';
    const errs = Gate.check(kind, v, today(), o.sups);
    if (errs.length) return showErrs(form, errs);
    const say = (m, a) => {
      box.innerHTML = html`<div class="note warn"><p>${m}</p><div class="row" style="margin-top:10px">${a}</div></div>`;
      box.scrollIntoView({ block: 'nearest' });
    };
    const askLong = r => {
      say(`‘${r.t}’에 적은 ${r.n}이 환자 등록번호처럼 보입니다. 환자 이름과 번호는 적지 않습니다.`,
        html`<button type="button" class="btn warn" data-a="fix">지우러 가기</button><button type="button" class="btn" data-a="go">환자 번호가 아닙니다. 그대로 ${o.verb || '내기'}</button>`);
      $('[data-a=fix]', box).onclick = () => { box.innerHTML = ''; const i = $('#f-' + r.k); i.scrollIntoView({ block: 'center' }); i.focus(); const at = i.value.indexOf(r.n); if (at >= 0) i.setSelectionRange(at, at + r.n.length); };
      $('[data-a=go]', box).onclick = () => SEND.sheet(form, btn, { ...ok, okLong: true });
      $('[data-a=fix]', box).focus({ preventScroll: true });
    };
    const long = !ok.okLong && Gate.findLong(kind, v);
    if (long) return askLong(long);
    const r = await busy(btn, '저장하는 중입니다', () => ask(o.role, { ...o.req(v), ...ok }));
    if (!r) return say('저장하지 못했습니다. 쓴 글은 이 화면에 그대로 있습니다. 잠시 뒤 다시 눌러 주세요.', '');
    if (r.ok) { toss(o.draft); delete ids[o.draft]; FORM = null; return o.done(r, v); }
    if (r.why === 'check') return showErrs(form, r.errs);
    if (r.why === 'long') return askLong(r);
    if (r.why === 'twin') {
      say(kind === '주간보고' ? '이 주의 주간보고를 이미 냈습니다.' : '같은 날, 같은 이름의 기록을 이미 냈습니다.',
        html`<a class="btn warn" href="#fix-${r.id}">낸 글 고치기</a><button type="button" class="btn" data-a="go">따로 하나 더 내기</button>`);
      $('[data-a=go]', box).onclick = () => SEND.sheet(form, btn, { ...ok, okTwin: true });
      return;
    }
    say('이 글은 그사이 빠졌거나 다른 곳으로 옮겨졌습니다. 목록을 다시 열어 주세요.', '');
  };
  DO.undraft = b => { toss(b.dataset.v); draw(); };
  const draftNote = (d, k, old) => d && !typed.has(k) && html`<p class="note row">${old ? '고치다' : '쓰다'} 만 글을 불러왔습니다.<button type="button" class="txt end" data-do="undraft" data-v="${k}">${old ? '원래 글로 되돌리기' : '지우고 새로 쓰기'}</button></p>`;
  const ids = {}; // 쓰던 글의 번호. 연결이 끊겨 다시 눌러도 두 번 저장되지 않게 합니다
  const idFor = (k, c) => ids[k] || (ids[k] = newId(c));
  const newId = c => c + Array.from(crypto.getRandomValues(new Uint8Array(14)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');

  /* ───────── 4. 전공의 ───────── */

  const part = (t, v) => v && html`<div class="part"><h3>${t}</h3><p>${v}</p></div>`;
  function reading(p) { // 글 하나의 내용 (전공의·교수 화면이 함께 씁니다)
    return FORMS[p.kind].filter(f => f.y === 'text' || (f.y === 'line' && f.k !== 'title')).map(f => {
      const was = S.was === p.id && p.edited && f.k in p.edited.was && html`<p class="was">처음 낸 글: ${p.edited.was[f.k] || '(비어 있었음)'}</p>`;
      return (p[f.k] || was) && html`<div class="part"><h3>${f.t}</h3><p>${p[f.k]}</p>${was}</div>`;
    });
  }
  const shortWas = p => { // 글이 아닌 칸(날짜, 이름, 참여수준)이 바뀌었을 때
    if (S.was !== p.id || !p.edited) return '';
    const w = p.edited.was, names = { date: '날짜', title: '이름', part: '분과', sup: '지도전문의', epa: '참여수준', kind: '유형', name: '전공의', self: '자기평가', grid: '항목별 피드백', period: '지도 기간' };
    const list = Object.keys(names).filter(k => k in w && !(k === 'title' && p.kind === '주간보고'));
    return list.length > 0 && html`<p class="was">${list.map(k => `처음 ${names[k]}: ${k === 'epa' ? EPA[w[k] - 1] || '없음' : k === 'self' || k === 'grid' ? tally(w[k] || []) || '없음' : k === 'date' ? full(w[k]) : w[k] || '없음'}`).join('\n')}</p>`;
  };
  const editedLine = (p, me) => p.edited && html`<p class="edited">${md(Gate.day(p.edited.at))}에 ${me ? (p.edited.by ? byWhom(p.edited.by) + ' 고쳤습니다.' : '고쳤습니다.') : byWhom(p.edited.by) + ' 고쳤습니다.'}
    <button type="button" class="txt" data-do="was" data-v="${p.id}">${S.was === p.id ? '처음 글 숨기기' : '처음 낸 글 보기'}</button></p>`;
  const byWhom = n => n === '정리' ? '기록을 정리하면서' : n === '구글폼' ? '구글폼에서' : SURYEON.sups.includes(n) ? prof(n) + '이' : n + ' 선생님이';
  DO.was = b => { S.was = S.was === b.dataset.v ? '' : b.dataset.v; draw(); };

  const when = p => p.kind === '주간보고' ? week(p.date) : full(p.date);
  const stamp = p => p.kind === '주간보고' ? plus(p.date, 6) < Gate.day(p.at) ? plus(p.date, 6) : Gate.day(p.at) : p.date; // 줄 세우는 날짜

  function myRecord(p) {
    const open = S.open.has(p.id), op = isOp(p);
    const [tag, text] = p.fbs.length ? ['fb', '피드백 있음'] : p.seen ? ['seen', '교수님 확인'] : ['', '제출됨'];
    return html`<article class="card rec ${S.fresh === p.id && 'fresh'}" id="r-${p.id}">
      <button type="button" data-do="open" data-v="${p.id}" id="b-${p.id}" aria-expanded="${String(open)}">
        <span class="in"><span class="when">${when(p)} · ${p.kind}</span>
        <span class="name">${op ? p.title : nth(p.date) + ' 주간보고'}</span>
        <span class="sub">${op ? [profs(p.sup), EPA[p.epa - 1]].filter(Boolean).join(' · ') : '대표 케이스: ' + cut(p.cases, 34)}</span></span>
        <span class="tag ${tag}">${text}</span></button>
      ${open && html`<div class="body">
        ${reading(p)}
        ${op && part('자기평가', tally(p.self))}
        ${shortWas(p)}${editedLine(p, true)}
        ${p.fbs.map(f => html`<div class="fbox"><h3>${prof(f.sup)} 피드백 · ${md(Gate.day(f.at))}</h3>
          ${f.text && html`<p>${f.text}</p>`}${tally(f.grid) && html`<p class="sum">${tally(f.grid)}</p>`}</div>`)}
        <a class="btn line-blue" href="#fix-${p.id}">고치기</a>
      </div>`}</article>`;
  }
  const cut = (s, n) => { const t = String(s).replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; };
  DO.open = b => { const id = b.dataset.v; S.open.has(id) ? S.open.delete(id) : S.open.add(id); draw(); };
  DO.kindTab = b => { S.kind = b.dataset.v; S.n = 10; draw(); };
  DO.moreMine = () => { S.nMine = (S.nMine || 10) + 20; draw(); };

  VIEWS.my = () => {
    const m = S.mine, me = who.R.name, kind = S.kind || '';
    const list = [...m.posts].sort((a, b) => stamp(b).localeCompare(stamp(a)) || b.at - a.at);
    const pick = k => list.filter(p => !k || (k === 'op') === isOp(p));
    const shown = pick(kind), n = S.nMine || 10;
    const drafts = [['write', '수술·시술 기록'], ['week', '주간보고']].filter(([v]) => draftOf(`R.${me}.${v}`));
    return html`<main class="page mine my">
      <header class="top"><a class="back" href="#home">← 로그북 입구</a><button type="button" class="leave" data-do="lockR">로그아웃</button>
        <h1>${me} 선생님의 기록</h1><p>내가 쓴 글과 교수님 피드백이 모여 있습니다</p></header>
      <div class="aside"><div class="stack" style="gap:8px"><div class="two-btn"><a class="btn blue" href="#write">수술·시술 기록하기</a><a class="btn blue" href="#week">주간보고 쓰기</a></div>
        <p class="mid">이름과 년차는 저절로 들어갑니다.</p></div>
      ${m.reports.length > 0 && html`<nav class="card" id="months" aria-labelledby="monthsT"><h2 id="monthsT">내 월간 보고서</h2>${[...m.reports].sort((a, b) => byMonth(b, a)).slice(0, 3).map(r => html`<a class="btn line-blue" href="#month-${r.id}" aria-label="${month(r.month)}">${r.month.slice(0, 4) === today().slice(0, 4) ? +r.month.slice(5) + '월' : month(r.month)}</a>`)}</nav>`}
      ${drafts.map(([v, t]) => html`<p class="note row">쓰다 만 ${t}${v === 'week' ? '가' : '이'} 있습니다.<a class="txt end" href="#${v}">이어서 쓰기</a></p>`)}
      ${m.waiting.length > 0 && html`<section class="note teal"><b>교수님이 먼저 피드백을 적어 주셨습니다</b>내 기록을 내면 피드백이 보입니다.
        <ul>${m.waiting.map(w => html`<li><span>${full(w.date)} · ${w.title} · ${prof(w.sup)}</span><a class="btn teal" href="#write-${w.id}">내 기록 쓰기</a></li>`)}</ul></section>`}</div>
      <div class="mylist"><div class="pills" role="group" aria-label="글 종류">${[['', '전체'], ['op', '수술·시술'], ['week', '주간보고']].map(([k, t]) => html`<button type="button" class="pill" id="k-${k}" data-do="kindTab" data-v="${k}" aria-pressed="${String(kind === k)}">${t} ${pick(k).length}</button>`)}</div>
      <div class="stack">${shown.slice(0, n).map(myRecord)}
        ${!shown.length && html`<p class="card none">아직 낸 글이 없습니다. 파란 단추를 눌러 첫 글을 써 보세요.</p>`}</div>
      ${shown.length > n && html`<button type="button" class="btn" data-do="moreMine">지난 글 더 보기</button>`}</div>
    </main>`;
  };
  const NOID = html`<p class="note">환자 이름과 등록번호는 적지 말아 주세요.</p>`;
  const kindSeg = k => html`<div class="seg" role="radiogroup" aria-label="기록 종류">${['수술', '시술'].map(x => html`<label class="chip"><input type="radio" name="kind" id="kind-${x}" value="${x}" data-redraw ${raw(k === x ? 'checked' : '')}><span>${x}</span></label>`)}</div>`;
  const blocks = (fields, v, x) => fields.map((f, i) => { // 문항 순서 그대로. 날짜와 바로 뒤의 짧은 칸은 나란히 놓습니다
    const pair = (a, b) => a && b && a.y === 'date' && b.y === 'line';
    if (pair(fields[i - 1], f)) return '';
    return pair(f, fields[i + 1]) ? html`<div class="cols">${field(f, v, x)}${field(fields[i + 1], v, x)}</div>` : field(f, v, x);
  });
  function residentForm(o) { // { title, sub, kind, v, draft, d, id, fid, old }
    const m = S.mine, fields = FORMS[o.kind];
    const x = { sups: m.sups, done: m.posts.filter(p => p.kind === '주간보고' && p.id !== o.id).map(p => p.date) };
    return html`<main class="page">
      <header class="top"><a class="back" href="#my">← 내 기록</a><h1>${o.title}</h1><p>${o.sub}</p></header>
      ${draftNote(o.d, o.draft, o.old)}
      <div class="card pad20">${sheet({
        role: 'R', kind: o.kind, fields, draft: o.draft, sups: m.sups, verb: o.old ? '저장' : '내기',
        req: v => ({ do: 'save', fid: o.fid, post: { ...v, kind: o.kind, id: o.id } }),
        done: r => {
          S.mine = r.data; S.at.R = Date.now(); S.fresh = r.id; S.open.add(r.id); S.kind = ''; go('my');
          toast(o.old ? '고쳤습니다. 처음 낸 글도 남아 있습니다.' : '냈습니다. 지도전문의에게 바로 보입니다.');
        },
        body: html`${o.kind !== '주간보고' && kindSeg(o.kind)}${NOID}${blocks(fields, o.v, x)}`,
        foot: html`<button class="btn blue wide">${o.old ? '저장' : '내기'}</button><p class="under">${o.old ? '고쳐도 처음 낸 글은 따로 남습니다.' : '낸 뒤에도 고칠 수 있습니다.'}</p>`
      })}</div>
      ${o.tail}</main>`;
  }
  VIEWS.write = fid => {
    const m = S.mine, key = `R.${who.R.name}.write${fid ? '.' + fid : ''}`, d = draftOf(key);
    const w = fid && m.waiting.find(x => x.id === fid);
    const v = d || { kind: '수술', date: w ? w.date : today(), title: w ? w.title : '', sup: w ? w.sup : '' };
    return residentForm({ title: '수술·시술 기록하기', sub: `${who.R.name} 선생님 · ${m.me.year}년차`, kind: v.kind || '수술', v, d, draft: key, fid: w ? fid : '', id: idFor(key, 'p') });
  };
  VIEWS.week = () => {
    const m = S.mine, key = `R.${who.R.name}.week`, d = draftOf(key), now = Gate.monday(today());
    const v = d || { date: (D(today()).getUTCDay() + 6) % 7 < 3 ? plus(now, -7) : now }; // 월~수에는 지난주를 먼저 고릅니다
    return residentForm({ title: '주간보고 쓰기', sub: `${who.R.name} 선생님 · ${m.me.year}년차`, kind: '주간보고', v, d, draft: key, id: idFor(key, 'p') });
  };
  VIEWS.fix = id => {
    const p = S.mine.posts.find(x => x.id === id);
    if (!p) return gone('#my', '내 기록');
    const key = `R.${who.R.name}.fix.${id}`, d = draftOf(key), v = d || p;
    return residentForm({ title: '글 고치기', sub: `${isOp(p) ? p.title : '주간보고'} · ${when(p)}`, kind: isOp(p) ? v.kind || p.kind : p.kind, v, d, draft: key, id, old: true,
      tail: S.drop === id
        ? html`<div class="note warn"><p>이 글을 뺄까요? 시트에는 남아 있어 되돌릴 수 있습니다.</p><div class="row" style="margin-top:10px"><button type="button" class="btn warn" data-do="dropNow" data-v="${id}">빼기</button><button type="button" class="btn" data-do="drop" data-v="">그만두기</button></div></div>`
        : html`<button type="button" class="txt warn" style="align-self:center" data-do="drop" data-v="${id}">잘못 낸 글이라 빼고 싶습니다</button>` });
  };
  DO.drop = b => { S.drop = b.dataset.v; draw(); };
  DO.dropNow = async b => {
    const id = b.dataset.v, r = await busy(b, '빼는 중입니다', () => ask('R', { do: 'drop', id }));
    if (!r || !r.ok) return toast('빼지 못했습니다. 다시 눌러 주세요.');
    S.mine = r.data; S.drop = ''; go('my');
    toast('글을 뺐습니다.', { label: '되돌리기', run: async () => { const q = await ask('R', { do: 'drop', id, back: true }).catch(() => null); if (q && q.ok) { S.mine = q.data; draw(); toast('되돌렸습니다.'); } else toast('되돌리지 못했습니다.'); } });
  };
  const gone = (href, name) => html`<main class="page"><div class="card none"><p>이 글을 찾을 수 없습니다.</p><a class="btn" href="${href}" style="margin-top:14px">${name}</a></div></main>`;

  /* ───────── 5. 지도전문의 ───────── */

  function apply(sets) { // 바뀐 사람의 글만 갈아 끼웁니다
    const A = S.all;
    ['posts', 'fbs', 'talks'].forEach(k => { A[k] = A[k].filter(x => !sets.some(s => s.pid === x.pid)).concat(...sets.map(s => s[k])); });
  }
  function take(role, { token, name, ...r }) { // 받은 글을 화면에 씁니다. 전에 받은 것과 다르면 true
    const body = JSON.stringify(r), moved = S.body[role] !== body || !(role === 'R' ? S.mine : S.all);
    S.body[role] = body; S.at[role] = Date.now();
    if (role === 'R') S.mine = r.data;
    else { S.all = { ...r, posts: [], fbs: [], talks: [] }; apply(r.sets); delete S.all.sets; }
    return moved;
  }
  async function load(role) { // 그 사람이 볼 수 있는 글을 모두 받아 옵니다
    const r = await ask(role, { do: role === 'R' ? 'mine' : 'all' });
    if (!r.ok) throw new Error(r.why);
    return take(role, r);
  }
  async function act(b, text, req, done) { // 단추 하나로 끝나는 일
    const r = await busy(b, text, () => ask('T', req));
    if (!r || !r.ok) { toast('저장하지 못했습니다. 다시 눌러 주세요.'); return; }
    if (r.sets) apply(r.sets);
    if (r.people) S.roster = r.people;
    if (r.who) S.all.people = r.who;
    if (done) done(r); else draw();
  }

  const nowIn = Gate.inMonth;
  const comes = p => !p.goneAt && Gate.canEnter(p, today()); // 지금 들어올 수 있는 전공의 (순환근무가 끝난 뒤 7일까지)
  const pickable = (...must) => S.all.people.filter(p => comes(p) || must.includes(p.id));
  function shell(cur, title, body, extra, cls) {
    const t = who.T;
    return html`<main class="page w t-side ${cls}">
      <header class="top"><div><a class="back" href="#home">← 로그북 입구</a><h1>${title}</h1>
        <p>${prof(t.name)} · 지도전문의만 볼 수 있습니다<span class="long"> · 10분 안 쓰면 자동 로그아웃</span></p></div>
        <nav class="tabs">${[['read', '', '로그북'], ['status', '', '제출현황'], ['reports', '', '월간 보고서'], ['people', '전공의 ', '명단']].map(([k, a, n, z]) => html`<a href="#${k}" ${raw(k === cur ? 'aria-current="page"' : '')}>${a && html`<span class="long">${a}</span>`}${n}${z && html`<span class="long">${z}</span>`}</a>`)}
        <button type="button" data-do="lockT">로그아웃</button></nav></header>
      ${extra}${body}</main>`;
  }

  /* 쓴 글: 목록 */
  function items() {
    const A = S.all;
    const year = x => { const p = A.people.find(q => q.id === x.pid); return x.year || (p && p.year) || ''; };
    const base = (x, type) => ({ x, type, id: x.id, pid: x.pid, name: x.name, year: year(x), sup: x.sup, out: !!x.out });
    const posts = A.posts.map(p => {
      const fb = A.fbs.some(f => f.post === p.id && !f.out);
      const st = p.out ? ['', '뺀 글'] : fb ? ['fb', '피드백 씀'] : p.seen ? ['seen', '확인함'] : ['new', '새 글'];
      return { ...base(p, 'post'), date: stamp(p), title: isOp(p) ? p.title : '주간보고', sub: isOp(p) ? `${p.kind} · ${profs(p.sup)}` : nth(p.date), st, fresh: !p.out && !fb && !p.seen, group: isOp(p) ? 'op' : 'week' };
    });
    const lone = A.fbs.filter(f => !f.post).map(f => ({ ...base(f, 'fb'), date: f.date, title: f.title, sub: `피드백만 · ${profs(f.sup)}`, st: f.out ? ['', '뺀 글'] : ['wait', '전공의 글 없음'], group: 'op' }));
    const talks = A.talks.map(t => ({ ...base(t, 'talk'), date: t.date, title: '면담 기록', sub: `${t.period} · ${profs(t.sup)}`, st: t.out ? ['', '뺀 글'] : ['talk', '면담'], group: 'talk' }));
    return [...posts, ...lone, ...talks].sort((a, b) => b.date.localeCompare(a.date) || b.x.at - a.x.at);
  }
  function filtered(list) {
    const f = S.f;
    return list.filter(i => (f.kind === 'out' ? i.out : !i.out) && (!f.kind || f.kind === 'out' || i.group === f.kind) &&
      (!f.pid || i.pid === f.pid) && (!f.month || i.date.slice(0, 7) === f.month) && (!f.mine || i.group === 'week' || i.sup === who.T.name)); // 주간보고는 늘 보입니다
  }
  const wide = () => matchMedia('(min-width:1000px)').matches;
  VIEWS.read = id => {
    if (!S.f) S.f = firstFilter();
    const all = items(), f = S.f, base = filtered(all);
    const list = f.fresh ? base.filter(i => i.fresh || i.id === id) : base;
    const months = [...new Set([today().slice(0, 7), ...all.map(i => i.date.slice(0, 7))])].sort().reverse();
    const cur = all.find(i => i.id === id) || (wide() ? list[0] : null);
    if (cur && S.modeFor !== cur.id) { S.mode = ''; S.modeFor = cur.id; }
    const opt = (v, t, now) => html`<option value="${v}" ${raw(v === now ? 'selected' : '')}>${t}</option>`;
    const people = [...S.all.people].sort((a, b) => nowIn(b, today().slice(0, 7)) - nowIn(a, today().slice(0, 7)));
    return shell('read', '전공의 로그북', html`
      <div class="two ${id && 'open'}">
        <section class="card list" aria-label="글 목록">
          <div class="lh" aria-hidden="true"><span>날짜</span><span>전공의</span><span>글</span><span>상태</span></div>
          ${list.slice(0, S.n).map(i => html`<a class="li ${i.out && 'out'}" id="i-${i.id}" href="#read-${i.id}" ${raw(cur && cur.id === i.id ? 'aria-current="true"' : '')}>
            <span class="d">${+i.date.slice(5, 7)}.${+i.date.slice(8)}</span><span class="p"><b>${i.name || '이름 없음'}</b> ${i.year && html`<small>${i.year}년차</small>`}</span>
            <span class="t">${i.title}<small>${i.sub}</small></span><span class="s"><span class="tag ${i.st[0]}">${i.st[1]}</span></span></a>`)}
          ${!list.length && html`<p class="none">여기에 맞는 글이 없습니다.</p>`}
          ${f.mine && html`<p class="none rest">다른 교수님이 지도한 글은 가려져 있습니다.<br><button type="button" class="txt teal" data-do="only" data-v="mine">모두 보기</button></p>`}
          ${list.length > S.n && html`<button type="button" class="more" data-do="moreList">지난 글 더 보기</button>`}
        </section>
        <section class="card pane" id="pane" aria-label="고른 글">${cur ? pane(cur) : html`<p class="none">왼쪽에서 글을 골라 주세요.</p>`}</section>
      </div>`, html`
      <div class="two-btn dowrite"><a class="btn teal" href="#feedback">피드백 쓰기</a><a class="btn teal" href="#talk">면담 기록 쓰기</a></div>
      <div class="bar">
        <select id="s-pid" data-f="pid" aria-label="전공의">${opt('', '모든 전공의', f.pid)}${people.map(p => opt(p.id, p.name, f.pid))}</select>
        <select id="s-month" data-f="month" aria-label="달">${opt('', '모든 달', f.month)}${months.map(m => opt(m, month(m), f.month))}</select>
        <select id="s-kind" data-f="kind" aria-label="글 종류">${[['', '모든 글'], ['op', '수술·시술'], ['week', '주간보고'], ['talk', '면담 기록'], ['out', '뺀 글']].map(([k, t]) => opt(k, t, f.kind))}</select>
        <button type="button" class="pill" id="p-fresh" data-do="only" data-v="fresh" aria-pressed="${String(f.fresh)}">아직 안 본 글만 ${base.filter(i => i.fresh).length}</button>
        <button type="button" class="pill" id="p-mine" data-do="only" data-v="mine" aria-pressed="${String(f.mine)}">내가 지도한 글만</button>
      </div>`, id && 'open-pane');
  };
  DO.moreList = () => { S.n += 30; draw(); };
  DO.only = b => { S.f[b.dataset.v] = !S.f[b.dataset.v]; tab.set('f', S.f); S.n = 30; if (wide()) swap('read'); draw(); };
  app.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.f) { S.f[t.dataset.f] = t.value; tab.set('f', S.f); S.n = 30; if (wide()) swap('read'); draw(); }
    if ('redraw' in t.dataset) { dirty = true; draw(); }
  });

  /* 쓴 글: 읽는 칸 */
  function pane(i) {
    const x = i.x, back = html`<a class="txt toList" href="#read">← 글 목록</a>`;
    const outNote = x.out && html`<div class="note row">${byWhom(x.out.by)} 뺀 글입니다. 시트에는 남아 있습니다.<button type="button" class="txt end" data-do="out" data-t="${T[i.type]}" data-v="${x.id}">되돌리기</button></div>`;
    const removing = S.mode === 'out' && html`<div class="note warn"><p>이 글을 뺄까요? 시트에는 남아 있어 언제든 되돌릴 수 있습니다.</p><div class="row" style="margin-top:10px"><button type="button" class="btn warn" data-do="out" data-t="${T[i.type]}" data-v="${x.id}" data-on="1">빼기</button><button type="button" class="btn" data-do="mode" data-v="">그만두기</button></div></div>`;
    return html`${back}${{ post: panePost, fb: paneLone, talk: paneTalk }[i.type](i, outNote, removing)}`;
  }
  const T = { post: 'posts', fb: 'feedback', talk: 'talks' };
  const evals = g => g && g.some(Boolean) && html`<div class="evals">${ITEMS.map((t, k) => g[k] && html`<div><span>${t}</span><b class="v${LEVELS.indexOf(g[k]) + 1}">${g[k]}</b></div>`)}</div>`;
  const mode = (m, label, cls) => html`<button type="button" class="${cls}" data-do="mode" data-v="${m}">${label}</button>`;
  DO.mode = b => { if (!b.dataset.v && FORM && $('#pane form.sheet')) toss(FORM.draft); S.mode = b.dataset.v; draw(); if (S.mode) reveal(); };
  function reveal() { // 넓은 화면에서는 오른쪽 칸만, 좁은 화면에서는 페이지를 움직입니다
    const pane = $('#pane'), form = $('form.sheet', pane), el = S.mode === 'out' ? $('.note.warn .row', pane).parentNode : form && (form.closest('.fbox') || form);
    if (!el) return;
    if (wide()) {
      pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 20;
      const box = pane.getBoundingClientRect(), under = box.bottom + 16 - innerHeight; // 창이 낮으면 칸 전체가 보이게 페이지도 올립니다
      if (under > 0) scrollBy(0, Math.min(under, box.top - parseFloat(getComputedStyle(pane).top)));
    } else el.scrollIntoView({ block: S.mode === 'out' ? 'center' : 'start' });
  }
  const saved = text => r => { apply(r.sets); S.mode = ''; draw(); toast(text); };

  function fbForm(f, post) { // 피드백 쓰는 칸. post가 있으면 이름, 날짜, 수술명은 글에서 가져옵니다
    const key = `T.${who.T.name}.fb.${f.id || (post ? post.id : 'new')}`, d = draftOf(key), v = d || f;
    const fields = FORMS['피드백'].filter(q => !post || q.k === 'sup' || q.k === 'grid' || q.k === 'text');
    const name = post && (S.all.people.find(p => p.id === post.pid) || {}).name;
    return sheet({
      role: 'T', kind: '피드백', fields, draft: key, sups: S.all.sups, verb: '저장',
      build: q => post ? { ...q, pid: post.pid, date: post.date, title: post.title } : q,
      req: q => ({ do: 'fb', fb: { ...q, id: f.id || idFor(key, 'f'), post: post ? post.id : '' } }),
      done: r => { if (post || f.id) return saved(f.id ? '피드백을 고쳤습니다.' : '피드백을 저장했습니다.')(r); apply(r.sets); S.mode = ''; go('read-' + r.id); toast('피드백을 저장했습니다.'); },
      body: html`${draftNote(d, key, f.id)}${!post && NOID}${blocks(fields, v, { sups: S.all.sups, people: pickable(f.pid) })}`,
      foot: html`<div class="row"><button class="btn teal">저장</button>${(post || f.id) && mode('', '그만두기', 'btn')}<span class="edited">${name && f.show !== false ? `저장하면 ${name} 선생님에게 바로 보입니다.` : ''}</span></div>`
    });
  }
  function fbBox(f, post) {
    if (S.mode === 'fix:' + f.id) return html`<div class="fbox"><h3>피드백 고치기</h3>${fbForm(f, post)}</div>`;
    return html`<div class="fbox"><h3>${profs(f.sup)} 피드백 · ${md(Gate.day(f.at))}${!f.show && ' · 전공의에게는 안 보임'}</h3>
      ${f.text && html`<p>${f.text}</p>`}${tally(f.grid) && html`<p class="sum">${tally(f.grid)}</p>`}
      ${shortWas(f)}${S.was === f.id && f.edited && 'text' in f.edited.was && html`<p class="was">처음 쓴 글: ${f.edited.was.text}</p>`}
      ${editedLine(f)}
      <div class="row">${mode('fix:' + f.id, '고치기', 'txt teal')}
        <button type="button" class="txt teal" data-do="show" data-v="${f.id}" data-on="${f.show ? '' : 1}">${f.show ? '전공의에게 숨기기' : '전공의에게 보이기'}</button>
        ${post && html`<button type="button" class="txt teal" data-do="pair" data-v="${f.id}" data-p="">이 글에서 떼기</button>`}
        ${post && html`<button type="button" class="txt warn end" data-do="out" data-t="feedback" data-v="${f.id}" data-on="1">빼기</button>`}</div></div>`;
  }
  function panePost(i, outNote, removing) {
    const p = i.x, op = isOp(p), fbs = S.all.fbs.filter(f => f.post === p.id && !f.out);
    const head = html`<div><p class="meta">${p.name} · ${i.year}년차 · ${when(p)}</p><h2>${op ? p.title : nth(p.date) + ' 주간보고'}</h2>
      ${op && html`<p class="meta">${[p.kind, p.part, profs(p.sup), EPA[p.epa - 1]].filter(Boolean).join(' · ')}</p>`}
      ${p.src === 'form' && html`<p class="edited">구글폼으로 낸 글입니다.</p>`}</div>`;
    if (S.mode === 'edit') return html`${head}${editPost(p)}`;
    const mineDone = fbs.some(f => f.sup === who.T.name);
    return html`${head}${outNote}
      ${!p.pid && html`<div class="note warn"><b>명단에 없는 이름입니다: ${p.name}</b>‘글 고치기’에서 전공의를 골라 주시면 그 사람의 기록으로 들어갑니다.</div>`}
      <div class="stack" style="gap:14px">${reading(p)}${shortWas(p)}${editedLine(p)}</div>
      ${op && p.self.some(Boolean) && html`<div><h3 style="color:var(--blue-ink);margin-bottom:4px">자기평가</h3>${evals(p.self)}</div>`}
      ${fbs.map(f => fbBox(f, p))}
      ${S.mode === 'fb' && html`<div class="fbox"><h3>피드백 쓰기</h3><p class="sum">이름, 날짜, 수술명은 이미 채워져 있습니다.</p>${fbForm({ sup: who.T.name, grid: [] }, p)}</div>`}
      ${removing}
      ${!p.out && !S.mode && html`<div class="row">
        ${op && p.pid && !mineDone && mode('fb', '피드백 쓰기', 'btn teal')}
        <button type="button" class="btn line-teal ${p.seen && 'on'}" data-do="seen" data-v="${p.id}" data-on="${p.seen ? '' : 1}" aria-pressed="${String(!!p.seen)}">${p.seen ? '확인함' : '확인했어요'}</button>
        ${mode('edit', '글 고치기', 'btn line-blue')}
        ${mode('out', '잘못 들어온 글 빼기', 'txt warn end')}</div>`}`;
  }
  function editPost(p) {
    const key = `T.${who.T.name}.edit.${p.id}`, d = draftOf(key), v = d || p, kind = isOp(p) ? v.kind || p.kind : p.kind;
    const person = { k: 'pid', t: '전공의', y: 'person', must: true }, fields = [person, ...FORMS[kind]];
    return sheet({
      role: 'T', kind, fields, draft: key, sups: S.all.sups, verb: '저장',
      req: q => ({ do: 'edit', post: { ...q, id: p.id, kind, pid: readForm($('form.sheet'), [person]).pid } }),
      done: saved('고쳤습니다. 처음 낸 글도 남아 있습니다.'),
      body: html`${draftNote(d, key, true)}${isOp(p) && kindSeg(kind)}${field(person, v, { people: pickable(p.pid) })}${blocks(FORMS[kind], v, { sups: S.all.sups })}`,
      foot: html`<div class="row"><button class="btn teal">저장</button>${mode('', '그만두기', 'btn')}</div><p class="edited">고쳐도 전공의가 처음 낸 글은 시트에 그대로 남습니다.</p>`
    });
  }
  function paneLone(i, outNote, removing) {
    const f = i.x;
    if (S.mode === 'fix:' + f.id) return html`<h2>피드백 고치기</h2>${fbForm(f, null)}`;
    const near = S.all.posts.filter(p => p.pid === f.pid && isOp(p) && !p.out && Math.abs(D(p.date) - D(f.date)) <= 14 * 86400000)
      .sort((a, b) => Math.abs(D(a.date) - D(f.date)) - Math.abs(D(b.date) - D(f.date)));
    return html`<div><p class="meta">${f.name} · ${i.year}년차 · ${full(f.date)}</p><h2>${f.title}</h2><p class="meta">피드백만 있고 전공의 글은 아직 없습니다</p></div>
      ${outNote}${fbBox(f, null)}
      ${!f.out && S.mode !== 'pair' && html`<p class="note">${f.name} 선생님의 화면에는 ‘교수님이 먼저 적어 주셨습니다’라고만 나옵니다. 자기 기록을 내면 피드백 내용이 보입니다.</p>`}
      ${S.mode === 'pair' && html`<div><h3>어느 글에 대한 피드백인가요?</h3>${near.length ? near.map(p => html`<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0"><span style="flex:1">${full(p.date)} · ${p.title}</span><button type="button" class="btn line-teal" data-do="pair" data-v="${f.id}" data-p="${p.id}">이 글입니다</button></div>`) : html`<p class="edited">앞뒤 두 주 안에 쓴 수술·시술 기록이 없습니다.</p>`}<div style="margin-top:10px">${mode('', '그만두기', 'btn')}</div></div>`}
      ${removing}
      ${!f.out && !S.mode && html`<div class="row">${mode('pair', '이미 쓴 글에 붙이기', 'btn line-teal')}${mode('out', '잘못 쓴 피드백 빼기', 'txt warn end')}</div>`}`;
  }
  function talkForm(t) {
    const key = `T.${who.T.name}.talk.${t.id || 'new'}`, d = draftOf(key), v = d ? { ...d, pid: d.pid || t.pid } : t;
    return sheet({
      role: 'T', kind: '면담', fields: FORMS['면담'], draft: key, sups: S.all.sups, verb: '저장',
      req: q => ({ do: 'talk', talk: { ...q, id: t.id || idFor(key, 't') } }),
      done: r => { if (t.id) return saved('면담 기록을 고쳤습니다.')(r); apply(r.sets); go('read-' + r.id); toast('면담 기록을 저장했습니다.'); },
      body: html`${draftNote(d, key, t.id)}${blocks(FORMS['면담'], v, { sups: S.all.sups, people: pickable(t.pid) })}`,
      foot: html`<div class="row"><button class="btn teal">저장</button>${t.id ? mode('', '그만두기', 'btn') : html`<a class="btn" href="#read">그만두기</a>`}<span class="edited">면담 기록은 전공의에게 보이지 않습니다.</span></div>`
    });
  }
  function paneTalk(i, outNote, removing) {
    const t = i.x;
    if (S.mode === 'edit') return html`<h2>면담 기록 고치기</h2>${talkForm(t)}`;
    return html`<div><p class="meta">${t.name} · ${i.year}년차 · ${full(t.date)}</p><h2>면담 기록</h2><p class="meta">${profs(t.sup)} · ${t.period} · 전공의에게는 보이지 않습니다</p></div>
      ${outNote}<div class="stack" style="gap:14px">${reading({ ...t, kind: '면담' }).filter(Boolean)}${shortWas(t)}${editedLine(t)}</div>${removing}
      ${!t.out && !S.mode && html`<div class="row">${mode('edit', '고치기', 'btn line-blue')}${mode('out', '빼기', 'txt warn end')}</div>`}`;
  }
  DO.seen = b => act(b, '저장 중', { do: 'seen', id: b.dataset.v, on: !!b.dataset.on });
  DO.show = b => act(b, '저장 중', { do: 'show', id: b.dataset.v, on: !!b.dataset.on }, () => { draw(); toast(b.dataset.on ? '이제 전공의에게 보입니다.' : '전공의에게 숨겼습니다.'); });
  DO.pair = b => act(b, '저장 중', { do: 'pair', id: b.dataset.v, post: b.dataset.p }, () => { S.mode = ''; if (b.dataset.p) { S.modeFor = b.dataset.p; go('read-' + b.dataset.p); } else draw(); toast(b.dataset.p ? '글에 붙였습니다.' : '글에서 떼었습니다. 목록에 따로 나옵니다.'); });
  DO.out = b => {
    const { t, v, on } = b.dataset;
    act(b, '저장 중', { do: 'out', t, id: v, on: !!on }, () => {
      S.mode = ''; draw();
      if (on) toast('뺐습니다. 시트에는 남아 있습니다.', { label: '되돌리기', run: () => ask('T', { do: 'out', t, id: v }).then(r => { apply(r.sets); draw(); toast('되돌렸습니다.'); }).catch(() => {}) });
      else toast('되돌렸습니다.');
    });
  };

  /* 첫 화면의 "전공의에게 피드백 쓰기" */
  VIEWS.feedback = () => {
    const me = who.T.name, since = plus(today(), -60);
    const here = new Set(S.all.people.filter(comes).map(p => p.id));
    const wait = S.all.posts.filter(p => isOp(p) && here.has(p.pid) && !p.out && p.date >= since && !S.all.fbs.some(f => f.post === p.id && !f.out))
      .sort((a, b) => (b.sup === me) - (a.sup === me) || b.date.localeCompare(a.date));
    const mineN = wait.filter(p => p.sup === me).length;
    const li = p => html`<a class="li" href="#read-${p.id}" data-do="fbNow" data-v="${p.id}"><span class="d">${+p.date.slice(5, 7)}.${+p.date.slice(8)}</span><span class="p"><b>${p.name}</b> <small>${p.year}년차</small></span><span class="t">${p.title}<small>${p.kind} · ${profs(p.sup)}</small></span><span class="s"><span class="tag fb">쓰기</span></span></a>`;
    return shell('', '피드백 쓰기', html`
      <div class="two"><section class="card list"><div class="sec"><h2>어느 수술인가요?</h2><p class="edited">아직 피드백이 없는 최근 두 달의 글입니다. 누르면 글을 읽고 바로 쓸 수 있습니다.</p></div>
        ${mineN > 0 && html`<h3 class="cap">${prof(me)}이 지도한 글</h3>${wait.slice(0, mineN).map(li)}`}
        ${wait.length > mineN && html`<h3 class="cap">${mineN ? '다른 교수님이 지도한 글' : '최근 글'}</h3>${wait.slice(mineN).map(li)}`}
        ${!wait.length && html`<p class="none">피드백을 기다리는 글이 없습니다.</p>`}</section>
      <section class="card sec"><h2>전공의 글이 아직 없나요?</h2><p class="edited" style="margin-bottom:18px">이름과 날짜를 골라 먼저 쓰시면, 전공의가 글을 낼 때 짝이 맞습니다.</p>${fbForm({ sup: me, date: today(), grid: [] }, null)}</section></div>`);
  };
  DO.fbNow = b => { S.mode = 'fb'; S.modeFor = b.dataset.v; go('read-' + b.dataset.v); }; // 글을 먼저 읽도록 맨 위부터 보여 줍니다
  VIEWS.talk = pid => {
    const t = today(), half = +t.slice(8) <= 15 ? '전반' : '후반';
    return shell('', '면담 기록 쓰기', html`<section class="card sec talkform">${NOID}${talkForm({ pid: S.all.people.some(p => p.id === pid) ? pid : '', sup: who.T.name, date: t, period: `${t.slice(0, 7)} ${half}` })}</section>`);
  };

  /* 제출현황, 월간 보고서, 명단이 같이 쓰는 것: 달 바꾸는 칸, 한 줄 모양 */
  const bySenior = (a, b) => b.year - a.year || a.name.localeCompare(b.name, 'ko');
  const monthOf = p => (p.kind === '주간보고' ? plus(p.date, 3) : p.date).slice(0, 7); // 주간보고는 그 주의 목요일이 든 달로 셉니다
  const monthBar = (m, back, next) => html`<div class="mon" role="group" aria-label="달 바꾸기">${back || html`<span aria-hidden="true">←</span>`}<h2 id="monthName">${month(m)}</h2>${next || html`<span aria-hidden="true">→</span>`}</div>`;
  const toMonth = (to, m, sign) => html`<a href="#${to}" aria-label="${month(m)}">${sign}</a>`;
  function line(to, d, t, sub, tag, more) { // to가 없으면 누를 수 없는 줄입니다. tag: [모양, 글자]
    const inner = html`${d && html`<span class="d">${d}</span>`}<span class="t"><b>${t}</b>${sub && html`<small>${sub}</small>`}</span>${tag && html`<span class="tag ${tag[0]}">${tag[1]}</span>`}${more}`;
    return to ? html`<a class="it ${d && 'day'}" href="#${to}">${inner}</a>` : html`<div class="it ${d && 'day'}">${inner}</div>`;
  }
  const dot = s => `${+s.slice(5, 7)}.${+s.slice(8)}`;

  /* 제출현황: 전공의마다 수술·시술, 주간보고, 면담을 세 칸으로 나란히 */
  VIEWS.status = arg => {
    const A = S.all, now = today(), m = /^\d{4}-\d{2}$/.test(arg || '') ? arg : now.slice(0, 7);
    const on = x => !x.out && monthOf(x) === m, latest = (a, b) => b.date.localeCompare(a.date);
    const weeks = []; // 이 달의 주(월요일). 4일이 든 주가 첫 주이고, 아직 오지 않은 주는 뺍니다
    for (let w = Gate.monday(m + '-04'); plus(w, 3).slice(0, 7) === m && w <= now; w = plus(w, 7)) weeks.push(w);
    const rows = [...A.people].sort(bySenior).map(p => {
      const its = x => x.pid === p.id && on(x), posts = A.posts.filter(its), here = nowIn(p, m);
      const ops = posts.filter(isOp), reps = posts.filter(x => !isOp(x)), talks = A.talks.filter(its).sort(latest), lone = A.fbs.filter(f => !f.post && its(f));
      const miss = here ? weeks.filter(w => !reps.some(x => x.date === w)) : [];
      return { p, here, ops, reps, talks, lone, miss, late: miss.filter(w => plus(w, 6) < now), bare: ops.filter(x => !A.fbs.some(f => f.post === x.id && !f.out)),
        last: posts.reduce((a, x) => Math.max(a, x.at), 0), any: posts.length + talks.length + lone.length };
    }).filter(r => r.here || r.any);
    const sum = k => rows.reduce((n, r) => n + r[k].length, 0), names = (list, f) => list.map(f).join(' · ');
    const top = (cls, t, n, left) => html`<div class="${cls}"><h3>${t}</h3><b>${n}</b><p>${left ? html`<em>아직</em> ${left}` : '빠진 것이 없습니다'}</p></div>`;
    const lane = (cls, t, n, list, none) => html`<section class="lane ${cls}"><h3>${t}<span>${n}</span></h3>${list.length ? list : html`<p class="nil">${none}</p>`}</section>`;
    const card = r => {
      const ops = [...r.ops.map(x => [x, r.bare.includes(x) ? ['', '피드백 없음'] : ['fb', '피드백 씀']]), ...r.lone.map(x => [x, ['wait', '전공의 글 없음']])].sort((a, b) => latest(a[0], b[0]));
      const wk = [...r.reps.map(x => ({ date: x.date, x })), ...r.miss.map(date => ({ date }))].sort(latest);
      return html`<article class="card who3"><header><h2>${r.p.name} <small>${r.p.year}년차</small></h2><p>${r.last ? '마지막으로 낸 날 ' + md(Gate.day(r.last)) : '이달에 낸 글이 아직 없습니다'}</p></header>
        <div class="lanes">
          ${lane('op', '수술·시술', r.ops.length + '건', ops.map(([x, tag]) => line('read-' + x.id, dot(x.date), x.title, profs(x.sup), tag)), '이달 기록이 없습니다')}
          ${lane('week', '주간보고', r.reps.length + '건', wk.map(({ date, x }) => x ? line('read-' + x.id, '', week(date), x.learned || x.cases, ['seen', '냈음']) : line('', '', week(date), '', r.late.includes(date) ? ['wait', '아직'] : ['', '이번 주'])), '이달 보고가 없습니다')}
          ${lane('talk', '면담', r.talks.length + '번', r.talks.length || !r.here ? r.talks.map(t => line('read-' + t.id, '', md(t.date), `${profs(t.sup)} · ${t.goal ? '목표: ' + t.goal : t.content}`, ['did', '했음'])) : [line('talk-' + r.p.id, '', `${+m.slice(5)}월 면담`, '누르면 면담 기록을 쓸 수 있습니다', ['wait', '아직'])], '이달 면담이 없습니다')}
        </div></article>`;
    };
    const older = [...A.posts, ...A.fbs, ...A.talks].some(x => monthOf(x) < m), lost = A.posts.filter(x => !x.pid && on(x)), noPost = sum('lone'), noFb = sum('bare');
    return shell('status', '제출현황', html`
      <div class="tool">${monthBar(m, older && toMonth('status-' + step(m, -1), step(m, -1), '←'), m < now.slice(0, 7) && toMonth('status-' + step(m, 1), step(m, 1), '→'))}<p class="edited">줄을 누르면 쓴 글이 열립니다.</p></div>
      ${rows.length ? html`<section class="card sum3" aria-label="${month(m)} 모두 더한 것">
        ${top('op', '수술·시술', sum('ops') + '건', [noPost && `전공의 글 ${noPost}건`, noFb && `피드백 ${noFb}건`].filter(Boolean).join(' · '))}
        ${top('week', '주간보고', sum('reps') + '건', names(rows.filter(r => r.late.length), r => `${r.p.name} ${r.late.length}주`))}
        ${top('talk', '면담', sum('talks') + '번', names(rows.filter(r => r.here && !r.talks.length), r => r.p.name))}</section>
      ${rows.map(card)}` : html`<p class="card none">이달에 수련한 전공의가 없습니다.</p>`}
      ${lost.length > 0 && html`<section class="card list"><h3 class="cap">이름이 명단과 맞지 않는 글</h3>${lost.map(x => line('read-' + x.id, dot(x.date), isOp(x) ? x.title : '주간보고', x.name, ['wait', '이름 확인']))}</section>`}`);
  };

  /* 월간 보고서. 지도전문의에게는 안에 면담 가이드가 함께 보입니다 */
  const byMonth = (a, b) => a.month.localeCompare(b.month);
  const noReport = html`<div class="card none">찾을 수 없습니다.</div>`;
  const byAi = at => html`<p class="edited">AI가 ${md(Gate.day(at))}까지의 기록을 읽고 정리했습니다. 틀린 곳이 있을 수 있습니다.</p>`;
  const bullets = list => html`<ul class="dots2">${list.map(x => html`<li>${x}</li>`)}</ul>`;
  const guideBox = (g, r, pid) => html`<section class="card guide"><header><h2>면담 가이드 <span class="tag">지도전문의에게만 보입니다</span></h2><p>${g.focus}</p></header>
      ${g.topics.length > 0 && html`<h3>이야기할 것</h3><ol>${g.topics.map(t => html`<li><span>${t.title}</span><b>“${t.ask}”</b><small>${t.why}</small></li>`)}</ol>`}
      ${g.goals.length > 0 && html`<h3>전에 정한 목표</h3><ul class="goals">${g.goals.map(t => html`<li><b>${t.goal}</b><small>${t.now}</small></li>`)}</ul>`}
      ${g.care.length > 0 && html`<h3>살필 점</h3>${bullets(g.care)}`}
      <footer>${byAi(r.at)}<a class="btn teal" href="#talk-${pid}">면담 기록 쓰기</a></footer></section>`;
  function reportBody(r, m, posts, pid) { // posts: { ..., fbs }. pid와 면담 가이드(r.guide)는 지도전문의 화면에만 있습니다
    const mine = posts.filter(p => monthOf(p) === m).sort((a, b) => stamp(b).localeCompare(stamp(a))), ops = mine.filter(isOp), weeks = mine.filter(p => !isOp(p));
    const to = p => pid ? 'read-' + p.id : '', num = (cls, n, t) => html`<div class="${cls}"><b>${n}</b>${t}</div>`;
    const part3 = (cls, t, list) => list && list.length > 0 && html`<div class="${cls}"><h3>${t}</h3>${bullets(list)}</div>`;
    const glance = html`<section class="card glance"><header><h2>한눈에 보기</h2><p>${r.sum.lead}</p></header>
        <div class="nums">${num('op', ops.length, '수술·시술')}${num('week', weeks.length, '주간보고')}${num('fb', ops.reduce((s, p) => s + p.fbs.length, 0), '받은 피드백')}</div>
        <div class="pts">${part3('v1', '잘한 점', r.sum.grew)}${part3('v3', '더 다듬을 점', r.sum.work)}${part3('v4', '다음에 해 볼 것', r.sum.next)}</div><footer>${byAi(r.at)}</footer></section>`;
    const opCard = ops.length > 0 && html`<section class="card recs op"><h2>수술·시술 <span>${ops.length}건</span></h2>${ops.map(p => line(to(p), dot(p.date), p.title, `${profs(p.sup)} · ${EPA[p.epa - 1]}`, '',
      p.fbs.map(f => html`<span class="fbq"><i>${profs(f.sup)} 피드백${f.show === false && ' (전공의에게는 안 보임)'}</i>${f.text || tally(f.grid)}</span>`)))}</section>`;
    const weekCard = weeks.length > 0 && html`<section class="card recs week"><h2>주간보고 <span>${weeks.length}건</span></h2>${weeks.map(p => line(to(p), '', week(p.date), p.learned || p.cases))}</section>`;
    return html`<div class="rep two2"><div>${glance}${r.guide && opCard}</div><div>${r.guide ? guideBox(r.guide, r, pid) : opCard}${weekCard}</div></div>`;
  }
  const reportBar = (view, same, x) => { const k = same.indexOf(x), go = (q, sign) => q && toMonth(`${view}-${q.id}`, q.month, sign); return monthBar(x.month, go(same[k - 1], '←'), go(same[k + 1], '→')); };
  VIEWS.month = id => { // 전공의: 내 월간 보고서
    const m = S.mine, same = [...m.reports].sort(byMonth), x = same.find(q => q.id === id);
    return html`<main class="page mine"><header class="top"><a class="back" href="#my">← 내 기록</a><h1>${x ? month(x.month) : ''} 월간 보고서</h1><p>${who.R.name} 선생님</p></header>
      ${same.length > 1 && x && html`<div class="tool">${reportBar('month', same, x)}</div>`}${x ? reportBody(x, x.month, m.posts) : noReport}</main>`;
  };
  VIEWS.reports = id => { // 지도전문의: 달과 사람을 고르면 바로 보고서가 나옵니다. 처음에는 가장 최근 달의 첫 사람
    const A = S.all, title = '월간 보고서', people = [...A.people].sort(bySenior), of = (pid, m) => A.reports.find(q => q.pid === pid && q.month === m);
    const months = [...new Set(A.reports.map(q => q.month))].sort(), first = m => { const p = people.find(q => of(q.id, m)); return p && of(p.id, m); };
    if (!months.length) return shell('reports', title, html`<p class="card none">아직 만든 보고서가 없습니다.</p>`);
    const x = id ? A.reports.find(q => q.id === id) : first(months[months.length - 1]), p = x && people.find(q => q.id === x.pid);
    if (!p) return shell('reports', title, noReport);
    const k = months.indexOf(x.month), go = (m, sign) => m && toMonth('reports-' + (of(p.id, m) || first(m)).id, m, sign);
    const posts = A.posts.filter(q => q.pid === p.id && !q.out).map(q => ({ ...q, fbs: A.fbs.filter(f => f.post === q.id && !f.out) }));
    return shell('reports', `${p.name} · ${+x.month.slice(5)}월 ${title}`, html`
      <div class="tool">${monthBar(x.month, go(months[k - 1], '←'), go(months[k + 1], '→'))}
        <nav class="pills" aria-label="전공의">${people.filter(q => of(q.id, x.month) || nowIn(q, x.month)).map(q => { const o = of(q.id, x.month);
          return o ? html`<a class="pill" href="#reports-${o.id}" ${raw(q === p ? 'aria-current="page"' : '')}>${q.name} <small>${q.year}년차</small></a>` : html`<span class="pill off">${q.name} <small>아직 없음</small></span>`; })}</nav></div>
      ${reportBody(x, x.month, posts, p.id)}`);
  };

  /* 전공의 명단 */
  VIEWS.people = arg => {
    if (!S.adm) return shell('people', '전공의 명단', html`<section class="card sec" style="max-width:480px;width:100%;margin:0 auto">
      <h2>관리자만 고칠 수 있습니다</h2><p class="edited">전공의를 넣고 빼는 곳입니다. 관리자 비밀번호를 넣어 주세요.</p>
      <p class="err" id="adminBad" role="alert" hidden></p>
      <form data-send="admin" class="sheet" style="margin-top:14px"><label class="lab" for="adminPw">관리자 비밀번호</label><input type="password" id="adminPw" name="pw" autocomplete="off">
      <div class="row" style="margin-top:14px"><button class="btn teal">명단 열기</button></div></form>${hint('admin')}</section>`);
    if (!S.roster) {
      ask('T', { do: 'people' }).then(r => { S.roster = r.people; if (now().view === 'people') draw(); }).catch(e => { if (!(e instanceof Shut)) toast('명단을 열지 못했습니다. 다시 눌러 주세요.'); });
      return shell('people', '전공의 명단', html`<p class="load">명단을 여는 중입니다</p>`);
    }
    const m = today().slice(0, 7), see = S.month || m, cur = arg === 'new' ? { year: '1', from: see < m ? m : see, to: '' } : S.roster.find(p => p.id === arg);
    if (cur) return shell('people', arg === 'new' ? '새 전공의 넣기' : `${cur.name} 선생님 정보 고치기`, html`<div class="two"><section class="card sec">
      <form class="sheet" data-send="person" data-id="${cur.id || ''}" novalidate>
        <div class="cols"><div class="fld" data-k="name"><label class="lab" for="n-name">이름</label><input id="n-name" name="name" value="${cur.name || ''}" autocomplete="off"><p class="err" hidden></p></div>
        <div class="fld" data-k="mail"><label class="lab" for="n-mail">메일 <small>(링크를 보낼 곳)</small></label><input id="n-mail" name="mail" type="email" value="${cur.mail || ''}" autocomplete="off"><p class="err" hidden></p></div></div>
        <fieldset class="fld" data-k="year"><legend class="lab">년차</legend><div class="chips">${[1, 2, 3, 4].map(y => html`<label class="chip"><input type="radio" name="year" value="${y}" ${raw(String(y) === cur.year ? 'checked' : '')}><span>${y}년차</span></label>`)}</div><p class="err" hidden></p></fieldset>
        <div class="cols"><div class="fld" data-k="from"><label class="lab" for="n-from">시작한 달</label><input id="n-from" name="from" type="month" value="${cur.from}"><p class="err" hidden></p></div>
        <div class="fld" data-k="to"><label class="lab" for="n-to">끝나는 달 <small>(계속 있으면 비움)</small></label><input id="n-to" name="to" type="month" value="${cur.to}"><p class="err" hidden></p></div></div>
        <div class="row"><button class="btn teal">저장</button><a class="btn" href="#people">그만두기</a></div></form></section>
      ${cur.id ? html`<section class="card sec side"><h2>링크가 다른 사람에게 알려졌나요?</h2><p>새 링크를 만들면 전에 보낸 링크는 더 열리지 않습니다. 쓴 글은 그대로 남습니다.</p><button type="button" class="btn line-warn" data-do="newLink" data-v="${cur.id}">링크 새로 만들기</button></section>`
        : html`<section class="card sec side"><h2>저장한 다음</h2><ol class="steps"><li>그 사람만의 링크가 만들어집니다.</li><li>명단에서 ‘링크 복사’나 ‘메일로 보내기’를 눌러 전합니다.</li><li>받은 사람이 링크를 열고 숫자 4자리를 정합니다. 그 뒤로는 이름과 번호로 들어옵니다.</li></ol></section>`}</div>`);
    const open = see >= m, M = +see.slice(5) + '월';
    const span = p => p.from ? `${month(p.from)}부터 ${p.to ? month(p.to) + '까지' : '계속'}` : '들어 있는 달이 없습니다';
    const head = (p, tag) => html`<header><h3>${p.name} <small>${p.year}년차</small></h3>${tag}</header>`;
    const put = (p, to, text) => html`<button type="button" class="btn line-teal" data-do="monthIn" data-v="${p.id}" data-to="${to}">${text}</button>`;
    const eraser = p => html`<button type="button" class="txt warn" data-do="erase" data-v="${p.id}" aria-label="${p.name} 선생님을 명단에서 지우기">지우기</button>`;
    const wrote = p => ['posts', 'fbs', 'talks'].some(k => S.all && S.all[k].some(x => x.pid === p.id));
    const sure = p => S.erase === p.id && html`<div class="note warn"><b>${p.name} 선생님을 명단에서 아예 지울까요?</b>더는 들어올 수 없습니다. ${wrote(p) ? '쓴 기록은 지도전문의 화면에 그대로 남습니다.' : '아직 기록이 없는 사람이라 이름도 사라집니다.'}
        <div class="row"><button type="button" class="btn warn" data-do="eraseYes" data-v="${p.id}">지우기</button><button type="button" class="btn" data-do="eraseNo">그만두기</button></div></div>`;
    const inCard = p => html`<li class="card man">${head(p, p.locked ? html`<span class="tag wait">번호 잠김</span>` : p.pin ? html`<span class="tag seen">쓰는 중</span>` : html`<span class="tag">아직 안 들어옴</span>`)}
        <p>${span(p)}${p.mail && html`<br>${p.mail}`}</p>
        ${S.linkOf === p.id && html`<input class="linkbox" readonly value="${SURYEON.link(p.key)}" aria-label="${p.name} 선생님의 링크">`}
        ${open && html`<div class="acts"><button type="button" class="btn line-teal" data-do="copy" data-v="${p.id}">링크 복사</button>${p.mail && html`<button type="button" class="btn line-teal" data-do="mail" data-v="${p.id}">메일로 보내기</button>`}</div>
        ${SURYEON.tryLink && html`<button type="button" class="txt teal" data-do="tryLink" data-v="${p.key}">시험용: 이 링크로 열어 보기</button>`}
        <footer>${p.pin && html`<button type="button" class="txt teal" data-do="renew" data-v="${p.id}">번호 초기화</button>`}<a class="txt teal" href="#people-${p.id}">정보 고치기</a><span class="end"><button type="button" class="txt warn" data-do="monthOut" data-v="${p.id}">${M}부터 빼기</button>${eraser(p)}</span></footer>${sure(p)}`}</li>`;
    const outCard = p => html`<li class="card man off">${head(p, see === m && comes(p) && html`<span class="tag wait">${+m.slice(5)}월 ${Gate.GRACE}일까지 열림</span>`)}<p>${span(p)}</p><div class="acts">${put(p, see, M + '만 넣기')}${put(p, '', M + '부터 계속 넣기')}</div><footer><span class="end">${eraser(p)}</span></footer>${sure(p)}</li>`;
    const sorted = [...S.roster].sort(bySenior), ins = sorted.filter(p => nowIn(p, see)), outs = sorted.filter(p => !nowIn(p, see));
    const turn = (id, n, sign, name) => html`<button type="button" id="${id}" data-do="monthGo" data-v="${n}" aria-label="${name}">${sign}</button>`;
    return shell('people', '전공의 명단', html`${S.mail && html`<section class="card sec"><h2>${S.mail.sent ? '메일을 보냈습니다' : '실제로는 이런 메일이 갑니다'}</h2><p class="edited">받는 사람: ${S.mail.to}<br>제목: ${S.mail.subject}</p><p class="was">${S.mail.body}</p><button type="button" class="btn" style="margin-top:12px" data-do="unmail">닫기</button></section>`}
      <div class="tool">${monthBar(see, turn('monthPrev', -1, '←', '앞 달'), turn('monthNext', 1, '→', '다음 달'))}${open && html`<a class="btn teal end" href="#people-new">새 전공의 넣기</a>`}</div>
      <section id="ins" class="folks"><header><h2>${M} 전공의 ${ins.length}명</h2><p>${open ? `이 명단에 있는 사람만 그 달에 들어올 수 있습니다. 순환근무가 끝난 사람은 다음 달 ${Gate.GRACE}일까지 남은 글을 낼 수 있습니다. 빼도 쓴 기록은 그대로 남습니다.` : '지난달 명단은 볼 수만 있습니다.'}</p></header>${ins.length ? html`<ul>${ins.map(inCard)}</ul>` : html`<p class="card none">아직 아무도 없습니다.</p>`}</section>
      ${open && outs.length > 0 && html`<section id="outs" class="folks"><header><h2>${M} 명단에 없는 사람</h2></header><ul>${outs.map(outCard)}</ul></section>`}`);
  };
  SEND.admin = async (form, btn) => {
    const bad = m => { const b = $('#adminBad'); b.textContent = m; b.hidden = false; }, pw = new FormData(form).get('pw');
    if (!pw) return bad('비밀번호를 넣어 주세요.');
    const r = await busy(btn, '여는 중입니다', () => ask('T', { do: 'admin', pw }));
    if (!r) return bad('연결하지 못했습니다. 다시 눌러 주세요.');
    if (r.why === 'locked') return bad(`비밀번호가 여러 번 틀려 잠겼습니다. ${clock(r.until)}부터 다시 열 수 있습니다.`);
    if (!r.ok) { $('#adminPw').select(); return bad('관리자 비밀번호가 다릅니다.'); }
    S.adm = r.adm; S.roster = r.people; draw(true);
  };
  const seen = () => S.month || today().slice(0, 7);
  DO.monthGo = b => { const [y, n] = seen().split('-').map(Number), d = new Date(Date.UTC(y, n - 1 + +b.dataset.v, 1)); S.month = d.toISOString().slice(0, 7); draw(); };
  const setMonth = (b, p, more, text, undo) => act(b, '저장 중', { do: 'month', id: p.id, m: seen(), ...more }, () => { draw(); toast(text, undo); });
  DO.monthIn = b => { const p = S.roster.find(x => x.id === b.dataset.v), to = b.dataset.to; setMonth(b, p, { on: true, to }, `${p.name} 선생님을 넣었습니다.`); };
  DO.monthOut = b => {
    const p = S.roster.find(x => x.id === b.dataset.v), m = seen();
    setMonth(b, p, { on: false }, `${p.name} 선생님을 ${+m.slice(5)}월부터 뺐습니다. 쓴 기록은 그대로 있습니다.`, { label: '되돌리기',
      run: () => act(document.createElement('button'), '', { do: 'month', id: p.id, m, on: true, to: p.to && p.to < m ? m : p.to }, () => { draw(); toast('되돌렸습니다.'); }) });
  };
  DO.erase = b => { S.erase = b.dataset.v; draw(); };
  DO.eraseNo = () => { S.erase = ''; draw(); };
  DO.eraseYes = b => {
    const p = S.roster.find(x => x.id === b.dataset.v), send = (b, on, text, undo) => act(b, '지우는 중', { do: 'erase', id: p.id, on }, () => { S.erase = ''; draw(); toast(text, undo); });
    send(b, true, `${p.name} 선생님을 명단에서 지웠습니다.`, { label: '되돌리기', run: () => send(document.createElement('button'), false, '되돌렸습니다.') });
  };
  SEND.person = async (form, btn) => {
    const d = new FormData(form), p = { id: form.dataset.id };
    ['name', 'mail', 'year', 'from', 'to'].forEach(k => { p[k] = d.get(k) || ''; });
    const r = await busy(btn, '저장하는 중입니다', () => ask('T', { do: 'person', p }));
    if (!r) return toast('저장하지 못했습니다. 다시 눌러 주세요.');
    if (!r.ok) return r.errs ? showErrs(form, r.errs) : toast('저장하지 못했습니다.');
    S.roster = r.people; S.all.people = r.who; go('people'); toast(p.id ? '고쳤습니다.' : '넣었습니다. 이제 링크를 보내 주세요.');
  };
  DO.copy = async b => {
    const p = S.roster.find(x => x.id === b.dataset.v);
    try { await navigator.clipboard.writeText(SURYEON.link(p.key)); toast('링크를 복사했습니다. 그 사람에게만 보내 주세요.'); }
    catch (e) { S.linkOf = p.id; draw(); const i = $('.linkbox'); i.focus(); i.select(); toast('링크를 골라 두었습니다. 복사해서 그 사람에게만 보내 주세요.'); }
  };
  DO.mail = async b => {
    const r = await busy(b, '보내는 중', () => ask('T', { do: 'mail', id: b.dataset.v }));
    if (!r || !r.ok) return toast('메일을 보내지 못했습니다. ‘링크 복사’로 보내 주세요.');
    S.mail = { ...r.mail, sent: !SURYEON.tryLink }; draw(true);
  };
  DO.unmail = () => { S.mail = null; draw(); };
  DO.tryLink = b => openLink(b.dataset.v);
  DO.newLink = b => act(b, '만드는 중', { do: 'renew', id: b.dataset.v, key: true }, () => { go('people'); toast('새 링크를 만들었습니다. 링크를 다시 보내 주세요.'); });
  DO.renew = b => act(b, '저장 중', { do: 'renew', id: b.dataset.v }, () => { draw(); toast('다음에 링크로 들어올 때 새 번호를 정합니다.'); });

  /* ───────── 6. 화면 바꾸기 ───────── */

  // 그림 속 인물: 왼쪽 위 자리와 너비(%)
  const FIGS = { team: [15.156, 33.669, 79.844], teach: [35.078, 41.849, 20.156] };
  VIEWS.home = () => {
    const big = (to, fig, cls, t, s) => html`<a class="big ${cls}" href="#${to}" data-fig-for="${fig}"><b>${t}</b><span>${s}</span></a>`;
    return html`<main class="home" id="home">
      <div class="art" id="art"><img class="base" src="img/billroth.jpg" width="1000" height="1318" alt="젤리크만, 빈 종합병원 빌로트의 수술 강의실 (1890)">
        ${Object.keys(FIGS).map(k => html`<img class="fig" data-fig="${k}" src="img/${k}.webp" alt="" style="left:${FIGS[k][0]}%;top:${FIGS[k][1]}%;width:${FIGS[k][2]}%">`)}
        <p class="credit">A. F. Seligmann, Der Billroth'sche Hörsaal (c. 1890) · Belvedere, Wien</p></div>
      <div class="menu"><p class="eyebrow">JEJU NATIONAL UNIVERSITY HOSPITAL</p><h1>제주대학교 신경외과<br>수련 로그북</h1><div class="rule"></div>
        <section class="r">${big('my', 'team', 'fill', '전공의 로그인', '로그북을 쓰고 내 기록을 봅니다')}</section>
        <section class="t">${big('read', 'teach', 'fill', '지도전문의 로그인', '피드백과 면담 기록을 쓰고 제출현황을 봅니다')}</section>
        <footer>문의: 책임지도전문의 ${SURYEON.chief}<br>이 페이지를 즐겨찾기에 등록 부탁드립니다.<br>${SURYEON.formsNote}</footer></div></main>`;
  };
  // 그림을 가로 80칸, 세로 105칸으로 나눠 어느 인물인지 적어 둔 표 (1 읽는 학생, 2 도구, 3 이야기하는 두 사람, 4 빌로트, 5 수술팀)
  const HIT = (r => { let o = ''; for (let i = 0; i < r.length; i += 2) o += r[i].repeat(parseInt(r[i + 1], 36)); return o; })('0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0z0q3102340z0z023301340w110z043301340v130z033302360s140z033c0q160z3b0s160z3a0t160y3b0t160y3b0a210h170x3303350s180z05340t170z0z02180z0z03170z0z04130z0s540b110r530u580z03540t5a0z03540b430e5c0z01530b450d5e0x540b450b51025f0v5609440d51025e0t59074503550552025e0s5a06460255055i0p5e034a55065h0o5h014a5a0254025101580o5h4b5a0253035101580o5d01534b5b065c0n5d034c540157045d0n5c42014d550156055c0n5c4d5w0n5e4a015w0m5g4201465x0l5i02465x0l5i02475x0j5j0246015x0j5i034351035x0j5h0553035x0i5i0552055w0i5i0652055v0i5k0453045v0i5n0252045v0i5r0459025k0i5r0459035k0h5q055a025k0h5j0c5a035j0i5h0c5b025k0j5h0b5c015l0i5g0d5b015l0h5i0b5c015l0h5o055c015j0j5p045v0k5q035d015h0k5q035d015h0k5q035d015h0k5c0459045d015h0k5d0358055d015h0k5d0456065v0k5e0455065d015h0a26045e0554065d015h082f5b0554075b025h072i5a0355085a025h072l52215121520356075a025f092o5122045607550154025d0b2s035607540254035a0d2q05530a540254035402540d2s062405550254035303540d2z2405540254035303540d2z2504540256015303540d2z2604520356015303540d2z270856015303540d2z280755035203570b2z2b0353055203570b2z2d0e560d2z2b0g540g2z280h530j2z280z022z290z022z280u');
  const figAt = e => { const b = $('#art').getBoundingClientRect(); const x = Math.floor((e.clientX - b.left) / b.width * 80), y = Math.floor((e.clientY - b.top) / b.height * 105); return x < 0 || y < 0 || x > 79 || y > 104 ? '' : ['', '', '', '', 'teach', 'team'][+HIT[y * 80 + x]] || ''; };
  const light = k => { const h = $('#home'); if (!h) return; if (k) h.dataset.hi = k; else delete h.dataset.hi; };
  app.addEventListener('mouseover', e => { const a = e.target.closest('[data-fig-for]'); if (a) light(a.dataset.figFor); });
  app.addEventListener('mouseout', e => { if (e.target.closest('[data-fig-for]')) light(''); });
  app.addEventListener('focusin', e => { const a = e.target.closest('[data-fig-for]'); if ($('#home')) light(a ? a.dataset.figFor : ''); });
  app.addEventListener('mousemove', e => { const a = e.target.closest('#art'); if (a) { const k = figAt(e); light(k); a.style.cursor = k ? 'pointer' : ''; } });
  app.addEventListener('mouseleave', () => light(''));

  const NEED = { my: 'R', write: 'R', week: 'R', fix: 'R', read: 'T', feedback: 'T', talk: 'T', status: 'T', reports: 'T', people: 'T', month: 'R' };
  const now = () => { const m = /^#([a-z]+)(?:-(.+))?$/.exec(location.hash) || []; return VIEWS[m[1]] ? { view: m[1], arg: m[2] || '' } : { view: 'home', arg: '' }; };
  const go = to => { if (location.hash === '#' + to) draw(true); else location.hash = to; };
  const swap = to => { try { history.replaceState(null, '', '#' + to); } catch (e) { location.replace('#' + to); } };

  let shown = '', loading = '', scrolls = {};
  function draw(top) {
    flush();
    const { view, arg } = now(), need = NEED[view], here = view + '-' + arg;
    if (view === 'home') { // 첫 화면으로 나오면 저절로 로그아웃합니다
      S.other = false; S.pick = ''; tab.set('pick', null);
      const out = ['R', 'T'].filter(r => who[r]);
      out.forEach(r => leave(r)); if (out.length) toast('로그아웃했습니다.');
    }
    let page;
    if (need && !who[need]) page = need === 'R' ? enterView() : doorView();
    else if (need && !(need === 'R' ? S.mine : S.all)) {
      page = html`<main class="page"><p class="card load">불러오는 중입니다</p></main>`;
      if (loading !== need) {
        loading = need;
        load(need).then(() => { loading = ''; draw(); })
          .catch(e => { loading = ''; if (e instanceof Shut) { if (who[need]) draw(); return; } app.innerHTML = html`<main class="page"><div class="card none"><p>불러오지 못했습니다.</p><button type="button" class="btn" style="margin-top:14px" data-do="again">다시 불러오기</button></div></main>`; });
      }
    } else page = VIEWS[view](arg);
    const active = document.activeElement, id = active && app.contains(active) && active.id, y = scrollY, pane = $('#pane'), py = pane && pane.scrollTop;
    app.innerHTML = page;
    $$('textarea', app).forEach(fit);
    paintPin();
    const same = here === shown && !top;
    const samePage = same || (view === 'read' && shown.startsWith('read-') && wide());
    if (samePage) scrollTo(0, y);
    if (same && pane && $('#pane')) $('#pane').scrollTop = py;
    if (id && samePage) { const el = document.getElementById(id); if (el) el.focus({ preventScroll: true }); }
    if (!samePage) {
      scrollTo(0, view === 'read' && !arg && scrolls.read ? scrolls.read : 0);
      const h = $('h1', app); if (h && shown) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    }
    if (S.fresh && view === 'my') { const f = S.fresh; const el = $('#r-' + f); if (el && !same) el.scrollIntoView({ block: 'nearest' }); setTimeout(() => { if (S.fresh === f) S.fresh = ''; }, 2500); }
    shown = here;
    document.title = $('h1', app) && view !== 'home' ? $('h1', app).textContent + ' · 수련로그' : '제주대학교 신경외과 수련 로그북';
    freshen(60000);
  }
  function freshen(age) { // 받아 온 지 오래됐으면 조용히 새 글을 받아 옵니다. 쓰는 중에는 건드리지 않습니다
    const role = NEED[now().view], writing = () => S.mode || $('form.sheet');
    if (!role || !who[role] || !(role === 'R' ? S.mine : S.all) || writing() || loading || Date.now() - (S.at[role] || 0) < age) return;
    loading = 'quiet';
    load(role).then(moved => { loading = ''; if (moved && !writing()) draw(); }).catch(() => { loading = ''; S.at[role] = Date.now(); });
  }
  DO.again = () => draw();
  function viaLink() { // 내 링크(#k-…)로 들어왔으면 그 사람 화면으로 갑니다
    const k = /^#k-([A-Za-z0-9]{10,})$/.exec(location.hash);
    if (k) { swap('home'); openLink(k[1]); }
    return !!k;
  }
  addEventListener('hashchange', () => {
    if (viaLink()) return;
    if (shown === 'read-') scrolls.read = scrollY;
    flush(); typed.clear();
    S.drop = ''; S.pin = null; if (now().view !== 'people') { S.mail = null; S.linkOf = ''; S.erase = ''; }
    draw();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { idle(); freshen(10000); } });
  addEventListener('focus', () => freshen(10000));
  addEventListener('resize', (w => () => { if (w !== wide()) { w = wide(); if (now().view === 'read') draw(); } })(wide()));

  app.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (b) {
      if (b.disabled) return;
      const f = DO[b.dataset.do];
      if (f) { e.preventDefault(); Promise.resolve(f(b, e)).catch(x => { if (!(x instanceof Shut)) throw x; }); }
      return;
    }
    const li = e.target.closest('a.li');
    if (li && wide() && now().view === 'read' && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); swap(li.getAttribute('href').slice(1)); draw(); return; } // 넓은 화면에서는 뒤로 가기가 목록 밖으로 나가게
    if (e.target.closest('#art') && !matchMedia('(max-width:880px)').matches) { const k = figAt(e), a = k && $(`[data-fig-for="${k}"]`); if (a) a.click(); }
  });
  app.addEventListener('submit', e => {
    e.preventDefault();
    const f = SEND[e.target.dataset.send], b = e.submitter || $('button:not([type=button])', e.target);
    if (f && !b.disabled) Promise.resolve(f(e.target, b)).catch(x => { if (!(x instanceof Shut)) throw x; });
  });

  return {
    start() { if (!viaLink()) draw(); },
    openLink, go, draw, html, raw, toast, VIEWS, DO, S, md, clock, tally,
    forget() { // 이 기기에 적어 둔 것을 모두 지웁니다
      flush(); keep.wipe(); tab.wipe(); typed.clear(); S.open.clear();
      who.R = who.T = null; FORM = null; loading = '';
      Object.assign(S, { mine: null, all: null, roster: null, body: {}, at: {}, note: {}, mode: '', pin: null, pick: '', other: false, code: null, mail: null, kind: '', f: null });
    }
  };
})();
