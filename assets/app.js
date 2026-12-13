/* =========================================================================
   손길콜 AI — 화면 동작
   · 말로 찾기(음성 입력) · 생활 정보 검색 · 읽어 주기(음성 출력)
   · 가족·긴급 단축전화 · 오늘 내 수첩 · 큰 글씨 두뇌 퀴즈
   · 사기 감별(scam-guard 규칙 엔진 내장) · 글자 크게
   · 서버로 보내는 것 없음. 모든 처리는 이 기기 안에서 끝납니다.
   ========================================================================= */
(function () {
  'use strict';

  var D = window.SONGIL_DATA || { CATS: [], ITEMS: [], SYNONYMS: [] };
  var ITEMS = D.ITEMS.map(function (it) {
    var cat = D.CATS.filter(function (c) { return c.id === it.cat; })[0] || { name: '생활', emoji: '•' };
    it._catName = cat.name;
    it._catEmoji = cat.emoji;
    return it;
  });
  var BY_ID = {};
  ITEMS.forEach(function (it) { BY_ID[it.id] = it; });

  var $ = function (s, root) { return (root || document).querySelector(s); };
  var $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };

  /* ── 기기 저장 도우미 ────────────────────────────────────────────── */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function newId(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ── 글자 크게 (보통 ↔ 크게) ─────────────────────────────────────── */
  var FS_KEY = 'songilcall.fs';
  function applyFs(level) {
    var n = (String(level) === '1') ? '1' : '3';
    document.documentElement.setAttribute('data-fs', n);
    var b = $('#fsToggle');
    var t = $('#fsToggleTxt');
    if (b) b.setAttribute('aria-pressed', n === '3' ? 'true' : 'false');
    if (t) t.textContent = n === '3' ? '글자 보통' : '글자 크게';
    lsSet(FS_KEY, n);
  }
  applyFs(lsGet(FS_KEY) || '1');

  var fsBtn = $('#fsToggle');
  if (fsBtn) {
    fsBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-fs');
      applyFs(cur === '3' ? '1' : '3');
    });
  }

  /* ── 탭 ──────────────────────────────────────────────────────────── */
  var TABS = ['home', 'info', 'note', 'scam', 'about'];
  var currentTab = 'home';

  function showTab(name) {
    if (TABS.indexOf(name) < 0) name = 'home';
    currentTab = name;
    TABS.forEach(function (t) {
      var panel = $('#panel-' + t);
      var btn = $('#tab-' + t);
      var on = t === name;
      if (panel) panel.hidden = !on;
      if (btn) btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (location.hash !== '#' + name) {
      try { history.replaceState(null, '', '#' + name); } catch (e) {}
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  TABS.forEach(function (t) {
    var btn = $('#tab-' + t);
    if (btn) btn.addEventListener('click', function () { stopSpeak(); showTab(t); });
  });
  showTab((location.hash || '#home').slice(1));

  /* ── 공통: 글자 다듬기 ───────────────────────────────────────────── */
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\s\u00a0]+/g, '')
      .replace(/[.,!?~·…"'“”‘’()\[\]{}:;\-–—/\\]/g, '');
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── 생활 정보 검색 ─────────────────────────────────────────────── */
  function scoreItem(it, q) {
    if (!q) return 0;
    var score = 0;
    var title = norm(it.title);
    if (title.indexOf(q) >= 0) score += 9;
    (it.keywords || []).forEach(function (k) {
      var nk = norm(k);
      if (!nk) return;
      if (nk === q) score = Math.max(score, 12);
      else if (nk.indexOf(q) >= 0) score += 5;
      else if (q.indexOf(nk) >= 0) score += (nk.length <= 2 ? 2 : 5);
    });
    if (norm(it.summary).indexOf(q) >= 0) score += 2;
    if (norm((it.steps || []).join(' ')).indexOf(q) >= 0) score += 1;
    (D.SYNONYMS || []).forEach(function (s) {
      if (s.item !== it.id) return;
      s.words.forEach(function (w) {
        var nw = norm(w);
        if (!nw) return;
        if (nw === q) score = Math.max(score, 13);
        else if (q.indexOf(nw) >= 0 || nw.indexOf(q) >= 0) score += 6;
      });
    });
    return score;
  }

  var lastQuery = '';
  var lastResults = [];

  function search(text) {
    var q = norm(text);
    if (!q) return [];
    var hits = ITEMS.map(function (it) { return { it: it, s: scoreItem(it, q) }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s; });
    /* 점수가 크게 낮은 항목은 뺀다 (엉뚱한 결과 방지) */
    if (hits.length > 1) {
      var top = hits[0].s;
      hits = hits.filter(function (x, i) { return i === 0 || x.s >= top * 0.6; });
    }
    return hits.slice(0, 6).map(function (x) { return x.it; });
  }

  /* ── 항목 그리기 ────────────────────────────────────────────────── */
  function itemHtml(it, open) {
    var tels = (it.tels || []).map(function (t) {
      return '<a class="tel-btn" href="tel:' + esc(t.num) + '">📞 ' + esc(t.label) + '</a>';
    }).join('');
    var links = (it.links || []).map(function (l) {
      return '<a class="link-btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' +
        esc(l.label) + ' ↗</a>';
    }).join('');
    var steps = (it.steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '' +
      '<article class="item' + (open ? ' open' : '') + '" data-item="' + esc(it.id) + '">' +
        '<button class="item-head" type="button" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="cat-dot" aria-hidden="true">' + esc(it._catEmoji) + '</span>' +
          '<span class="t"><strong>' + esc(it.title) + '</strong>' +
            '<span>' + esc(it.summary) + '</span></span>' +
          '<span class="arrow" aria-hidden="true">▾</span>' +
        '</button>' +
        '<div class="item-body"' + (open ? '' : ' hidden') + '>' +
          (steps ? '<ol class="steps">' + steps + '</ol>' : '') +
          (tels ? '<div class="tel-row">' + tels + '</div>' : '') +
          (links ? '<div class="link-row">' + links + '</div>' : '') +
          (it.tip ? '<div class="tip-box"><b>알아두면 좋아요</b> · ' + esc(it.tip) + '</div>' : '') +
          '<div class="speak-row">' +
            '<button class="btn btn-quiet btn-small" type="button" data-speak="' + esc(it.id) + '">🔊 읽어 주기</button>' +
            '<button class="btn btn-quiet btn-small" type="button" data-stop="1">⏹ 멈춤</button>' +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function bindItems(root) {
    $$('.item-head', root).forEach(function (h) {
      h.addEventListener('click', function () {
        var item = h.parentNode;
        var body = $('.item-body', item);
        var open = h.getAttribute('aria-expanded') === 'true';
        h.setAttribute('aria-expanded', open ? 'false' : 'true');
        item.classList.toggle('open', !open);
        if (body) body.hidden = open;
      });
    });
    $$('[data-speak]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var it = BY_ID[b.getAttribute('data-speak')];
        if (it) speakItem(it);
      });
    });
    $$('[data-stop]', root).forEach(function (b) {
      b.addEventListener('click', stopSpeak);
    });
  }

  /* ── 읽어 주기 (음성 출력) ───────────────────────────────────────── */
  var speaking = false;
  function ttsSupported() {
    return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  }
  function updateSpeakBtn() {
    var b = $('#speakBtn');
    var t = $('#speakBtnTxt');
    var ico = b ? $('.tool-ico', b) : null;
    if (b) b.setAttribute('aria-pressed', speaking ? 'true' : 'false');
    if (t) t.textContent = speaking ? '읽기 멈춤' : '읽어 주기';
    if (ico) ico.textContent = speaking ? '⏹' : '🔊';
  }
  function speak(text) {
    if (!text) return;
    if (!ttsSupported()) {
      toast('이 기기에서는 읽어 주기가 지원되지 않습니다.');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 0.92;
      u.pitch = 1;
      var ko = (window.speechSynthesis.getVoices() || []).filter(function (v) {
        return (v.lang || '').toLowerCase().indexOf('ko') === 0;
      })[0];
      if (ko) u.voice = ko;
      u.onstart = function () { speaking = true; updateSpeakBtn(); };
      u.onend = function () { speaking = false; updateSpeakBtn(); };
      u.onerror = function () { speaking = false; updateSpeakBtn(); };
      speaking = true;
      updateSpeakBtn();
      window.speechSynthesis.speak(u);
      /* 안드로이드 웹뷰에서 잠긴 상태로 남는 경우를 풀어 줍니다. */
      if (window.speechSynthesis.paused) { try { window.speechSynthesis.resume(); } catch (e) {} }
    } catch (e) {
      speaking = false;
      updateSpeakBtn();
      toast('읽어 주기를 시작하지 못했습니다.');
    }
  }
  function stopSpeak() {
    if (ttsSupported()) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    speaking = false;
    updateSpeakBtn();
  }
  function speakItem(it) {
    var parts = [it.title + '.', it.summary];
    if (it.steps && it.steps.length) {
      parts.push('이렇게 하세요.');
      it.steps.forEach(function (s, i) { parts.push((i + 1) + '. ' + s); });
    }
    if (it.tels && it.tels.length) {
      parts.push('전화번호는 ' + it.tels.map(function (t) { return t.label; }).join(', ') + ' 입니다.');
    }
    if (it.tip) parts.push('알아두면 좋아요. ' + it.tip);
    speak(parts.join(' '));
  }

  /* 지금 화면에서 가장 쓸모 있는 말을 소리 내어 읽습니다. */
  function speechForScreen() {
    if (currentTab === 'home') {
      var parts = ['손길콜 AI입니다.', '무엇을 도와드릴까요?', '동그란 버튼을 누르고 말하면 생활 안내를 찾아 드립니다.'];
      if (lastResults.length) {
        parts.push('지금 “' + lastQuery + '”로 찾은 안내가 ' + lastResults.length + '개 있습니다.');
        parts.push('첫 번째는 ' + lastResults[0].title + '입니다.');
      }
      parts.push('급할 때는 가족 긴급 전화에서 112 경찰, 119 소방 구조를 누르세요.');
      return parts.join(' ');
    }
    if (currentTab === 'info') {
      var t = ['생활 정보입니다.', '분야를 고르면 그 분야 안내를 보여 드립니다.', '모두 ' + ITEMS.length + '가지 안내가 있습니다.'];
      if (activeCat !== 'all') {
        var c = D.CATS.filter(function (x) { return x.id === activeCat; })[0];
        if (c) t.push('지금은 ' + c.name + ' 분야입니다.');
      } else {
        t.push('번호를 누르면 바로 전화가 걸립니다.');
      }
      return t.join(' ');
    }
    if (currentTab === 'note') {
      var items = notes.filter(function (n) { return n.x; });
      if (!items.length) return '오늘 내 수첩입니다. 아직 적은 것이 없습니다. 위 칸에 오늘 챙길 것을 적어 보세요.';
      var done = 0;
      var lines = items.map(function (n, i) {
        var d = (n.d === todayKey());
        if (d) done++;
        return (i + 1) + '번 ' + n.x + (d ? ', 마쳤습니다.' : ', 아직입니다.');
      });
      return '오늘 내 수첩입니다. 모두 ' + items.length + '가지 가운데 ' + done + '가지를 마쳤습니다. ' + lines.join(' ');
    }
    if (currentTab === 'scam') {
      if (lastScam && lastScam.levelLabel) {
        return '사기 감별 결과입니다. ' + lastScam.levelLabel.replace(/[^\w가-힣 ]/g, '') + '. ' +
          lastScam.headline + '. 돈이나 개인정보가 오가는 일이면 112, 1332, 118로 직접 확인하세요.';
      }
      return '사기 감별입니다. 받은 문자나 링크를 붙여넣고 검사하기를 누르면 위험 신호를 짚어 드립니다. 입력한 글은 이 휴대폰 밖으로 나가지 않습니다.';
    }
    return '안내입니다. 이 앱은 이기복이 개인 자격으로 만든 민간 앱이며, 어떤 공공기관과도 무관합니다. ' +
      '이용약관과 개인정보 처리방침은 이 화면에서 볼 수 있습니다.';
  }

  var speakBtn = $('#speakBtn');
  if (speakBtn) {
    speakBtn.addEventListener('click', function () {
      if (speaking) { stopSpeak(); return; }
      speak(speechForScreen());
    });
  }
  updateSpeakBtn();

  /* ── 알림 문구 ──────────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:calc(76px + 1.2rem + env(safe-area-inset-bottom, 0px));' +
        'transform:translateX(-50%);background:#16211D;color:#fff;padding:.7rem 1rem;border-radius:999px;' +
        'font-size:.85rem;z-index:60;max-width:90vw;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.25)';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  /* ── 홈: 말로 찾기 ──────────────────────────────────────────────── */
  var input = $('#q');
  var resultList = $('#resultList');
  var resultHead = $('#resultHead');

  var NO_HIT_HTML = '' +
    '<div class="card">' +
      '<h2>딱 맞는 안내를 찾지 못했어요</h2>' +
      '<p class="small">말을 조금 바꿔 보시거나, 아래 번호로 바로 물어보세요.</p>' +
      '<div class="tel-row">' +
        '<a class="tel-btn" href="tel:110">📞 110 정부 민원</a>' +
      '</div>' +
      '<div class="tel-row">' +
        '<a class="tel-btn" href="tel:1372">📞 1372 소비자상담</a>' +
        '<a class="tel-btn" href="tel:118">📞 118 스팸·해킹</a>' +
      '</div>' +
      '<p class="small">급하면 <b>112(경찰)</b> · <b>119(소방·구조)</b>로 전화하세요.</p>' +
      '<div class="chips" style="justify-content:flex-start">' +
        '<button class="chip" type="button" data-try="전기요금">전기요금</button>' +
        '<button class="chip" type="button" data-try="택배 조회">택배 조회</button>' +
        '<button class="chip" type="button" data-try="주민등록등본">주민등록등본</button>' +
        '<button class="chip" type="button" data-try="버스 시간">버스 시간</button>' +
      '</div>' +
    '</div>';

  function renderResults(list, query) {
    lastResults = list;
    lastQuery = query;
    if (!list.length) {
      resultHead.innerHTML = '<div class="section-title"><h2>찾은 안내</h2></div>';
      resultList.innerHTML = NO_HIT_HTML;
      bindTry(resultList);
      return;
    }
    resultHead.innerHTML = '<div class="section-title"><h2>찾은 안내 ' + list.length + '개</h2>' +
      '<span class="small">“' + esc(query) + '”</span></div>';
    resultList.innerHTML = list.map(function (it, i) { return itemHtml(it, i === 0); }).join('');
    bindItems(resultList);
  }

  function bindTry(root) {
    $$('[data-try]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var w = b.getAttribute('data-try');
        if (input) input.value = w;
        doSearch(w);
      });
    });
  }

  function doSearch(text) {
    var list = search(text);
    renderResults(list, String(text || '').trim());
    var el = $('#searchResult');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!list.length) {
      toast('“' + text + '”에 맞는 안내를 찾지 못했어요. 다른 말로 해 보세요.');
    }
  }

  var goBtn = $('#go');
  if (goBtn) {
    goBtn.addEventListener('click', function () {
      var v = input ? input.value : '';
      if (!norm(v)) { toast('찾고 싶은 것을 적어 주세요. 예) 전기요금'); if (input) input.focus(); return; }
      doSearch(v);
    });
  }
  if (input) {
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var v = input.value;
        if (!norm(v)) return;
        doSearch(v);
      }
    });
  }
  $$('.chip[data-q]').forEach(function (b) {
    b.addEventListener('click', function () {
      var q = b.getAttribute('data-q');
      if (input) input.value = q;
      doSearch(q);
    });
  });

  /* ── 음성 입력 ──────────────────────────────────────────────────── */
  var micBtn = $('#mic');
  var micHint = $('#micHint');
  var recog = null;
  var listening = false;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  /* 미니앱 화면에서는 마이크 권한을 쓸 수 없어 음성 입력을 켜지 않습니다. */
  if (document.body.classList.contains('miniapp')) SR = null;

  function setListening(on, msg) {
    listening = on;
    if (micBtn) {
      micBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var label = $('.mic-text', micBtn);
      if (label) label.textContent = on ? '듣는 중' : '말로 찾기';
    }
    if (micHint && msg) micHint.textContent = msg;
  }

  if (!SR) {
    if (micBtn && micBtn.parentNode) {
      var a = document.createElement('a');
      a.className = 'mic-btn';
      a.href = 'https://kiboklee.github.io/songilcall-ai/#home';
      a.setAttribute('aria-label', '말로 찾기 — 웹앱에서 열기');
      a.innerHTML = micBtn.innerHTML;
      var lbl = $('.mic-text', a);
      if (lbl) lbl.textContent = '말로 찾기';
      micBtn.parentNode.replaceChild(a, micBtn);
      micBtn = a;
    }
    if (micHint) {
      micHint.textContent = document.body.classList.contains('miniapp')
        ? '말로 찾기는 웹앱·설치앱에서 됩니다. 여기서는 아래 칸에 적어 주세요.'
        : '아래 칸에 적어도 찾을 수 있어요.';
    }
  } else {
    recog = new SR();
    recog.lang = 'ko-KR';
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.continuous = false;

    recog.onstart = function () { setListening(true, '듣고 있어요. 말씀하세요.'); };
    recog.onerror = function (e) {
      setListening(false, '');
      if (e && e.error === 'not-allowed') {
        toast('마이크 사용을 허락해야 말로 찾을 수 있어요. 아래 칸에 적어도 됩니다.');
      } else if (e && e.error === 'no-speech') {
        toast('소리가 들리지 않았어요. 다시 한 번 말씀해 주세요.');
      } else {
        toast('음성을 알아듣지 못했어요. 아래 칸에 적어 주세요.');
      }
    };
    recog.onend = function () { setListening(false, ''); };
    recog.onresult = function (ev) {
      var text = '';
      try { text = ev.results[0][0].transcript || ''; } catch (e) {}
      text = text.replace(/\s+/g, ' ').trim();
      if (!text) return;
      if (input) input.value = text;
      doSearch(text);
    };

    if (micBtn) {
      micBtn.addEventListener('click', function () {
        if (listening) { try { recog.stop(); } catch (e) {} return; }
        stopSpeak();
        try { recog.start(); } catch (e) { toast('잠시 뒤 다시 눌러 주세요.'); }
      });
    }
    if (micHint) micHint.textContent = '동그란 버튼을 누르고 말하면 찾아 드려요.';
  }

  /* ═══════════════ 가족·긴급 단축전화 ═══════════════ */
  var CALL_PREFIX = 'songilcall.call.';
  var contacts = [];

  function loadContacts() {
    contacts = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(CALL_PREFIX) !== 0) continue;
        var o = null;
        try { o = JSON.parse(localStorage.getItem(k)); } catch (e) { o = null; }
        if (!o || typeof o !== 'object') continue;
        contacts.push({
          id: k.slice(CALL_PREFIX.length),
          n: String(o.n || '').slice(0, 12),
          p: String(o.p || '').slice(0, 20),
          t: Number(o.t) || 0
        });
      }
    } catch (e) {}
    contacts.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
  }

  function saveContact(c) {
    if (!c) return;
    var name = String(c.n || '').trim();
    var tel = String(c.p || '').trim();
    if (!name && !tel) { lsDel(CALL_PREFIX + c.id); return; }
    lsSet(CALL_PREFIX + c.id, JSON.stringify({ n: name || '이름 없음', p: tel, t: c.t || Date.now() }));
  }

  function telHref(p) {
    var s = String(p || '').replace(/[^\d+]/g, '');
    return s ? 'tel:' + s : '';
  }

  var EMERGENCY = [
    { name: '경찰', num: '112', ico: '🚓' },
    { name: '소방·구조', num: '119', ico: '🚒' },
    { name: '정부민원', num: '110', ico: '🏛️' }
  ];

  function renderCalls() {
    var box = $('#callGrid');
    if (!box) return;
    var family = contacts.filter(function (c) { return telHref(c.p); });
    var html = '';

    html += '<div class="call-group">' +
      '<p class="call-group-title">가족·아는 사람</p>';
    if (family.length) {
      html += '<div class="call-tiles">' + family.map(function (c) {
        var name = String(c.n || '').trim() || '이름 없음';
        return '<a class="call-tile" href="' + esc(telHref(c.p)) + '">' +
          '<span class="call-avatar" aria-hidden="true">' + esc(name.slice(0, 1)) + '</span>' +
          '<span class="call-name">' + esc(name) + '</span>' +
          '<span class="call-num">' + esc(c.p || '') + '</span>' +
        '</a>';
      }).join('') + '</div>';
    } else {
      html += '<p class="call-empty">아직 넣은 번호가 없어요.<br>오른쪽 <b>＋ 넣고 고치기</b>를 눌러 큰아들·딸 번호를 넣어 두세요.</p>';
    }
    html += '</div>';

    html += '<div class="call-group">' +
      '<p class="call-group-title">급할 때</p>' +
      '<div class="call-tiles three">' + EMERGENCY.map(function (e) {
        return '<a class="call-tile urgent" href="tel:' + esc(e.num) + '">' +
          '<span class="call-avatar" aria-hidden="true">' + e.ico + '</span>' +
          '<span class="call-name">' + esc(e.name) + '</span>' +
          '<span class="call-num">' + esc(e.num) + '</span>' +
        '</a>';
      }).join('') + '</div>' +
    '</div>';

    box.innerHTML = html;
  }

  function renderCallRows() {
    var box = $('#callRows');
    if (!box) return;
    if (!contacts.length) {
      box.innerHTML = '<p class="small">아직 넣은 사람이 없습니다. <b>＋ 사람 넣기</b>를 누르세요.</p>';
      return;
    }
    box.innerHTML = contacts.map(function (c) {
      return '<div class="call-row" data-cid="' + esc(c.id) + '">' +
        '<input class="call-in name" type="text" maxlength="12" autocomplete="off" ' +
          'placeholder="이름 (예: 큰아들)" aria-label="이름" value="' + esc(c.n === '이름 없음' ? '' : c.n) + '">' +
        '<input class="call-in tel" type="tel" inputmode="tel" maxlength="16" autocomplete="off" ' +
          'placeholder="010-0000-0000" aria-label="전화번호" value="' + esc(c.p) + '">' +
        '<button class="call-del" type="button" data-del="' + esc(c.id) + '">지우기</button>' +
      '</div>';
    }).join('');
  }

  function findContact(id) {
    return contacts.filter(function (c) { return c.id === id; })[0] || null;
  }

  loadContacts();
  renderCalls();

  var callEditToggle = $('#callEditToggle');
  var callEditor = $('#callEditor');
  if (callEditToggle && callEditor) {
    callEditToggle.addEventListener('click', function () {
      var open = callEditToggle.getAttribute('aria-expanded') === 'true';
      callEditToggle.setAttribute('aria-expanded', open ? 'false' : 'true');
      callEditToggle.textContent = open ? '＋ 넣고 고치기' : '− 접기';
      callEditor.hidden = open;
      if (!open) {
        renderCallRows();
        callEditor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  var callRows = $('#callRows');
  if (callRows) {
    callRows.addEventListener('input', function () {
      clearTimeout(callRows._t);
      callRows._t = setTimeout(function () {
        $$('.call-row', callRows).forEach(function (row) {
          var id = row.getAttribute('data-cid');
          var c = findContact(id);
          if (!c) return;
          var nameIn = $('.name', row);
          var telIn = $('.tel', row);
          c.n = nameIn ? nameIn.value : c.n;
          c.p = telIn ? telIn.value : c.p;
          saveContact(c);
        });
        renderCalls();
      }, 350);
    });

    callRows.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-del]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-del');
      if (btn.getAttribute('data-confirm') !== '1') {
        btn.setAttribute('data-confirm', '1');
        btn.textContent = '정말 지울까요?';
        clearTimeout(btn._t);
        btn._t = setTimeout(function () {
          btn.removeAttribute('data-confirm');
          btn.textContent = '지우기';
        }, 4000);
        return;
      }
      lsDel(CALL_PREFIX + id);
      contacts = contacts.filter(function (c) { return c.id !== id; });
      renderCallRows();
      renderCalls();
      toast('지웠어요.');
    });
  }

  var callAdd = $('#callAdd');
  if (callAdd) {
    callAdd.addEventListener('click', function () {
      var c = { id: newId('c'), n: '', p: '', t: Date.now() };
      contacts.push(c);
      renderCallRows();
      var row = $('.call-row[data-cid="' + c.id + '"]', $('#callRows'));
      var nameIn = row ? $('.name', row) : null;
      if (nameIn) nameIn.focus();
    });
  }

  var callDone = $('#callDone');
  if (callDone) {
    callDone.addEventListener('click', function () {
      /* 비어 있는 줄은 저장하지 않고 정리합니다. */
      contacts = contacts.filter(function (c) {
        var ok = String(c.n || '').trim() || String(c.p || '').trim();
        if (!ok) lsDel(CALL_PREFIX + c.id);
        return !!ok;
      });
      renderCalls();
      if (callEditToggle && callEditor) {
        callEditToggle.setAttribute('aria-expanded', 'false');
        callEditToggle.textContent = '＋ 넣고 고치기';
        callEditor.hidden = true;
      }
      toast('저장했어요. 위 버튼을 누르면 바로 걸립니다.');
    });
  }

  /* ═══════════════ 오늘 내 수첩 ═══════════════ */
  var NOTE_PREFIX = 'songilcall.note.';
  var NOTE_READY = 'songilcall.note.ready';
  var notes = [];

  function loadNotes() {
    notes = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(NOTE_PREFIX) !== 0) continue;
        var o = null;
        try { o = JSON.parse(localStorage.getItem(k)); } catch (e) { o = null; }
        if (!o || typeof o !== 'object') continue;
        notes.push({
          id: k.slice(NOTE_PREFIX.length),
          x: String(o.x || '').slice(0, 40),
          t: Number(o.t) || 0,
          d: String(o.d || '')
        });
      }
    } catch (e) {}
    notes = notes.filter(function (n) { return n.x; });
    notes.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
  }

  function saveNote(n) {
    if (!n) return;
    if (!String(n.x || '').trim()) { lsDel(NOTE_PREFIX + n.id); return; }
    lsSet(NOTE_PREFIX + n.id, JSON.stringify({ x: n.x, t: n.t || Date.now(), d: n.d || '' }));
  }

  function noteDateLabel() {
    var d = new Date();
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + w + ')';
  }

  function renderNotes() {
    var box = $('#noteList');
    if (!box) return;
    var today = todayKey();
    if (!notes.length) {
      box.innerHTML = '<p class="note-empty">아직 적은 것이 없어요.<br>위 칸에 오늘 챙길 것을 적고 <b>넣기</b>를 누르세요.</p>';
    } else {
      box.innerHTML = notes.map(function (n) {
        var done = n.d === today;
        return '<div class="note-row' + (done ? ' done' : '') + '" data-nid="' + esc(n.id) + '">' +
          '<button class="note-toggle" type="button" aria-pressed="' + (done ? 'true' : 'false') + '">' +
            '<span class="note-circle" aria-hidden="true">' + (done ? '✓' : '') + '</span>' +
            '<span class="note-text">' + esc(n.x) + '</span>' +
          '</button>' +
          '<button class="note-del" type="button" data-ndel="' + esc(n.id) + '" aria-label="' + esc(n.x) + ' 지우기">✕</button>' +
        '</div>';
      }).join('');
    }
    var doneCount = notes.filter(function (n) { return n.d === today; }).length;
    var prog = $('#noteProgress');
    if (prog) prog.textContent = notes.length + '개 중 ' + doneCount + '개 마침';
    var dateEl = $('#noteDate');
    if (dateEl) dateEl.textContent = noteDateLabel();
  }

  function seedNotes() {
    if (lsGet(NOTE_READY)) return;
    if (notes.length) { lsSet(NOTE_READY, '1'); return; }
    var seeds = ['아침 식후 챙기기', '가스불 확인', '물 한 잔'];
    var base = Date.now();
    seeds.forEach(function (text, i) {
      var n = { id: newId('n'), x: text, t: base + i, d: '' };
      saveNote(n);
    });
    lsSet(NOTE_READY, '1');
    loadNotes();
  }

  loadNotes();
  seedNotes();
  renderNotes();

  var noteList = $('#noteList');
  if (noteList) {
    noteList.addEventListener('click', function (e) {
      var del = e.target.closest ? e.target.closest('[data-ndel]') : null;
      if (del) {
        var id = del.getAttribute('data-ndel');
        if (del.getAttribute('data-confirm') !== '1') {
          del.setAttribute('data-confirm', '1');
          del.textContent = '한 번 더';
          clearTimeout(del._t);
          del._t = setTimeout(function () {
            del.removeAttribute('data-confirm');
            del.textContent = '✕';
          }, 4000);
          return;
        }
        lsDel(NOTE_PREFIX + id);
        notes = notes.filter(function (n) { return n.id !== id; });
        renderNotes();
        toast('지웠어요.');
        return;
      }
      var toggle = e.target.closest ? e.target.closest('.note-toggle') : null;
      if (!toggle) return;
      var row = toggle.parentNode;
      var nid = row.getAttribute('data-nid');
      var n = notes.filter(function (x) { return x.id === nid; })[0];
      if (!n) return;
      var today = todayKey();
      n.d = (n.d === today) ? '' : today;
      saveNote(n);
      renderNotes();
    });
  }

  var noteInput = $('#noteInput');
  function addNote() {
    if (!noteInput) return;
    var text = String(noteInput.value || '').replace(/\s+/g, ' ').trim();
    if (!text) { toast('적을 것을 먼저 써 주세요. 예) 가스불 확인'); noteInput.focus(); return; }
    if (notes.length >= 20) { toast('수첩은 20개까지 적을 수 있어요. 하나를 지우고 다시 적어 주세요.'); return; }
    var n = { id: newId('n'), x: text, t: Date.now(), d: '' };
    notes.push(n);
    saveNote(n);
    noteInput.value = '';
    renderNotes();
    noteInput.focus();
  }
  var noteAddBtn = $('#noteAdd');
  if (noteAddBtn) noteAddBtn.addEventListener('click', addNote);
  if (noteInput) {
    noteInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addNote(); }
    });
  }

  var noteSpeak = $('#noteSpeak');
  if (noteSpeak) {
    noteSpeak.addEventListener('click', function () {
      if (speaking) { stopSpeak(); return; }
      var prev = currentTab;
      currentTab = 'note';
      speak(speechForScreen());
      currentTab = prev;
    });
  }

  /* ═══════════════ 큰 글씨 두뇌 퀴즈 ═══════════════ */
  var QUIZ = [
    { k: '사자성어', q: '‘일석이조(一石二鳥)’의 뜻은 무엇일까요?',
      o: ['돌 하나로 새 두 마리를 잡는다 → 한 번에 두 가지 이득', '일이 자꾸 꼬인다', '혼자서 모든 일을 해낸다', '남을 도와 손해를 본다'], a: 0,
      y: '돌 하나를 던져 새 두 마리를 잡는다는 뜻으로, 한 가지 일로 두 가지 이득을 봅니다.' },
    { k: '사자성어', q: '‘새옹지마(塞翁之馬)’의 뜻은 무엇일까요?',
      o: ['나쁜 일이 좋은 일이 되기도 하고, 좋은 일이 나쁜 일이 되기도 한다', '말이 아주 빨리 달린다', '약속을 꼭 지킨다', '돈을 아껴 쓴다'], a: 0,
      y: '변방 노인의 말 이야기에서 나온 말로, 좋고 나쁨은 쉽게 단정할 수 없다는 뜻입니다.' },
    { k: '사자성어', q: '‘고진감래(苦盡甘來)’의 뜻은 무엇일까요?',
      o: ['힘든 일이 끝나면 좋은 날이 온다', '처음부터 끝까지 즐겁다', '맛있는 것을 나누어 먹는다', '가는 길이 멀다'], a: 0,
      y: '쓴 것이 다하면 단 것이 온다는 뜻으로, 고생 끝에 즐거움이 온다는 말입니다.' },
    { k: '사자성어', q: '‘금상첨화(錦上添花)’의 뜻은 무엇일까요?',
      o: ['좋은 일에 더 좋은 일이 겹친다', '비단을 찢는다', '꽃을 심는다', '일이 반대로 된다'], a: 0,
      y: '비단 위에 꽃을 더한다는 뜻으로, 좋은 일에 좋은 일이 더해짐을 말합니다.' },
    { k: '사자성어', q: '‘유비무환(有備無患)’의 뜻은 무엇일까요?',
      o: ['미리 준비하면 걱정이 없다', '준비 없이 떠난다', '걱정이 많다', '돈이 많다'], a: 0,
      y: '준비가 있으면 근심이 없다는 뜻으로, 미리 대비하라는 말입니다.' },
    { k: '사자성어', q: '‘동고동락(同苦同樂)’의 뜻은 무엇일까요?',
      o: ['괴로움과 즐거움을 함께한다', '혼자서 고생한다', '같은 곳에 산다', '노래를 잘한다'], a: 0,
      y: '어려울 때와 즐거울 때를 함께한다는 뜻입니다.' },
    { k: '속담', q: '‘백문이 불여일견’의 뜻은 무엇일까요?',
      o: ['백 번 듣는 것보다 한 번 보는 것이 낫다', '백 명이 함께 일하는 것이 낫다', '말을 많이 해야 한다', '눈을 감고 생각한다'], a: 0,
      y: '백 번 듣는 것보다 한 번 직접 보는 것이 확실하다는 뜻입니다.' },
    { k: '속담', q: '‘티끌 모아 태산’의 뜻은 무엇일까요?',
      o: ['작은 것도 모으면 크게 된다', '큰 산을 옮긴다', '먼지를 싫어한다', '여행을 좋아한다'], a: 0,
      y: '작은 티끌도 모으면 큰 산이 된다는 뜻으로, 조금씩 모으는 것이 중요하다는 말입니다.' },
    { k: '속담', q: '‘우물 안 개구리’의 뜻은 무엇일까요?',
      o: ['넓은 세상을 모르고 좁게 생각한다', '물을 무서워한다', '말을 잘한다', '부지런하다'], a: 0,
      y: '좁은 곳에만 있어 넓은 세상을 모른다는 뜻입니다.' },
    { k: '속담', q: '‘시작이 반이다’의 뜻은 무엇일까요?',
      o: ['무엇이든 시작하면 절반은 이룬 것이다', '반만 하고 그만둔다', '반으로 나눈다', '시작은 늘 쉽다'], a: 0,
      y: '무엇이든 시작하기가 가장 어렵고, 시작하면 절반은 이룬 것이라는 뜻입니다.' },
    { k: '사자성어', q: '‘청출어람(靑出於藍)’의 뜻은 무엇일까요?',
      o: ['제자가 스승보다 나을 수 있다', '파란색이 좋다', '푸른 하늘을 본다', '나이가 많다'], a: 0,
      y: '쪽에서 나온 푸른빛이 쪽보다 더 푸르다는 뜻으로, 제자가 스승보다 나음을 말합니다.' },
    { k: '사자성어', q: '‘십시일반(十匙一飯)’의 뜻은 무엇일까요?',
      o: ['여럿이 조금씩 모으면 한 끼가 된다', '열 번 재어 한 번 먹는다', '숟가락이 열 개다', '밥을 빨리 먹는다'], a: 0,
      y: '열 사람이 한 숟가락씩 보태면 한 그릇의 밥이 된다는 뜻입니다.' },
    { k: '산수', q: '한 봉지에 3개씩 든 사탕 4봉지는 모두 몇 개일까요?',
      o: ['7개', '12개', '15개', '24개'], a: 1, y: '3 × 4 = 12입니다.' },
    { k: '산수', q: '1,000원짜리 3개와 500원짜리 2개는 모두 얼마일까요?',
      o: ['3,500원', '4,000원', '4,500원', '5,000원'], a: 1, y: '1,000 × 3 = 3,000원, 500 × 2 = 1,000원. 합해서 4,000원입니다.' },
    { k: '산수', q: '오후 3시 40분에서 30분이 지나면 몇 시일까요?',
      o: ['오후 3시 10분', '오후 4시', '오후 4시 10분', '오후 4시 20분'], a: 2, y: '40분에 30분을 더하면 70분, 즉 1시간 10분이므로 오후 4시 10분입니다.' },
    { k: '산수', q: '8,000원짜리 물건에서 2,000원을 깎으면 얼마일까요?',
      o: ['5,000원', '6,000원', '6,500원', '7,000원'], a: 1, y: '8,000 − 2,000 = 6,000원입니다.' },
    { k: '산수', q: '30분씩 두 번 걸으면 모두 몇 분일까요?',
      o: ['40분', '50분', '60분', '90분'], a: 2, y: '30분 + 30분 = 60분입니다.' },
    { k: '산수', q: '달걀 한 판 30개 중 6개를 썼습니다. 남은 개수는?',
      o: ['18개', '22개', '24개', '26개'], a: 2, y: '30 − 6 = 24개입니다.' },
    { k: '산수', q: '5명이 2,000원씩 내면 모두 얼마일까요?',
      o: ['7,000원', '8,000원', '10,000원', '12,000원'], a: 2, y: '2,000 × 5 = 10,000원입니다.' },
    { k: '산수', q: '100에서 45를 빼면 얼마일까요?',
      o: ['45', '55', '65', '75'], a: 1, y: '100 − 45 = 55입니다.' },
    { k: '산수', q: '12달 중 3달이 지났습니다. 남은 달은 몇 달일까요?',
      o: ['8달', '9달', '10달', '11달'], a: 1, y: '12 − 3 = 9달입니다.' },
    { k: '산수', q: '2시에 출발해 40분 걸려 도착했습니다. 도착한 시각은?',
      o: ['2시 20분', '2시 40분', '3시', '3시 40분'], a: 1, y: '2시에 40분을 더하면 2시 40분입니다.' },
    { k: '산수', q: '한 사람당 500원씩 8명이 내면 모두 얼마일까요?',
      o: ['3,000원', '3,500원', '4,000원', '4,500원'], a: 2, y: '500 × 8 = 4,000원입니다.' },
    { k: '산수', q: '20분씩 3번 쉬면 쉰 시간은 모두 몇 분일까요?',
      o: ['40분', '50분', '60분', '70분'], a: 2, y: '20 × 3 = 60분, 즉 한 시간입니다.' },
    { k: '속담', q: '‘가는 말이 고와야 오는 말이 곱다’의 뜻은?',
      o: ['내가 말을 잘해야 남도 말을 잘한다', '말이 빠르면 좋다', '먼 길을 가야 한다', '말을 아껴야 한다'], a: 0,
      y: '내가 남에게 잘하면 남도 나에게 잘한다는 뜻입니다.' }
  ];

  var QUIZ_KEY = 'songilcall.quiz.score';
  var quizState = { r: 0, n: 0 };
  (function () {
    try {
      var o = JSON.parse(lsGet(QUIZ_KEY) || 'null');
      if (o && typeof o === 'object') { quizState.r = Number(o.r) || 0; quizState.n = Number(o.n) || 0; }
    } catch (e) {}
  })();

  function dayIndex() {
    var start = new Date(new Date().getFullYear(), 0, 0);
    var diff = Math.floor((new Date() - start) / 86400000);
    return ((diff % QUIZ.length) + QUIZ.length) % QUIZ.length;
  }

  var quizIdx = (function () {
    var s = parseInt(ssGet('songilcall.quiz.idx') || '', 10);
    return (isNaN(s) || s < 0 || s >= QUIZ.length) ? dayIndex() : s;
  })();
  var quizAnswered = false;

  function renderQuiz() {
    var q = QUIZ[quizIdx];
    if (!q) return;
    var kind = $('#quizKind');
    var qEl = $('#quizQ');
    if (kind) kind.textContent = q.k;
    if (qEl) qEl.textContent = q.q;
    var opts = $('#quizOpts');
    if (opts) {
      opts.innerHTML = q.o.map(function (text, i) {
        return '<button class="quiz-opt" type="button" data-qi="' + i + '">' +
          '<span class="quiz-num" aria-hidden="true">' + (i + 1) + '</span>' +
          '<span>' + esc(text) + '</span></button>';
      }).join('');
    }
    var fb = $('#quizFb');
    if (fb) { fb.textContent = ''; fb.className = 'quiz-fb'; }
    var sc = $('#quizScore');
    if (sc) sc.textContent = '맞힌 문제 ' + quizState.r + '개 · 푼 문제 ' + quizState.n + '개';
    quizAnswered = false;
  }

  var quizOpts = $('#quizOpts');
  if (quizOpts) {
    quizOpts.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-qi]') : null;
      if (!btn || quizAnswered) return;
      quizAnswered = true;
      var q = QUIZ[quizIdx];
      var pick = parseInt(btn.getAttribute('data-qi'), 10);
      var ok = pick === q.a;
      $$('.quiz-opt', quizOpts).forEach(function (b, i) {
        if (i === q.a) b.classList.add('right');
        if (i === pick && !ok) b.classList.add('wrong');
        b.setAttribute('aria-disabled', 'true');
      });
      var fb = $('#quizFb');
      if (fb) {
        fb.textContent = ok ? '맞았어요! ' + q.y : '아쉬워요. 정답은 ‘' + q.o[q.a] + '’입니다. ' + q.y;
        fb.className = 'quiz-fb ' + (ok ? 'ok' : 'no');
      }
      quizState.n += 1;
      if (ok) quizState.r += 1;
      lsSet(QUIZ_KEY, JSON.stringify(quizState));
      var sc = $('#quizScore');
      if (sc) sc.textContent = '맞힌 문제 ' + quizState.r + '개 · 푼 문제 ' + quizState.n + '개';
    });
  }

  var quizNext = $('#quizNext');
  if (quizNext) {
    quizNext.addEventListener('click', function () {
      quizIdx = (quizIdx + 1) % QUIZ.length;
      ssSet('songilcall.quiz.idx', String(quizIdx));
      renderQuiz();
    });
  }

  renderQuiz();

  /* ── 생활정보 탭 ────────────────────────────────────────────────── */
  var catRow = $('#catRow');
  var allList = $('#allList');
  var activeCat = 'all';

  function renderAll() {
    var list = ITEMS.filter(function (it) { return activeCat === 'all' || it.cat === activeCat; });
    allList.innerHTML = list.map(function (it) { return itemHtml(it, false); }).join('');
    bindItems(allList);
  }
  if (catRow) {
    var cats = [{ id: 'all', name: '전체', emoji: '📚' }].concat(D.CATS);
    catRow.innerHTML = cats.map(function (c) {
      return '<button class="cat-btn" type="button" data-cat="' + esc(c.id) + '" aria-pressed="' +
        (c.id === 'all' ? 'true' : 'false') + '">' + esc(c.emoji) + ' ' + esc(c.name) + '</button>';
    }).join('');
    $$('.cat-btn', catRow).forEach(function (b) {
      b.addEventListener('click', function () {
        activeCat = b.getAttribute('data-cat');
        $$('.cat-btn', catRow).forEach(function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        renderAll();
      });
    });
  }
  if (allList) renderAll();

  /* ── 사기 감별 ──────────────────────────────────────────────────── */
  var scamInput = $('#scamInput');
  var scamResult = $('#scamResult');
  var E = window.ScamEngine;
  var lastScam = null;

  /* 예시 문구 채우기 (엔진과 같은 자료를 씀) */
  var exWrap = $('#examples');
  if (exWrap && window.SCAM_CONTENT && window.SCAM_CONTENT.EXAMPLES) {
    exWrap.innerHTML = window.SCAM_CONTENT.EXAMPLES.slice(0, 4).map(function (ex) {
      return '<button class="chip" type="button" data-ex="' + esc(ex.text) + '">' +
        esc(ex.no || '') + ' ' + esc(ex.label) + '</button>';
    }).join('');
  }

  function levelClass(l) { return l === 'high' ? 'high' : (l === 'caution' ? 'caution' : 'info'); }

  function renderScam(res) {
    if (!scamResult) return;
    lastScam = res;
    var hits = (res.rules || []).map(function (r) {
      var ev = (r.matches || []).map(function (m) {
        var t = (m && typeof m === 'object') ? (m.text || '') : m;
        t = String(t || '').trim();
        if (!t || /^https?:\/\/$/i.test(t) || /^www\.$/i.test(t)) return '';
        return '<code>' + esc(t) + '</code>';
      }).join('');
      return '<div class="hit"><h4>' + esc(r.title) + '</h4>' +
        (r.why ? '<p class="why">' + esc(r.why) + '</p>' : '') +
        (ev ? '<div class="ev">' + ev + '</div>' : '') + '</div>';
    }).join('');

    var urls = (res.urls || []).map(function (u) {
      var flags = (u.flags || []).filter(function (f) { return f && f.why; });
      if (!flags.length) return '';
      return '<div class="url-flag"><b>' + esc(u.host || '주소') + '</b><br>' +
        flags.map(function (f) { return '· ' + esc(f.why); }).join('<br>') + '</div>';
    }).join('');

    scamResult.innerHTML = '' +
      '<div class="verdict ' + levelClass(res.level) + '">' +
        '<div class="lvl">' + esc(res.levelLabel) + '</div>' +
        '<div class="headline">' + esc(res.headline) + '</div>' +
        '<div class="score-line">위험 점수 ' + res.score + '점 · 규칙 ' + res.stats.textRulesChecked + '개와 비교' +
          (res.stats.urls ? ' · 주소 ' + res.stats.urls + '개 검사' : '') + '</div>' +
      '</div>' +
      (hits ? '<div class="card" style="margin-top:.8rem"><h3>걸린 신호 ' + res.rules.length + '개</h3>' + hits + '</div>'
            : '<div class="card" style="margin-top:.8rem"><p class="small">규칙에 걸린 신호가 없습니다. 그래도 안전하다는 뜻은 아닙니다.</p></div>') +
      urls +
      '<div class="note-box">' + esc(res.note) + '</div>' +
      '<div class="action-row">' +
        '<a class="btn btn-danger" href="tel:112">📞 112 경찰</a>' +
        '<a class="btn btn-quiet" href="tel:1332">1332 금융감독원</a>' +
        '<a class="btn btn-quiet" href="tel:118">118 KISA</a>' +
      '</div>' +
      '<div class="speak-row">' +
        '<button class="btn btn-quiet btn-small" type="button" id="speakVerdict">🔊 결과 읽어 주기</button>' +
        '<button class="btn btn-quiet btn-small" type="button" data-stop="1">⏹ 멈춤</button>' +
      '</div>';

    var sv = $('#speakVerdict');
    if (sv) {
      sv.addEventListener('click', function () {
        var parts = [res.levelLabel.replace(/[^\w가-힣 ]/g, ''), res.headline];
        (res.rules || []).slice(0, 4).forEach(function (r) { parts.push(r.title + '.'); });
        parts.push('규칙에 걸리지 않았다고 안전한 것은 아닙니다. 돈이나 개인정보가 오가는 일이면 112, 1332, 118로 직접 확인하세요.');
        speak(parts.join(' '));
      });
    }
    $$('[data-stop]', scamResult).forEach(function (b) {
      b.addEventListener('click', stopSpeak);
    });
  }

  function runScam() {
    if (!scamInput || !E) return;
    var text = scamInput.value || '';
    if (!norm(text)) {
      toast('확인할 문자나 링크를 붙여넣어 주세요.');
      scamInput.focus();
      return;
    }
    renderScam(E.analyze(text));
    if (scamResult && scamResult.scrollIntoView) {
      scamResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  var scamBtn = $('#scamGo');
  if (scamBtn) scamBtn.addEventListener('click', runScam);
  var scamClear = $('#scamClear');
  if (scamClear) {
    scamClear.addEventListener('click', function () {
      if (scamInput) scamInput.value = '';
      if (scamResult) scamResult.innerHTML = '';
      lastScam = null;
      if (scamInput) scamInput.focus();
    });
  }
  $$('.chip[data-ex]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!scamInput) return;
      scamInput.value = b.getAttribute('data-ex');
      runScam();
    });
  });

  /* ── 서비스 워커 (설치형으로 열 때 오프라인에서도 열리게) ─────────── */
  if ('serviceWorker' in navigator && !document.body.classList.contains('miniapp')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
