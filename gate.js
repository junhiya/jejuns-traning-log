/*
 * 문지기 규칙
 *
 * 시험용 사이트와 실제 구글 시트 프로그램(Apps Script)이 똑같이 쓰는 파일입니다.
 * 하는 일: 번호와 비밀번호 확인, 누가 어떤 글을 볼 수 있는지 정하기, 저장, 고치기, 빼기, 처음 글 남기기.
 * 시트를 직접 읽거나 쓰지 않습니다. 읽어 온 표(db)를 받아서 답(res)과 저장할 줄(ops)을 돌려줍니다.
 *
 *   Gate.handle(요청, 표, 환경) -> { res, ops: [{ t: 표 이름, id, row }] }
 *   Gate.note(요청, 표, 환경)   -> 노트북에서 취합할 때 쓰는 일. 시트 프로그램이 노트북의 열쇠말을 확인한 뒤에만 부릅니다
 */
var Gate = (function () {
  'use strict';

  /* ── 문항: 지금 구글폼과 같습니다. 화면도 이 목록을 보고 그립니다 ── */
  var ITEMS = ['환자 상태 파악', '수술 전 계획', '수술 사전 숙지', '해부학적 구조 파악', '술기 수행', '의사소통·팀워크', '환자 안전 관리'];
  var LEVELS = ['잘함', '보통', '보완 필요'];
  var PARTS = ['뇌혈관', '뇌종양', '척추', '소아', '외상', '기타'];
  var EPA = ['L1 관찰', 'L2 보조', 'L3 감독 하 집도', 'L4 최소 감독', 'L5 독립 집도'];
  // 시트에는 구글폼이 적던 긴 문장 그대로 남깁니다.
  var EPA_LONG = [
    'Level 1 (관찰): 수술 과정을 관찰하고 해부학적 구조를 이해',
    'Level 2 (보조): 수술 보조자로서 적극적으로 참여',
    'Level 3 (감독 하 집도): 지도전문의의 직접 감독 하에 주요 술기를 시행',
    'Level 4 (최소 감독): 지도전문의가 수술장에 있으나 최소한의 개입으로 시행',
    'Level 5 (독립 집도): 독립적으로 수술을 수행'
  ];
  function opForm(date, title) {
    return [
      { k: 'date', t: date, y: 'date', must: true },
      { k: 'title', t: title, y: 'line', must: true, h: '대략 적으셔도 됩니다.' },
      { k: 'part', t: '분과', y: 'pick', o: PARTS },
      { k: 'sup', t: '지도전문의', y: 'sup', must: true },
      { k: 'epa', t: '참여수준(EPA)', y: 'epa', must: true },
      { k: 'self', t: '자기평가', y: 'grid', h: '스스로 돌아보며 하나씩 골라 주세요.' },
      { k: 'reflect', t: '자기성찰', y: 'text', h: '잘한 점, 아쉬운 점, 다음에 시도할 것을 적습니다.' }
    ];
  }
  var FORMS = {
    '수술': opForm('수술일자', '수술명'),
    '시술': opForm('시행일자', '시술명'),
    '주간보고': [
      { k: 'date', t: '보고주간', y: 'week', must: true },
      { k: 'cases', t: '대표 케이스', y: 'text', must: true, h: '이번 주 기억에 남는 케이스와 내가 한 일을 적습니다.' },
      { k: 'learned', t: '배운 점', y: 'text', must: true, h: '새로 배운 것, 깨달은 것을 적습니다.' },
      { k: 'hard', t: '어려웠던 점', y: 'text' },
      { k: 'study', t: '더 공부할 것', y: 'line' },
      { k: 'reflect', t: '자기성찰', y: 'text' },
      { k: 'ask', t: '애로사항·건의', y: 'text' }
    ],
    '피드백': [
      { k: 'pid', t: '전공의', y: 'person', must: true },
      { k: 'date', t: '수술(시술) 일자', y: 'date', must: true },
      { k: 'title', t: '수술(시술)명', y: 'line', must: true, h: '대략 적으셔도 됩니다.' },
      { k: 'sup', t: '지도전문의', y: 'sup', must: true },
      { k: 'grid', t: '항목별 피드백', y: 'grid' },
      { k: 'text', t: '하고 싶은 말', y: 'text' }
    ],
    '면담': [
      { k: 'pid', t: '전공의', y: 'person', must: true },
      { k: 'sup', t: '면담한 지도전문의', y: 'sup', must: true },
      { k: 'date', t: '면담·지도 일자', y: 'date', must: true },
      { k: 'period', t: '지도 기간', y: 'line', must: true, h: '예: 2026-12 후반, 12월 3~4주' },
      { k: 'content', t: '지도내용', y: 'text', must: true },
      { k: 'goal', t: '향후목표', y: 'text' },
      { k: 'qin', t: '전공의 질문·요청사항 및 피드백 (수련과정 내)', y: 'text', h: '임상, 술기, 교육 등' },
      { k: 'qout', t: '전공의 질문·요청사항 및 피드백 (수련과정 외)', y: 'text', h: '진로, 근무, 생활, 의국 적응 등' },
      { k: 'happy', t: '수련만족도 및 건의사항', y: 'text' },
      { k: 'etc', t: '기타', y: 'text' }
    ]
  };
  var OP = { '수술': 1, '시술': 1 };

  /* ── 자잘한 도구 ── */
  function str(v) { return String(v == null ? '' : v).normalize('NFC').replace(/\r\n?/g, '\n').trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function day(ms) { // 한국 날짜
    var d = new Date(ms + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function realDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  function monday(s) { // 그 날짜가 든 주의 월요일
    var d = new Date(s + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return d.toISOString().slice(0, 10);
  }
  function eul(word) { // 을/를
    var w = word.replace(/\([^)]*\)/g, '').trim();
    var c = w.charCodeAt(w.length - 1) - 0xAC00;
    return word + (c >= 0 && c < 11172 && c % 28 === 0 ? '를' : '을');
  }
  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function merge(a, b) { return Object.assign({}, a, b); }

  /* 환자 등록번호, 전화번호처럼 긴 숫자를 찾습니다. 20261224 같은 날짜는 넘어갑니다. */
  function longNumber(text) {
    var hits = String(text || '').match(/\d{3,}(?:-\d{3,})+|\d{7,}/g) || [];
    for (var i = 0; i < hits.length; i++) {
      var n = hits[i].replace(/-/g, '');
      if (n.length < 7) continue;
      if (/^20\d{6}$/.test(hits[i]) && realDay(hits[i].replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'))) continue;
      return hits[i];
    }
    return '';
  }

  /* SHA-256: 번호와 비밀번호를 그대로 적어 두지 않고, 열쇠표에 도장을 찍는 데 씁니다. */
  function bytesOf(s) { // UTF-8
    var out = [];
    for (var ch of String(s)) {
      var c = ch.codePointAt(0);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63);
      else if (c < 0x10000) out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
      else out.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    return out;
  }
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function shaBytes(b) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = b.length, m = b.concat([0x80]);
    while (m.length % 64 !== 56) m.push(0);
    var bits = len * 8;
    for (var s = 7; s >= 0; s--) m.push(Math.floor(bits / Math.pow(256, s)) & 255);
    function rot(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var o = 0; o < m.length; o += 64) {
      var w = [], i;
      for (i = 0; i < 16; i++) w[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var a0 = w[i - 15], a1 = w[i - 2];
        w[i] = (w[i - 16] + (rot(a0, 7) ^ rot(a0, 18) ^ (a0 >>> 3)) + w[i - 7] + (rot(a1, 17) ^ rot(a1, 19) ^ (a1 >>> 10))) | 0;
      }
      var v = h.slice();
      for (i = 0; i < 64; i++) {
        var t1 = (v[7] + (rot(v[4], 6) ^ rot(v[4], 11) ^ rot(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i]) | 0;
        var t2 = ((rot(v[0], 2) ^ rot(v[0], 13) ^ rot(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
        v = [(t1 + t2) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + v[i]) | 0;
    }
    var out = [];
    h.forEach(function (x) { out.push(x >>> 24 & 255, x >>> 16 & 255, x >>> 8 & 255, x & 255); });
    return out;
  }
  function hex(b) { return b.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function sha(s) { return hex(shaBytes(bytesOf(s))); }
  function hmac(key, msg) {
    var k = bytesOf(key);
    if (k.length > 64) k = shaBytes(k);
    while (k.length < 64) k.push(0);
    var inner = shaBytes(k.map(function (x) { return x ^ 0x36; }).concat(bytesOf(msg)));
    return hex(shaBytes(k.map(function (x) { return x ^ 0x5c; }).concat(inner)));
  }

  /* ── 피드백과 글 짝짓기: 지금 제출현황이 쓰는 방법과 같습니다 ──
   * 이미 짝이 정해진 것은 그대로 두고, 나머지는 같은 날짜, 같은 지도전문의, 비슷한 수술명끼리 맞춥니다.
   * 후보가 여럿이라 헷갈리면 맞추지 않고 그대로 둡니다. */
  function norm(s) { return str(s).toLowerCase().replace(/[^a-z0-9가-힣]+/g, ' ').trim(); }
  var PLAIN = ['removal', 'embolization', 'insertion', 'surgery', '수술', '시술'];
  function words(s) {
    return s.split(' ').filter(function (x, i, all) {
      return x.length > 1 && !/^\d+$/.test(x) && all.indexOf(x) === i && PLAIN.indexOf(x) < 0;
    });
  }
  function alike(p, f) {
    if (p.date !== f.date) return -1;
    if (p.sup && f.sup && p.sup !== f.sup) return -1;
    var a = norm(p.title), b = norm(f.title);
    if (!a || !b) return -1;
    if (a === b) return 1000;
    if ((/\bweb\b/.test(a) && /\bcoil\b/.test(b)) || (/\bcoil\b/.test(a) && /\bweb\b/.test(b))) return -1;
    var x = words(a), y = words(b);
    var same = x.filter(function (w) { return y.indexOf(w) >= 0; }).length;
    if (!same) return -1;
    return same / Math.max(x.length, y.length) + same / (x.length + y.length - same);
  }
  function pairs(posts, fbs) { // -> { 피드백 id: 글 id }
    var out = {}, busy = {};
    fbs.forEach(function (f) {
      if (f.post && f.post !== '-') { out[f.id] = f.post; busy[f.post] = 1; }
    });
    var P = posts.filter(function (p) { return OP[p.kind] && !p.outAt && !busy[p.id]; });
    var F = fbs.filter(function (f) { return !f.post && !f.outAt; });
    function round(exact) {
      var moved = false;
      P.forEach(function (p) {
        if (busy[p.id]) return;
        var c = F.filter(function (f) { return !out[f.id]; })
          .map(function (f) { return { f: f, s: alike(p, f) }; })
          .filter(function (x) { return exact ? x.s === 1000 : x.s >= 0; })
          .sort(function (a, b) { return b.s - a.s; });
        if (!c.length || (c[1] && c[1].s === c[0].s)) return;
        var rival = P.some(function (q) { return q !== p && !busy[q.id] && alike(q, c[0].f) >= c[0].s; });
        if (rival) return;
        out[c[0].f.id] = p.id; busy[p.id] = 1; moved = true;
      });
      return moved;
    }
    while (round(true)) { /* 똑같은 이름끼리 먼저 */ }
    while (round(false)) { /* 그다음 비슷한 이름 */ }
    return out;
  }

  /* ── 적은 내용 살피기 ── */
  function clean(kind, src) { // 정해 둔 칸만 남기고, 빈칸을 다듬습니다
    var out = {};
    FORMS[kind].forEach(function (f) {
      var v = src[f.k];
      if (f.y === 'grid') {
        out[f.k] = ITEMS.map(function (_, i) { var x = v && v[i]; return LEVELS.indexOf(x) >= 0 ? x : ''; });
      } else if (f.y === 'epa') {
        out[f.k] = +v >= 1 && +v <= 5 ? Math.floor(+v) : 0;
      } else if (f.y === 'line') {
        out[f.k] = str(v).replace(/\s*\n\s*/g, ' ');
      } else {
        out[f.k] = str(v);
      }
      if (f.y === 'week' && realDay(out[f.k])) out[f.k] = monday(out[f.k]);
    });
    return out;
  }
  function check(kind, v, today, sups) { // -> [{ k: 칸, m: 알릴 말 }]
    var errs = [];
    FORMS[kind].forEach(function (f) {
      var x = v[f.k], pick = { date: 1, week: 1, sup: 1, epa: 1, pick: 1, person: 1 }[f.y];
      if (f.y === 'grid') return;
      if (!x) {
        if (f.must) errs.push({ k: f.k, m: eul(f.t) + (pick ? ' 골라 주세요.' : ' 적어 주세요.') });
        return;
      }
      if (f.y === 'date' || f.y === 'week') {
        if (!realDay(x)) errs.push({ k: f.k, m: '날짜를 다시 골라 주세요.' });
        else if (x > today) errs.push({ k: f.k, m: '아직 오지 않은 날짜입니다.' });
        else if (x < '2020-01-01') errs.push({ k: f.k, m: '너무 오래된 날짜입니다.' });
      }
      if (f.y === 'pick' && f.o.indexOf(x) < 0) errs.push({ k: f.k, m: eul(f.t) + ' 다시 골라 주세요.' });
      if (f.y === 'sup' && sups && sups.indexOf(x) < 0) errs.push({ k: f.k, m: eul(f.t) + ' 다시 골라 주세요.' });
      if (f.y === 'line' && x.length > 200) errs.push({ k: f.k, m: '200자까지만 적을 수 있습니다.' });
      if (f.y === 'text' && x.length > 5000) errs.push({ k: f.k, m: '5,000자까지만 적을 수 있습니다.' });
    });
    if (kind === '피드백' && !v.text && !v.grid.some(Boolean)) errs.push({ k: 'text', m: '항목을 하나라도 고르거나 한 줄이라도 적어 주세요.' });
    return errs;
  }
  function findLong(kind, v) {
    for (var i = 0; i < FORMS[kind].length; i++) {
      var f = FORMS[kind][i];
      if (f.y !== 'line' && f.y !== 'text') continue;
      var n = longNumber(v[f.k]);
      if (n) return { k: f.k, t: f.t, n: n };
    }
    return null;
  }

  /* ── 요청 처리 ── */
  var TRIES = 5, REST = 30 * 60000, PW_TRIES = 10, PW_REST = 10 * 60000;
  var LASTS = 12 * 3600000, NAME_TRIES = 20; // 한 번 로그인하면 길어도 12시간
  /* 명단: 사람마다 있는 기간(from~to, to가 비면 계속)을 적습니다. 나갔다 다시 온 사람은 앞 기간이 spans에 남습니다 */
  function spansOf(p) { return (p.spans || []).concat(p.from ? [{ from: p.from, to: p.to || '' }] : []); }
  function inMonth(p, m) { return !(p.goneAt && m >= day(p.goneAt).slice(0, 7)) && spansOf(p).some(function (s) { return s.from <= m && (!s.to || s.to >= m); }); }
  /* 순환근무가 끝나 명단에서 빠져도, 남은 글을 낼 수 있게 다음 달 7일까지는 들어올 수 있습니다 */
  var GRACE = 7;
  function canEnter(p, today) {
    var m = today.slice(0, 7);
    return inMonth(p, m) || (+today.slice(8) <= GRACE && inMonth(p, before(m)));
  }
  function before(m) { var y = +m.slice(0, 4), n = +m.slice(5) - 1; if (!n) { n = 12; y--; } return y + '-' + (n < 10 ? '0' : '') + n; }
  function easy(pin) { return /^(\d)\1{3}$/.test(pin) || pin === '1234' || pin === '4321'; } // 남이 쉽게 맞힐 번호

  function run(req, db, env, trusted) {
    var now = env.now(), today = day(now), month = today.slice(0, 7), ops = [];
    var set = db.settings[0];
    req = req || {};

    function put(t, row) { // 저장할 줄을 적어 두고, 뒤이어 읽을 때도 새 내용이 보이게 합니다
      ops.push({ t: t, id: row.id, row: row });
      var list = db[t].filter(function (r) { return r.id !== row.id; });
      list.push(row);
      var next = Object.create(db); // 받은 표는 그대로 두고, 아직 안 읽은 표를 여기서 읽지도 않습니다
      Object.defineProperty(next, t, { value: list });
      db = next;
      return row;
    }
    function no(why, more) { return merge({ ok: false, why: why }, more); }
    function yes(more) { return merge({ ok: true }, more); }

    /* 열쇠표: 번호나 비밀번호가 맞을 때 주고, 그 뒤로는 이것만 확인합니다 */
    function ticket(role, who, ver) {
      var s = [role, encodeURIComponent(who), ver, now + LASTS].join('~');
      return s + '~' + hmac(set.secret, s);
    }
    function whoIs(token) {
      var p = String(token || '').split('~');
      if (p.length !== 5) return null;
      var s = p.slice(0, 4).join('~');
      if (hmac(set.secret, s) !== p[4] || +p[3] < now) return null;
      var who = decodeURIComponent(p[1]);
      if (p[0] === 'A') return p[2] === String(set.ver) ? { role: 'A' } : null;
      if (p[0] === 'T') return p[2] === String(set.ver) ? { role: 'T', name: who } : null;
      var me = find(db.people, who);
      return me && !me.goneAt && canEnter(me, today) && p[2] === String(me.ver) ? { role: 'R', me: me } : null;
    }
    function pinMark(p, pin) { return sha([set.secret, p.id, pin].join('~')); }
    function byKey(key) {
      key = str(key);
      if (key.length < 10) return null;
      for (var i = 0; i < db.people.length; i++) if (db.people[i].key === key && !db.people[i].goneAt) return db.people[i];
      return null;
    }

    /* 처음 낸 글: 고친 내역에서 칸마다 맨 처음 값을 찾습니다 */
    function firsts(t, id) {
      var h = db.edits.filter(function (e) { return e.t === t && e.rid === id; })
        .sort(function (a, b) { return a.at - b.at; });
      if (!h.length) return null;
      var first = {};
      h.forEach(function (e) { if (!(e.k in first)) first[e.k] = e.was; });
      return { was: first, at: h[h.length - 1].at, by: h[h.length - 1].by };
    }
    function change(t, old, next, by) { // 바뀐 칸마다 고치기 전 내용을 남기고 저장합니다
      var n = 0;
      Object.keys(next).forEach(function (k) {
        if (JSON.stringify(old[k] == null ? '' : old[k]) === JSON.stringify(next[k] == null ? '' : next[k])) return;
        put('edits', { id: 'e' + env.rand(12), t: t, rid: old.id, at: now, by: by, k: k, was: old[k] == null ? '' : old[k], now: next[k] });
        n++;
      });
      return n ? put(t, merge(old, next)) : old;
    }

    /* 저절로 맞춰진 짝을 적어 둡니다. 글이나 피드백을 고쳐도, 다른 피드백이 더 붙어도 짝이 떨어지지 않습니다 */
    function settle(pid) {
      function its(r) { return (r.pid || '') === (pid || ''); }
      var link = pairs(db.posts.filter(its), db.feedback.filter(its));
      db.feedback.filter(its).forEach(function (f) { if (!f.post && link[f.id]) put('feedback', merge(f, { post: link[f.id] })); });
    }

    /* 보여 줄 모양 */
    function bare(kind, r) {
      var o = { id: r.id, kind: r.kind };
      FORMS[kind].forEach(function (f) { if (f.k !== 'pid') o[f.k] = r[f.k]; });
      return o;
    }
    function fbView(f) { return { id: f.id, sup: f.sup, at: f.at, grid: f.grid, text: f.text }; }
    function mine(me) {
      var posts = db.posts.filter(function (p) { return p.pid === me.id && !p.outAt; });
      var fbs = db.feedback.filter(function (f) { return f.pid === me.id && !f.outAt; });
      var link = pairs(posts, fbs);
      fbs = fbs.filter(function (f) { return f.show; });
      return {
        reports: db.reports.filter(function (r) { return r.pid === me.id; }).map(function (r) { return { id: r.id, month: r.month, at: r.at, sum: r.sum }; }), // 면담 가이드는 보내지 않습니다
        me: { name: me.name, year: me.year }, sups: set.sups, today: today,
        posts: posts.map(function (p) {
          var ed = firsts('posts', p.id);
          return merge(bare(p.kind, p), {
            at: p.at, seen: p.seenAt ? { at: p.seenAt, by: p.seenBy } : null,
            edited: ed ? { at: ed.at, by: ed.by === me.name ? '' : ed.by, was: ed.was } : null,
            fbs: fbs.filter(function (f) { return link[f.id] === p.id; }).map(fbView)
          });
        }),
        // 교수님이 먼저 적은 피드백은 있다는 것만 알리고, 내용은 자기 기록을 낸 뒤에 보여 줍니다
        waiting: fbs.filter(function (f) { return !link[f.id]; })
          .map(function (f) { return { id: f.id, date: f.date, title: f.title, sup: f.sup }; })
      };
    }
    function setOf(pid) { // 한 사람의 모든 글 (교수용)
      var posts = db.posts.filter(function (p) { return (p.pid || '') === pid; });
      var fbs = db.feedback.filter(function (f) { return (f.pid || '') === pid; });
      var link = pairs(posts, fbs);
      function extra(t, r) {
        var ed = firsts(t, r.id);
        return { pid: r.pid || '', name: r.name, year: r.year, at: r.at, src: r.src || 'site',
          out: r.outAt ? { at: r.outAt, by: r.outBy } : null, edited: ed ? { at: ed.at, by: ed.by, was: ed.was } : null };
      }
      return {
        pid: pid,
        posts: posts.map(function (p) {
          return merge(bare(p.kind, p), merge(extra('posts', p), { seen: p.seenAt ? { at: p.seenAt, by: p.seenBy } : null }));
        }),
        fbs: fbs.map(function (f) { return merge(bare('피드백', f), merge(extra('feedback', f), { post: link[f.id] || '', show: !!f.show })); }),
        talks: db.talks.filter(function (t) { return (t.pid || '') === pid; })
          .map(function (t) { return merge(bare('면담', t), extra('talks', t)); })
      };
    }
    function person(p) { return { id: p.id, name: p.name, year: p.year, from: p.from, to: p.to, spans: p.spans || [], goneAt: p.goneAt || 0 }; }
    // 명단에서 지운 사람(goneAt): 명단에는 없고 들어오지도 못합니다. 쓴 글이 있으면 지도전문의 화면에는 그 글과 이름이 남습니다
    function active(id) { var p = find(db.people, id); return p && !p.goneAt ? p : null; }
    function used(p) { return ['posts', 'feedback', 'talks', 'reports'].some(function (t) { return db[t].some(function (r) { return r.pid === p.id; }); }); }
    function whoAll() { return db.people.filter(function (p) { return !p.goneAt || used(p); }).map(person); }
    function roster() {
      return db.people.filter(function (p) { return !p.goneAt; }).map(function (p) {
        return merge(person(p), { mail: p.mail, key: p.key, pin: !!p.pin, locked: p.lock > now || p.nameLock > now || (p.nameMiss || 0) >= NAME_TRIES });
      });
    }

    /* 아무나 부를 수 있는 일 */
    var open = {
      // 내 링크를 눌렀을 때: 이름만 알려 주고 번호를 묻습니다
      hello: function () {
        var p = byKey(req.key);
        if (p && !canEnter(p, today)) return no('out', { name: p.name });
        return p ? yes({ name: p.name, first: !p.pin, until: p.lock > now ? p.lock : 0 }) : no('link');
      },
      // 링크 없이 이름과 번호로 열기. 이름은 남도 알기 때문에, 링크로 여는 것과 틀린 횟수를 따로 셉니다
      name: function () {
        var name = str(req.name).replace(/\s/g, '').replace(/선생님?$/, ''), pin = String(req.pin || '');
        var p = db.people.filter(function (x) { return x.name === name && x.pin && !x.goneAt; })[0];
        if (!p || !/^\d{4}$/.test(pin)) return no('name');
        if ((p.nameMiss || 0) >= NAME_TRIES) return no('link'); // 많이 틀리면 내 링크로 한 번 열어야 풀립니다
        if (p.nameLock > now) return no('locked', { until: p.nameLock });
        if (pinMark(p, pin) !== p.pin) {
          var miss = (p.nameMiss || 0) + 1, until = miss % TRIES ? 0 : now + REST;
          put('people', merge(p, { nameMiss: miss, nameLock: until }));
          return miss >= NAME_TRIES ? no('link') : until ? no('locked', { until: until }) : no('name');
        }
        if (p.nameMiss) put('people', merge(p, { nameMiss: 0, nameLock: 0 }));
        if (!canEnter(p, today)) return no('out');
        return yes({ token: ticket('R', p.id, p.ver), name: p.name, data: mine(find(db.people, p.id)) });
      },
      pin: function () {
        var p = byKey(req.key), pin = String(req.pin || '');
        if (!p) return no('link');
        if (!canEnter(p, today)) return no('out', { name: p.name });
        if (p.lock > now) return no('locked', { until: p.lock });
        if (!/^\d{4}$/.test(pin)) return no('pin', { left: TRIES - (p.miss || 0) });
        if (!p.pin) { // 처음 넣은 숫자가 내 번호가 됩니다
          if (easy(pin)) return no('easy');
          put('people', merge(p, { pin: pinMark(p, pin), miss: 0, lock: 0 }));
        } else if (pinMark(p, pin) !== p.pin) {
          var miss = (p.miss || 0) + 1, stop = miss >= TRIES;
          put('people', merge(p, { miss: stop ? 0 : miss, lock: stop ? now + REST : 0 }));
          return stop ? no('locked', { until: now + REST }) : no('pin', { left: TRIES - miss });
        } else if (p.miss || p.nameMiss) {
          put('people', merge(p, { miss: 0, lock: 0, nameMiss: 0, nameLock: 0 }));
        }
        return yes({ token: ticket('R', p.id, p.ver), name: p.name, data: mine(find(db.people, p.id)) });
      },
      pw: function () {
        if (set.lock > now) return no('locked', { until: set.lock });
        if (sha([set.secret, str(req.pw)].join('~')) !== set.pw) {
          var miss = (set.miss || 0) + 1, stop = miss >= PW_TRIES;
          put('settings', merge(set, { miss: stop ? 0 : miss, lock: stop ? now + PW_REST : 0 }));
          return stop ? no('locked', { until: now + PW_REST }) : no('pw');
        }
        if (set.sups.indexOf(req.who) < 0) return no('who');
        if (set.miss) put('settings', merge(set, { miss: 0, lock: 0 }));
        return merge(fac.all(req.who), { token: ticket('T', req.who, set.ver) }); // 글까지 한 번에 보내 기다리는 시간을 줄입니다
      }
    };

    /* 전공의: 모두 자기 글에만 됩니다 */
    var res = {
      mine: function (me) { return yes({ data: mine(me) }); },
      save: function (me) {
        var src = req.post || {}, kind = src.kind;
        if (!FORMS[kind] || kind === '피드백' || kind === '면담') return no('check', { errs: [] });
        var v = clean(kind, src), id = str(src.id);
        var old = id && find(db.posts, id);
        if (old && (old.pid !== me.id || old.outAt)) return no('gone');
        if (old && (kind === '주간보고') !== (old.kind === '주간보고')) return no('gone');
        var errs = check(kind, v, today, set.sups);
        if (errs.length) return no('check', { errs: errs });
        var long = !req.okLong && findLong(kind, v);
        if (long) return no('long', long);
        var twin = !req.okTwin && db.posts.filter(function (p) {
          return p.pid === me.id && p.id !== id && !p.outAt && p.date === v.date &&
            (kind === '주간보고' ? p.kind === kind : OP[p.kind] && norm(p.title) === norm(v.title));
        })[0];
        if (twin && !old) return no('twin', { id: twin.id });
        settle(me.id);
        if (old) {
          change('posts', old, merge(v, { kind: kind }), me.name);
        } else {
          if (!/^p[A-Za-z0-9]{8,}$/.test(id)) id = 'p' + env.rand(12);
          put('posts', merge(v, { id: id, pid: me.id, name: me.name, year: me.year, kind: kind, at: now, src: 'site' }));
          var fb = req.fid && find(db.feedback, req.fid);
          if (fb && fb.pid === me.id && !fb.post && !fb.outAt && OP[kind]) put('feedback', merge(fb, { post: id }));
        }
        return yes({ id: id, data: mine(me) });
      },
      drop: function (me) { // 잘못 낸 글 빼기. 시트에서 지우지는 않습니다
        var p = find(db.posts, req.id);
        if (!p || p.pid !== me.id) return no('gone');
        if (req.back) { if (p.outAt && p.outBy === me.name) put('posts', merge(p, { outAt: 0, outBy: '' })); }
        else if (!p.outAt) put('posts', merge(p, { outAt: now, outBy: me.name }));
        return yes({ data: mine(me) });
      }
    };

    /* 지도전문의 */
    function after(pids) { return yes({ sets: pids.filter(function (x, i) { return pids.indexOf(x) === i; }).map(setOf) }); }
    function filled(kind, src, extra) { // 교수용 폼 셋이 함께 쓰는 확인
      var v = clean(kind, src), p = find(db.people, v.pid);
      if (v.pid && !p) v.pid = '';
      var errs = check(kind, v, today, set.sups);
      if (errs.length) return { bad: no('check', { errs: errs }) };
      var long = !req.okLong && findLong(kind, v);
      if (long) return { bad: no('long', long) };
      return { v: merge(v, merge({ name: p.name, year: p.year }, extra)) };
    }
    function store(t, kind, src, by, extra) { // 새로 쓰거나 고치기
      var old = src.id && find(db[t], str(src.id));
      if (src.id && !old && !/^[ft][A-Za-z0-9]{8,}$/.test(src.id)) return no('gone');
      var f = filled(kind, src, extra);
      if (f.bad) return f.bad;
      if (t === 'feedback') { settle(old ? old.pid : f.v.pid); old = old && find(db[t], old.id); }
      if (old) {
        change(t, old, f.v, by);
        return after([old.pid || '', f.v.pid]);
      }
      var id = src.id || (t === 'feedback' ? 'f' : 't') + env.rand(12);
      put(t, merge(merge({ id: id, at: now, src: 'site' }, t === 'feedback' ? { show: true, post: '' } : {}), f.v));
      return merge(after([f.v.pid]), { id: id });
    }
    var fac = {
      all: function (who) {
        var pids = db.people.map(function (p) { return p.id; }).concat(['']);
        return yes({ who: who, sups: set.sups, today: today, people: whoAll(), sets: pids.map(setOf),
          reports: db.reports.map(function (r) { return { id: r.id, pid: r.pid, month: r.month, at: r.at, sum: r.sum, guide: r.guide }; }) });
      },
      fb: function (who) {
        var src = req.fb || {}, post = src.post && find(db.posts, src.post);
        if (src.post && (!post || !OP[post.kind] || post.outAt)) return no('gone');
        // 글 아래에 쓸 때는 이름, 날짜, 수술명을 글에서 그대로 가져옵니다
        if (post) src = merge(src, { pid: post.pid, date: post.date, title: post.title });
        var r = store('feedback', '피드백', src, who, post ? { post: post.id } : {});
        if (r.ok && post && !post.seenAt) {
          put('posts', merge(post, { seenAt: now, seenBy: who }));
          return merge(after([post.pid]), { id: r.id });
        }
        return r;
      },
      talk: function (who) { return store('talks', '면담', req.talk || {}, who, {}); },
      edit: function (who) { // 전공의 글 고치기
        var src = req.post || {}, old = find(db.posts, src.id), kind = src.kind;
        if (!old || (old.kind === '주간보고') !== (kind === '주간보고') || !FORMS[kind] || kind === '피드백' || kind === '면담') return no('gone');
        var v = clean(kind, src), p = find(db.people, str(src.pid)) || null;
        var errs = check(kind, v, today, set.sups);
        if (errs.length) return no('check', { errs: errs });
        var long = !req.okLong && findLong(kind, v);
        if (long) return no('long', long);
        settle(old.pid);
        change('posts', old, merge(v, merge({ kind: kind }, p ? { pid: p.id, name: p.name } : {})), who);
        if (p && p.id !== old.pid) { // 이름을 바로잡으면 붙어 있던 피드백도 함께 옮깁니다
          db.feedback.forEach(function (f) { if (f.post === old.id) put('feedback', merge(f, { pid: p.id, name: p.name })); });
        }
        return after([old.pid || '', p ? p.id : old.pid || '']);
      },
      seen: function (who) {
        var p = find(db.posts, req.id);
        if (!p) return no('gone');
        put('posts', merge(p, req.on ? { seenAt: now, seenBy: who } : { seenAt: 0, seenBy: '' }));
        return after([p.pid || '']);
      },
      out: function (who) {
        var t = { posts: 1, feedback: 1, talks: 1 }[req.t] ? req.t : '', r = t && find(db[t], req.id);
        if (!r) return no('gone');
        put(t, merge(r, req.on ? { outAt: now, outBy: who } : { outAt: 0, outBy: '' }));
        return after([r.pid || '']);
      },
      pair: function () { // 먼저 쓴 피드백을 전공의 글에 붙이거나 떼기
        var f = find(db.feedback, req.id), p = req.post ? find(db.posts, req.post) : null;
        if (!f || (req.post && (!p || p.pid !== f.pid || !OP[p.kind]))) return no('gone');
        settle(f.pid);
        put('feedback', merge(f, { post: p ? p.id : '-' }));
        return after([f.pid || '']);
      },
      show: function () { // 전공의에게 보이기, 숨기기
        var f = find(db.feedback, req.id);
        if (!f) return no('gone');
        put('feedback', merge(f, { show: !!req.on }));
        return after([f.pid || '']);
      }
    };

    /* 관리자: 명단. 교수용 화면 안에서 관리자 비밀번호를 한 번 더 넣어야 합니다 */
    fac.admin = function () {
      if (set.admLock > now) return no('locked', { until: set.admLock });
      if (sha([set.secret, 'admin', str(req.pw)].join('~')) !== set.adm) {
        var miss = (set.admMiss || 0) + 1, stop = miss >= PW_TRIES;
        put('settings', merge(set, { admMiss: stop ? 0 : miss, admLock: stop ? now + PW_REST : 0 }));
        return stop ? no('locked', { until: now + PW_REST }) : no('pw');
      }
      if (set.admMiss) put('settings', merge(set, { admMiss: 0, admLock: 0 }));
      return yes({ adm: ticket('A', 'admin', set.ver), people: roster() });
    };
    var adm = {
      people: function () { return yes({ people: roster() }); },
      month: function () { // 그 달 명단에 넣기, 그 달부터 빼기. 쓴 글은 건드리지 않습니다
        var p = active(req.id), m = str(req.m), to = str(req.to);
        if (!p || !/^\d{4}-\d{2}$/.test(m) || m < month || (to && to < m)) return no('gone');
        var all = spansOf(p), last;
        if (req.on) {
          if (!inMonth(p, m)) {
            last = all.filter(function (s) { return s.to === before(m); })[0];
            all = all.filter(function (s) { return s !== last; }).concat([{ from: last ? last.from : m, to: to }]);
          }
        } else {
          all = all.filter(function (s) { return s.from < m; })
            .map(function (s) { return !s.to || s.to >= m ? { from: s.from, to: before(m) } : s; });
        }
        last = all.pop() || { from: '', to: '' };
        put('people', merge(p, { from: last.from, to: last.to, spans: all }));
        return yes({ people: roster(), who: whoAll() });
      },
      person: function () { // 전공의 넣기, 고치기
        var s = req.p || {}, old = s.id && active(s.id), errs = [];
        var v = { name: str(s.name).replace(/\s+/g, ' '), year: str(s.year), mail: str(s.mail), from: str(s.from), to: str(s.to) };
        if (s.id && !old) return no('gone');
        if (!v.name) errs.push({ k: 'name', m: '이름을 적어 주세요.' });
        if (['1', '2', '3', '4'].indexOf(v.year) < 0) errs.push({ k: 'year', m: '년차를 골라 주세요.' });
        if (v.mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.mail)) errs.push({ k: 'mail', m: '메일 주소를 다시 적어 주세요.' });
        if (!(old && !old.from && !v.from && !v.to) && !/^\d{4}-\d{2}$/.test(v.from)) errs.push({ k: 'from', m: '시작한 달을 골라 주세요.' });
        if (v.to && (!/^\d{4}-\d{2}$/.test(v.to) || v.to < v.from)) errs.push({ k: 'to', m: '끝나는 달을 다시 골라 주세요.' });
        if (db.people.some(function (p) { return p.name === v.name && p !== old && !p.goneAt; })) errs.push({ k: 'name', m: '같은 이름이 이미 있습니다. 이름 뒤에 글자를 하나 붙여 주세요.' });
        if (errs.length) return no('check', { errs: errs });
        var id = old ? old.id : 'r' + env.rand(10);
        put('people', old ? merge(old, v) : merge(v, { id: id, key: env.rand(22), pin: '', miss: 0, lock: 0, ver: 1, spans: [] }));
        return yes({ id: id, people: roster(), who: whoAll() });
      },
      erase: function () { // 명단에서 아예 지우기, 되돌리기. 쓴 글은 건드리지 않습니다
        var p = find(db.people, req.id);
        if (!p || (!req.on && db.people.some(function (x) { return x !== p && x.name === p.name && !x.goneAt; }))) return no('gone');
        put('people', merge(p, { goneAt: req.on ? now : 0 }));
        return yes({ people: roster(), who: whoAll() });
      },
      renew: function () { // 번호나 링크를 새로 정하기. 전에 열어 둔 기기는 모두 잠깁니다
        var p = active(req.id);
        if (!p) return no('gone');
        put('people', merge(p, merge({ pin: '', miss: 0, lock: 0, nameMiss: 0, nameLock: 0, ver: p.ver + 1 }, req.key ? { key: env.rand(22) } : {})));
        return yes({ people: roster() });
      },
      mail: function () { // 링크를 메일로 보내기. 실제로 보내는 일은 시트 프로그램이 합니다
        var p = active(req.id);
        if (!p || !p.mail) return no('gone');
        var m = {
          to: p.mail, subject: '[수련로그] ' + p.name + ' 선생님의 링크입니다',
          body: p.name + ' 선생님, 안녕하세요.\n제주대학교 신경외과 수련 로그북에서 쓰실 링크입니다.\n\n' + set.site + '#k-' + p.key +
            '\n\n1. 링크를 누르고 앞으로 쓸 숫자 4자리를 정해 주세요. 그 숫자가 내 번호가 됩니다. 병동 컴퓨터에서는 링크 없이 내 이름과 이 번호로 엽니다.\n2. 여기서 수술·시술 기록과 주간보고를 쓰고, 교수님 피드백도 봅니다.\n\n선생님만 쓰는 링크이니 다른 사람에게 보내지 말아 주세요.'
        };
        ops.push({ t: 'mail', id: p.id, row: m });
        return yes({ mail: m });
      }
    };

    /* 노트북에서 취합할 때 쓰는 일 */
    var DESK = str(req.by) || '정리'; // 고친 사람 칸에 이렇게 적습니다
    function known(x) { // 이름이나 번호로 명단에서 찾기
      return find(db.people, str(x.pid)) || db.people.filter(function (p) { return p.name === str(x.name) && !p.goneAt; })[0] || null;
    }
    function lines(v) { return (Array.isArray(v) ? v : []).map(str).filter(Boolean); }
    var desk = {
      // 칸 바로잡기. list: [{ t: 표, id, set: { 칸: 값 } }]. 고치기 전 내용은 고친 내역에 남습니다
      fix: function () {
        var bad = [], done = 0;
        (req.list || []).forEach(function (x) {
          var t = { posts: 1, feedback: 1, talks: 1 }[x.t] ? x.t : '', r = t && find(db[t], x.id), s = x.set || {};
          function skip(m) { bad.push({ id: x.id, m: m }); }
          if (!r) return skip('없는 글');
          if (t !== 'talks') { settle(r.pid); r = find(db[t], x.id); }
          var kind = t === 'posts' ? s.kind || r.kind : t === 'feedback' ? '피드백' : '면담', next = {};
          if (t === 'posts' && (kind === '주간보고') !== (r.kind === '주간보고')) return skip('유형');
          var v = clean(kind, merge(r, s));
          Object.keys(s).forEach(function (k) { if (k in v && k !== 'pid') next[k] = v[k]; });
          if (kind !== r.kind && t === 'posts') next.kind = kind;
          if ('name' in s || 'pid' in s) {
            var p = known(s);
            if (!p) return skip('명단에 없는 이름');
            Object.assign(next, { pid: p.id, name: p.name, year: r.year || p.year });
          }
          var errs = check(kind, merge(r, next), today, null).filter(function (e) { return e.k in s; });
          if (errs.length) return skip(errs[0].m);
          var post = s.post && s.post !== '-' && find(db.posts, s.post);
          if (s.post && s.post !== '-' && (!post || t !== 'feedback' || post.pid !== (next.pid || r.pid))) return skip('짝지을 글');
          r = change(t, r, next, DESK);
          var more = {};
          if (t === 'feedback' && 'post' in s) more.post = s.post;
          if (t === 'feedback' && 'show' in s) more.show = !!s.show;
          if ('out' in s) Object.assign(more, s.out ? { outAt: r.outAt || now, outBy: r.outBy || DESK } : { outAt: 0, outBy: '' });
          if (Object.keys(more).some(function (k) { return more[k] !== r[k]; })) put(t, merge(r, more));
          done++;
        });
        return yes({ done: done, bad: bad });
      },
      // 월간 보고서의 AI 글 올리기. list: [{ name 또는 pid, month, sum, guide }]
      reports: function () {
        var bad = [], done = 0;
        (req.list || []).forEach(function (x) {
          var p = known(x), s = x.sum || {}, g = x.guide;
          if (!p || !/^\d{4}-\d{2}$/.test(str(x.month)) || !str(s.lead)) return bad.push({ id: str(x.name) + ' ' + str(x.month), m: !p ? '명단에 없는 이름' : '글이 비었음' });
          var old = db.reports.filter(function (r) { return r.pid === p.id && r.month === x.month; })[0];
          put('reports', {
            id: old ? old.id : 'm' + env.rand(12), pid: p.id, name: p.name, month: x.month, at: now,
            sum: { lead: str(s.lead), grew: lines(s.grew), work: lines(s.work), next: lines(s.next) },
            guide: g ? {
              focus: str(g.focus), care: lines(g.care),
              goals: (g.goals || []).map(function (y) { return { goal: str(y.goal), now: str(y.now) }; }).filter(function (y) { return y.goal; }),
              topics: (g.topics || []).map(function (y) { return { title: str(y.title), why: str(y.why), ask: str(y.ask) }; }).filter(function (y) { return y.title; })
            } : old ? old.guide : null
          });
          done++;
        });
        return yes({ done: done, bad: bad });
      },
      // 명단에 아직 없는 사람만 넣기. list: [{ name, year, mail, from, to }]
      roster: function () {
        var added = [];
        (req.list || []).forEach(function (x) {
          var name = str(x.name);
          if (!name || db.people.some(function (p) { return p.name === name; })) return;
          put('people', { id: 'r' + env.rand(10), name: name, year: str(x.year), mail: str(x.mail), from: str(x.from), to: str(x.to), spans: [], key: env.rand(22), pin: '', miss: 0, lock: 0, ver: 1 });
          added.push(name);
        });
        return yes({ added: added });
      },
      // 모든 글 받기. 링크, 번호, 메일은 주지 않습니다
      dump: function () {
        var link = {};
        db.people.concat([{ id: '' }]).forEach(function (p) { // 짝짓기는 한 사람씩
          function its(r) { return (r.pid || '') === p.id; }
          Object.assign(link, pairs(db.posts.filter(its), db.feedback.filter(its)));
        });
        return yes({ people: db.people.map(person), posts: db.posts, feedback: db.feedback, talks: db.talks, edits: db.edits, reports: db.reports, pairs: link });
      }
    };

    var out;
    if (trusted) {
      out = own(desk, req.do) ? desk[req.do]() : no('what');
    } else if (own(open, req.do)) {
      out = open[req.do]();
    } else {
      var u = whoIs(req.token);
      if (!u) out = no('auth');
      else if (u.role === 'R' && own(res, req.do)) out = res[req.do](u.me);
      else if (u.role === 'T' && own(adm, req.do)) {
        var a = whoIs(req.adm);
        out = a && a.role === 'A' ? adm[req.do]() : no('admin');
      } else if (u.role === 'T' && own(fac, req.do)) out = fac[req.do](u.name);
      else out = no('auth');
    }
    return { res: out, ops: ops };
  }
  function own(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }

  return {
    handle: function (req, db, env) { return run(req, db, env, false); },
    note: function (req, db, env) { return run(req, db, env, true); },
    easy: easy, inMonth: inMonth, canEnter: canEnter, GRACE: GRACE, str: str, realDay: realDay, FORMS: FORMS, ITEMS: ITEMS, LEVELS: LEVELS, PARTS: PARTS, EPA: EPA, EPA_LONG: EPA_LONG,
    longNumber: longNumber, check: check, clean: clean, findLong: findLong, pairs: pairs, monday: monday, day: day, sha: sha, hmac: hmac, norm: norm
  };
})();
if (typeof module !== 'undefined') module.exports = Gate;
