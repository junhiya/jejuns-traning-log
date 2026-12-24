/*
 * 실제 연결: 화면(app.js)이 부르는 창구
 *
 * 화면이 부탁한 일을 구글 시트 프로그램에 보내고 답을 받아 옵니다.
 * 번호와 비밀번호, 볼 수 있는 글은 모두 그쪽(gate.gs)에서 정합니다. 여기에는 비밀이 없습니다.
 *   1. 시트 프로그램에 말 걸기   2. 화면이 부르는 창구(SURYEON)   3. 비상용 구글폼
 */
const SURYEON = (() => {
  'use strict';
  const { html } = APP;
  const API = 'https://script.google.com/macros/s/AKfycbyLYlN3hMdVAXQgoo21NxZk-V8LHGLk5Z-UqyU6hu0IBkrCyL8t4lfP2mlrp0Awre8/exec';
  const form = id => `https://docs.google.com/forms/d/e/${id}/viewform`;

  /* ───────── 1. 시트 프로그램에 말 걸기 ───────── */
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function send(req) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
    try {
      const r = await fetch(API, { method: 'POST', body: JSON.stringify(req), credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
      const a = await r.json(); // 구글이 답 대신 안내 쪽을 보내면 여기서 멈춥니다
      if (!a || a.why === 'error' || a.error) throw new Error(a && (a.why || a.error));
      return a;
    } finally { clearTimeout(timer); }
  }
  const READS = ['hello', 'mine', 'all', 'people']; // 두 번 보내도 아무 일이 없는 것
  async function ask(req) {
    for (let n = 1; ; n++) {
      try {
        const a = await send(req);
        if (a.why !== 'busy' || n > 2) return a; // 붐벼서 아무 일도 안 한 것이므로 잠깐 뒤 다시 보냅니다
      } catch (e) { if (n > 1 || !READS.includes(req.do)) throw e; }
      await wait(1200 * n);
    }
  }

  /* 첫 화면이 뜨면 시트 프로그램을 미리 깨워 둡니다. 이름과 비밀번호를 적는 동안 준비가 끝나 로그인이 빨라집니다 */
  let woke = 0;
  function wake() {
    if (Date.now() - woke < 5 * 60000) return;
    woke = Date.now(); send({ do: 'warm' }).catch(() => {}); // 못 깨워도 로그인할 때 읽으므로 알리지 않습니다
  }
  wake();
  addEventListener('hashchange', () => { if (/^#?(home)?$/.test(location.hash)) wake(); });

  /* 옛 제출현황 화면이 브라우저에 남겨 둔 사본을 지웁니다. 병원 공용 컴퓨터에도 남아 있을 수 있습니다 */
  try { localStorage.removeItem('status_cache'); } catch (e) { /* 저장을 막아 둔 브라우저에는 남은 것도 없습니다 */ }

  /* ───────── 3. 비상용 구글폼 ───────── */
  const FORMS = [
    ['r', '전공의', [['1FAIpQLSfA02x2y-I3mtoWBGbxanM1r5rcTJXr2SXM3yPLL3KD7pEjpg', '수련 로그북 입력', '수술·시술 기록과 주간보고']]],
    ['t', '지도전문의', [['1FAIpQLSctycOUjmokDceZ-wQUy29RiXTUXlt012bt9FAp9A2BkMqMaA', '수술·시술 피드백 입력', '전공의가 쓴 글에 대한 피드백'],
      ['1FAIpQLScAgW0JL7JGWAdWe8yLEpL8kmvvbTQjBIjZuNIB2MIRSLxKaw', '면담·지도기록 입력', '개별면담, 회진지도 등'],
      ['1FAIpQLSfZwWqIwxlQkfAMwGOu6H1poh7XM3rh89UBh2gR7Wg1XrYHDQ', '관리 메모', '책임지도전문의가 쓰는 메모']]]
  ];
  APP.VIEWS.forms = () => html`<main class="page mine my">
    <header class="top"><a class="back" href="#home">← 로그북 입구</a><h1>구글폼으로 쓰기</h1><p>이 사이트에서 저장이 되지 않을 때만 써 주세요</p></header>
    <p class="note">구글폼으로 낸 글도 시트에 함께 쌓이고, 잠시 뒤 이 사이트에 나타납니다. 환자 이름과 등록번호는 적지 말아 주세요.</p>
    ${FORMS.map(([k, who, list]) => html`<section class="card pad20 stack" style="gap:12px"><h2>${who}</h2>${list.map(([id, t, s]) => html`<div><a class="btn wide ${k === 'r' ? 'blue' : 'teal'}" href="${form(id)}" target="_blank" rel="noopener">${t}</a><p class="edited" style="margin-top:4px;text-align:center">${s}</p></div>`)}</section>`)}
  </main>`;

  /* ───────── 2. 화면이 부르는 창구 ───────── */
  return {
    ask, sups: ['허지순', '정유남', '임종국', '주진덕', '김준회', '기타'], chief: '김준회',
    formsNote: html`<a href="#forms">저장이 안 될 때 쓰는 구글폼</a>`,
    link: key => location.origin + location.pathname.replace(/index\.html$/, '') + '#k-' + key
  };
})();
APP.start();
