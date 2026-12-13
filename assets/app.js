/* =========================================================================
   손길콜 AI — 화면 동작
   · 말로 찾기(음성 입력) · 생활 정보 검색 · 읽어 주기(음성 출력)
   · 사기 감별(scam-guard 규칙 엔진 내장) · 글씨 크기 조절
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

  /* ── 글씨 크기 ───────────────────────────────────────────────────── */
  var FS_KEY = 'songilcall.fs';
  function applyFs(level) {
    var n = String(level || '1');
    document.documentElement.setAttribute('data-fs', n);
    $$('.fs-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-fs') === n ? 'true' : 'false');
    });
    try { localStorage.setItem(FS_KEY, n); } catch (e) {}
  }
  try { applyFs(localStorage.getItem(FS_KEY) || '1'); } catch (e) { applyFs('1'); }

  $$('.fs-btn').forEach(function (b) {
    b.addEventListener('click', function () { applyFs(b.getAttribute('data-fs')); });
  });

  /* ── 탭 ──────────────────────────────────────────────────────────── */
  var TABS = ['home', 'info', 'scam', 'about'];
  function showTab(name) {
    if (TABS.indexOf(name) < 0) name = 'home';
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
    if (btn) btn.addEventListener('click', function () { showTab(t); });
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
  function speak(text) {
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
      u.onend = function () { speaking = false; };
      u.onerror = function () { speaking = false; };
      speaking = true;
      window.speechSynthesis.speak(u);
    } catch (e) {
      toast('읽어 주기를 시작하지 못했습니다.');
    }
  }
  function stopSpeak() {
    if (ttsSupported()) window.speechSynthesis.cancel();
    speaking = false;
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
    if (micBtn) {
      micBtn.addEventListener('click', function () {
        toast('이 브라우저에서는 음성 입력이 안 됩니다. 아래 칸에 적어 주세요.');
        if (input) input.focus();
      });
    }
    if (micHint) micHint.textContent = '아래 칸에 적어도 찾을 수 있어요.';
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
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
