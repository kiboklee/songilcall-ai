/* =========================================================================
   사기 감별기 — 판별 엔진 (결정론적 / 미리 정한 규칙 기반)
   -------------------------------------------------------------------------
   · 네트워크 요청 없음. 입력한 글은 브라우저를 떠나지 않습니다.
   · 같은 글은 언제나 같은 결과가 나옵니다(점수 합산 방식).
   · "규칙에 걸리지 않음"은 "안전"이 아닙니다. verdict.note 를 항상 함께 보여 주세요.
   ========================================================================= */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';
  var RULES = root.SCAM_RULES || [];
  var CATS = root.SCAM_CATEGORIES || {};

  /* 이 앱이 "공식 주소"로 확인한 목록 (문자열 비교용, 2026-12-11 직접 접속 확인) */
  var OFFICIAL_DOMAINS = [
    'police.go.kr', 'ecrm.police.go.kr', 'fss.or.kr', 'fine.fss.or.kr',
    'kisa.or.kr', 'boho.or.kr', 'payinfo.or.kr', 'msafer.or.kr',
    'gov.kr', 'hometax.go.kr', 'nts.go.kr', 'epost.go.kr',
    'kakao.com', 'naver.com', 'daangn.com', 'coupang.com', 'toss.im'
  ];

  /* 브랜드·기관 이름을 넣은 다른 주소를 찾기 위한 목록 */
  var BRANDS = [
    { token: 'kakao',   name: '카카오',     domain: 'kakao.com' },
    { token: 'naver',   name: '네이버',     domain: 'naver.com' },
    { token: 'daangn',  name: '당근',       domain: 'daangn.com' },
    { token: 'coupang', name: '쿠팡',       domain: 'coupang.com' },
    { token: 'toss',    name: '토스',       domain: 'toss.im' },
    { token: 'police',  name: '경찰청',     domain: 'police.go.kr' },
    { token: 'fss',     name: '금융감독원', domain: 'fss.or.kr' },
    { token: 'kisa',    name: '한국인터넷진흥원', domain: 'kisa.or.kr' }
  ];

  var SHORTENERS = ['bit.ly', 'me2.do', 'han.gl', 'buly.kr', 'url.kr', 'vo.la',
    't.ly', 'is.gd', 'cutt.ly', 'tinyurl.com', 'goo.gl', 'ow.ly', 's.id',
    'kko.to', 'purl.kr', 'durl.me', 'abit.ly', 'url.kr', 'link.kakao'];

  var CAUTION_TLDS = ['.top', '.xyz', '.buzz', '.click', '.icu', '.cyou', '.rest',
    '.tk', '.ml', '.ga', '.cf', '.gq', '.zip', '.mov', '.sbs', '.live', '.fun'];

  /* ------------------------------------------------------------------ */
  /* 도우미                                                              */
  /* ------------------------------------------------------------------ */
  function findAll(re, text, limit) {
    var flags = re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags;
    var rx = new RegExp(re.source, flags);
    var out = [], m, guard = 0;
    while ((m = rx.exec(text)) !== null) {
      if (guard++ > 400) break;
      if (m[0].length === 0) { rx.lastIndex++; continue; }
      out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
      if (out.length >= (limit || 12)) break;
    }
    return out;
  }

  function uniqMatches(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      var k = list[i].start + ':' + list[i].end;
      if (seen[k]) continue;
      seen[k] = 1; out.push(list[i]);
    }
    return out;
  }

  /* 가까이 붙은 근거는 한 번만 보여 줍니다(같은 문장이 반복되지 않도록) */
  function pruneNear(list, gap) {
    var sorted = list.slice().sort(function (a, b) { return a.start - b.start; });
    var out = [];
    for (var i = 0; i < sorted.length; i++) {
      var near = false;
      for (var j = 0; j < out.length; j++) {
        if (sorted[i].start < out[j].end + (gap || 24) &&
            sorted[i].end > out[j].start - (gap || 24)) { near = true; break; }
      }
      if (!near) out.push(sorted[i]);
    }
    return out;
  }

  function distance(a, b) {
    a = String(a); b = String(b);
    var m = a.length, n = b.length;
    if (Math.abs(m - n) > 3) return 99;
    var prev = new Array(n + 1), cur = new Array(n + 1), i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      for (j = 0; j <= n; j++) prev[j] = cur[j];
    }
    return prev[n];
  }

  function endsWithDomain(host, domain) {
    return host === domain || host.slice(-(domain.length + 1)) === '.' + domain;
  }

  function isOfficialHost(host) {
    if (/\.(go|gov)\.kr$/.test(host)) return true;
    for (var i = 0; i < OFFICIAL_DOMAINS.length; i++) {
      if (endsWithDomain(host, OFFICIAL_DOMAINS[i])) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* URL 추출                                                            */
  /* ------------------------------------------------------------------ */
  var URL_RE = new RegExp(
    '(?:https?:\\/\\/|www\\.)[^\\s<>"\'()\\[\\]{}]+' +
    '|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:com|net|org|kr|io|me|ly|do|gl|' +
    'link|top|xyz|shop|click|site|online|app|info|biz|club|store|icu|cyou|rest|buzz|' +
    'tk|ml|ga|cf|gq|zip|mov|live|fun|space|website|sbs|asia)' +
    '(?:\\/[^\\s<>"\'()\\[\\]{}]*)?', 'gi');

  function extractUrls(text) {
    var out = [], m;
    URL_RE.lastIndex = 0;
    while ((m = URL_RE.exec(text)) !== null) {
      var raw = m[0];
      var before = m.index > 0 ? text.charAt(m.index - 1) : '';
      if (before === '@' || /[a-z0-9._%+-]/i.test(before)) continue; /* 이메일 주소 제외 */
      raw = raw.replace(/[.,;:!?)\]}'"]+$/, '');
      out.push({ raw: raw, start: m.index, end: m.index + raw.length });
      if (out.length >= 10) break;
    }
    return out;
  }

  function parseParts(raw) {
    var s = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'http://' + raw;
    try {
      var u = new URL(s);
      return {
        ok: true,
        host: (u.hostname || '').toLowerCase(),
        path: (u.pathname || '') + (u.search || ''),
        protocol: u.protocol,
        port: u.port,
        userinfo: /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*@/i.test(s)
      };
    } catch (e) {
      return { ok: false, host: '', path: '', protocol: '', port: '', userinfo: false };
    }
  }

  /* URL 하나에 대한 규칙 검사 → {flags:[{id,sev,w,title,why,note}], official:bool} */
  function inspectUrl(item, text) {
    var parts = parseParts(item.raw);
    var rawLower = item.raw.toLowerCase();
    var flags = [];
    var official = false;
    var host = parts.host;
    var path = parts.path;
    var tld = '';

    function add(id, sev, w, title, why, note) {
      flags.push({ id: id, sev: sev, w: w, title: title, why: why, note: note || '' });
    }

    if (!parts.ok || !host) {
      add('URL-PARSE', 'caution', 25, '주소 형식이 비정상',
        '주소 형태가 깨져 있어 실제 목적지를 확인할 수 없습니다.', item.raw);
      return { flags: flags, official: false, host: host };
    }

    tld = ('.' + host.split('.').pop());
    official = isOfficialHost(host);

    /* 1) 공식 주소 위장: 공식 도메인이 주소 안(경로 또는 앞부분)에만 있는 경우 */
    for (var i = 0; i < OFFICIAL_DOMAINS.length; i++) {
      var d = OFFICIAL_DOMAINS[i];
      if (rawLower.indexOf(d) !== -1 && !endsWithDomain(host, d)) {
        add('URL-OFFICIAL-MID', 'critical', 60, '공식 기관 주소를 흉내 낸 링크',
          '주소 안에 "' + d + '"가 들어 있지만 실제로는 ' + d + ' 사이트가 아닙니다.',
          '실제 접속 도메인: ' + host);
        break;
      }
    }

    /* 2) 브랜드 이름 조각을 넣은 다른 주소 (예: daangn-safe.shop) */
    var segs = host.split(/[.-]/);
    for (var b = 0; b < BRANDS.length; b++) {
      var br = BRANDS[b];
      if (segs.indexOf(br.token) !== -1 && !endsWithDomain(host, br.domain)) {
        add('URL-BRAND', 'critical', 60, br.name + ' 이름을 넣은 다른 주소',
          '공식 주소는 ' + br.domain + ' 입니다. 이 링크는 그 주소가 아닙니다.',
          '실제 접속 도메인: ' + host);
        break;
      }
    }

    /* 3) 공식 주소와 1~2글자 차이(오타 유도) */
    if (!official && host.length >= 8) {
      for (var q = 0; q < OFFICIAL_DOMAINS.length; q++) {
        var od = OFFICIAL_DOMAINS[q];
        var dist = distance(host, od);
        if (dist >= 1 && dist <= 2 && Math.abs(host.length - od.length) <= 2) {
          add('URL-TYPO', 'caution', 55, '공식 주소와 비슷하게 만든 주소',
            '공식 주소(' + od + ')와 1~2글자만 다릅니다. 오타를 노린 주소일 수 있습니다.',
            '실제 접속 도메인: ' + host);
          break;
        }
      }
    }

    /* 4) 단축 주소 */
    if (SHORTENERS.indexOf(host) !== -1) {
      add('URL-SHORT', 'caution', 20, '단축 주소 — 실제 목적지가 가려짐',
        '짧은 주소는 어디로 연결되는지 글자만으로 알 수 없습니다.', item.raw);
    }

    /* 5) IP 주소로 된 링크 */
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      add('URL-IP', 'critical', 60, 'IP 주소로 된 링크',
        '정상적인 안내 문자는 IP 주소를 링크로 쓰지 않습니다.', item.raw);
    }

    /* 6) 실행 파일 주소 */
    if (/\.(apk|exe|scr|msi|jar|bat|cmd)(\?|#|\/|$)/i.test(item.raw)) {
      add('URL-APK', 'critical', 70, '설치 파일(.apk 등) 주소',
        '문자로 받은 설치 파일은 악성 앱일 수 있습니다. 절대 설치하지 마세요.', item.raw);
    }

    /* 7) 비슷한 글자로 위장(punycode) */
    if (host.indexOf('xn--') !== -1) {
      add('URL-PUNY', 'caution', 45, '비슷한 글자로 위장한 주소(xn--)',
        '다른 나라 글자로 비슷하게 보이게 만든 주소입니다.', item.raw);
    }

    /* 8) 주소에 @ (실제 접속지와 보이는 주소가 다름) */
    if (parts.userinfo) {
      add('URL-USERINFO', 'caution', 40, '주소에 @가 들어 있음',
        '@ 앞부분은 무시되고 뒤의 주소로 접속됩니다. 속이기 위한 형식입니다.', item.raw);
    }

    /* 9) 일반적이지 않은 포트 */
    if (parts.port && parts.port !== '80' && parts.port !== '443') {
      add('URL-PORT', 'caution', 25, '일반적이지 않은 포트 번호',
        '일반 홈페이지 주소에는 포트 번호가 붙지 않습니다.', item.raw);
    }

    /* 10) 암호화되지 않은 http */
    if (parts.protocol === 'http:') {
      add('URL-HTTP', 'info', 8, '암호화되지 않은 http 주소',
        'https가 아닌 주소는 입력한 내용이 그대로 전송될 수 있습니다.', item.raw);
    }

    /* 11) 주의 목록에 있는 도메인 끝자리 */
    if (CAUTION_TLDS.indexOf(tld) !== -1) {
      add('URL-TLD', 'caution', 20, '주의 목록에 있는 도메인(' + tld + ')',
        '이 앱이 자주 악용되는 것으로 확인한 도메인 끝자리 목록에 있습니다.', item.raw);
    }

    /* 12) 텔레그램 / 오픈채팅 */
    if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog') {
      add('URL-TELEGRAM', 'caution', 20, '텔레그램 링크',
        '텔레그램은 신고·차단이 어려운 대화로 옮길 때 자주 쓰입니다.', item.raw);
    }
    if (host === 'open.kakao.com') {
      add('URL-OPENCHAT', 'caution', 15, '카카오톡 오픈채팅 링크',
        '오픈채팅은 누구나 만들 수 있어 상대를 확인하기 어렵습니다.', item.raw);
    }

    /* 13) 로그인·결제 경로 + 개인정보 입력 요구 */
    if (/(login|signin|sign-in|auth|verify|account|pay|secure)/i.test(path) &&
        /(입력|인증|비밀번호|카드|계좌)/.test(text)) {
      add('URL-LOGIN', 'caution', 30, '로그인·결제 화면을 흉내 낸 주소',
        '주소에 로그인·결제 경로가 있고, 글에서는 입력을 요구합니다.', item.raw);
    }

    /* 14) 매우 긴 임의 문자열 경로 */
    if (path.length >= 40 && (path.match(/\d/g) || []).length >= 6) {
      add('URL-LONG', 'info', 10, '긴 임의 문자열 경로',
        '자동으로 만든 것 같은 긴 주소는 개인별 추적 링크일 수 있습니다.', item.raw);
    }

    /* 15) 공식 목록과 일치 (위험 아님, 사실 표시) */
    if (official && flags.length === 0) {
      add('URL-OFFICIAL', 'info', 0, '공식 주소 목록과 일치',
        '이 앱이 확인한 공식 주소 목록과 같은 도메인입니다.', item.raw);
    }

    return { flags: flags, official: official, host: host };
  }

  /* ------------------------------------------------------------------ */
  /* 규칙 실행                                                           */
  /* ------------------------------------------------------------------ */
  function matchTextRules(text) {
    var hits = [];
    for (var i = 0; i < RULES.length; i++) {
      var r = RULES[i];
      var blocked = false, j;

      if (r.none) {
        for (j = 0; j < r.none.length; j++) {
          if (findAll(r.none[j], text, 1).length) { blocked = true; break; }
        }
      }
      if (blocked) continue;

      var evidence = [];
      if (r.all) {
        var okAll = true;
        for (j = 0; j < r.all.length; j++) {
          var msAll = findAll(r.all[j], text, 3);
          if (!msAll.length) { okAll = false; break; }
          evidence = evidence.concat(msAll);
        }
        if (!okAll) continue;
      }
      if (r.any) {
        var msAny = [];
        for (j = 0; j < r.any.length; j++) msAny = msAny.concat(findAll(r.any[j], text, 3));
        if (!msAny.length) continue;
        evidence = evidence.concat(r.all ? msAny.slice(0, 2) : msAny);
      }
      if (!evidence.length) continue;

      hits.push({
        id: r.id, cats: r.cats || [], sev: r.sev, w: r.w,
        title: r.title, why: r.why,
        source: 'text',
        matches: pruneNear(uniqMatches(evidence)).slice(0, 3)
      });
    }
    return hits;
  }

  function matchUrlRules(text) {
    var urls = extractUrls(text);
    var byId = {}, order = [];
    var list = [];

    for (var i = 0; i < urls.length; i++) {
      var it = urls[i];
      var info = inspectUrl(it, text);
      it.host = info.host;
      it.official = info.official;
      it.flags = info.flags;

      for (var f = 0; f < info.flags.length; f++) {
        var fl = info.flags[f];
        if (!byId[fl.id]) {
          byId[fl.id] = {
            id: fl.id, cats: ['S'], sev: fl.sev, w: fl.w, title: fl.title,
            why: fl.why, source: 'url', urls: [], matches: []
          };
          order.push(fl.id);
        }
        var entry = byId[fl.id];
        if (entry.urls.indexOf(it.raw) === -1) entry.urls.push(it.raw);
        entry.matches = uniqMatches(entry.matches.concat({
          start: it.start, end: it.end, text: it.raw
        })).slice(0, 4);
      }
    }

    for (var k = 0; k < order.length; k++) list.push(byId[order[k]]);
    return { urls: urls, rules: list };
  }

  /* ------------------------------------------------------------------ */
  /* 점수 · 등급                                                          */
  /* ------------------------------------------------------------------ */
  function levelOf(score, hasCritical) {
    if (hasCritical) return 'high';
    if (score >= 60) return 'high';
    if (score >= 18) return 'caution';
    return 'info';
  }

  var LEVEL_LABEL = { high: '🚨 고위험', caution: '⚠️ 주의', info: 'ℹ️ 추가 확인' };
  var LEVEL_COLOR = { high: 'red', caution: 'amber', info: 'blue' };

  var ALWAYS_NOTE =
    '규칙에 걸리지 않았다고 안전한 것은 아닙니다. 새로운 수법은 규칙에 없을 수 있으니, ' +
    '돈이나 개인정보가 오가는 일이면 공식 대표번호(경찰 112 · 금융감독원 1332 · 경찰청 통합대응단 1394 · KISA 118)로 직접 확인하세요.';

  /* ------------------------------------------------------------------ */
  /* 하이라이트 구간                                                     */
  /* ------------------------------------------------------------------ */
  function buildHighlights(rules) {
    var ranges = [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      for (var j = 0; j < r.matches.length; j++) {
        ranges.push({
          start: r.matches[j].start,
          end: r.matches[j].end,
          sev: r.sev === 'critical' ? 'high' : 'caution'
        });
      }
    }
    ranges.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    var merged = [];
    for (var k = 0; k < ranges.length; k++) {
      var cur = ranges[k], last = merged[merged.length - 1];
      if (last && cur.start <= last.end) {
        last.end = Math.max(last.end, cur.end);
        if (cur.sev === 'high') last.sev = 'high';
      } else {
        merged.push({ start: cur.start, end: cur.end, sev: cur.sev });
      }
    }
    return merged;
  }

  /* ------------------------------------------------------------------ */
  /* 메인 분석                                                           */
  /* ------------------------------------------------------------------ */
  function analyze(text) {
    var src = String(text == null ? '' : text);
    var urlRes = matchUrlRules(src);
    var textRules = matchTextRules(src);

    var all = textRules.concat(urlRes.rules);

    /* 같은 id 규칙은 한 번만 점수에 반영. 무게 0은 '참고'로 따로 표시 */
    var seen = {}, score = 0, hasCritical = false, unique = [], notes = [];
    for (var i = 0; i < all.length; i++) {
      var r = all[i];
      if (seen[r.id]) continue;
      seen[r.id] = 1;
      if (r.w > 0) {
        unique.push(r);
        score += r.w;
        if (r.sev === 'critical') hasCritical = true;
      } else {
        notes.push(r);
      }
    }

    /* 수법 분류별 집계 */
    var catMap = {};
    for (var u = 0; u < unique.length; u++) {
      var cats = unique[u].cats || [];
      for (var c = 0; c < cats.length; c++) {
        var key = cats[c];
        if (!catMap[key]) catMap[key] = { id: key, name: (CATS[key] && CATS[key].name) || key, emoji: (CATS[key] && CATS[key].emoji) || '', count: 0, score: 0 };
        catMap[key].count++;
        catMap[key].score += unique[u].w;
      }
    }
    var categories = Object.keys(catMap).map(function (k) { return catMap[k]; })
      .sort(function (a, b) { return b.score - a.score; });

    var level = levelOf(score, hasCritical);
    var hitCount = unique.length;
    var criticalCount = unique.filter(function (r) { return r.sev === 'critical'; }).length;

    var headline;
    if (level === 'high') {
      headline = '사기 수법과 일치하는 신호 ' + hitCount + '개' +
        (criticalCount ? ' (그중 치명 신호 ' + criticalCount + '개)' : '');
    } else if (level === 'caution') {
      headline = '위험 신호 ' + hitCount + '개 — 확인이 필요합니다';
    } else if (hitCount > 0) {
      headline = '약한 신호 ' + hitCount + '개 — 규칙 기준 위험도는 낮지만 안전 판정은 아닙니다';
    } else {
      headline = '규칙에 걸린 신호가 없습니다 — 안전 판정이 아닙니다';
    }

    var top = categories.slice(0, 3).map(function (x) { return x.name + ' ' + x.count + '개'; });

    return {
      engine: 'rule-based',
      version: VERSION,
      level: level,
      levelLabel: LEVEL_LABEL[level],
      levelColor: LEVEL_COLOR[level],
      score: score,
      headline: headline,
      categories: categories,
      categoryLine: top.length ? top.join(' · ') : '',
      rules: unique.sort(function (a, b) {
        var order = { critical: 0, caution: 1, info: 2 };
        return (order[a.sev] - order[b.sev]) || (b.w - a.w) || (a.id < b.id ? -1 : 1);
      }),
      notes: notes,
      urls: urlRes.urls,
      highlights: buildHighlights(unique),
      note: ALWAYS_NOTE,
      stats: {
        chars: src.length,
        textRulesChecked: RULES.length,
        textRulesHit: textRules.length,
        urls: urlRes.urls.length,
        urlChecks: urlRes.urls.reduce(function (n, x) { return n + (x.flags ? x.flags.length : 0); }, 0),
        hitRules: hitCount
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 내장 자가검증                                                       */
  /* ------------------------------------------------------------------ */
  function runSelfTest(tests) {
    var list = tests || root.SCAM_TESTS || [];
    var passed = 0, failed = [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      var res;
      try { res = analyze(t.text); }
      catch (e) { failed.push({ name: t.name, reason: '오류: ' + e.message }); continue; }

      var reasons = [];
      if (t.expect && t.expect.level && res.level !== t.expect.level) {
        reasons.push('등급 ' + res.level + ' ≠ 기대 ' + t.expect.level);
      }
      if (t.expect && t.expect.has) {
        for (var h = 0; h < t.expect.has.length; h++) {
          var want = t.expect.has[h];
          if (!res.rules.some(function (r) { return r.id === want; })) {
            reasons.push('규칙 ' + want + ' 미탐지');
          }
        }
      }
      if (t.expect && t.expect.not) {
        for (var n = 0; n < t.expect.not.length; n++) {
          var bad = t.expect.not[n];
          if (res.rules.some(function (r) { return r.id === bad; })) {
            reasons.push('규칙 ' + bad + ' 오탐지');
          }
        }
      }
      if (t.expect && t.expect.maxScore != null && res.score > t.expect.maxScore) {
        reasons.push('점수 ' + res.score + ' > 기대 ' + t.expect.maxScore);
      }
      if (t.expect && t.expect.official === true) {
        var anyOfficial = (res.urls || []).some(function (u) { return u.official; });
        if (!anyOfficial) reasons.push('공식 주소 인식 실패');
      }
      if (reasons.length) failed.push({ name: t.name, reason: reasons.join(', ') });
      else passed++;
    }

    /* 같은 입력은 같은 결과인지(결정성) 확인 */
    var sample = '엄마 나야 핸드폰 액정 깨져서 이 번호로 저장해줘. 상품권 핀번호 보내줄 수 있어? http://bit.ly/abc';
    var a = JSON.stringify(analyze(sample));
    var b = JSON.stringify(analyze(sample));
    var deterministic = a === b;
    if (!deterministic) failed.push({ name: '결정성 검사', reason: '같은 입력에서 다른 결과' });

    return {
      total: list.length + 1,
      passed: passed + (deterministic ? 1 : 0),
      failed: failed,
      deterministic: deterministic
    };
  }

  root.ScamEngine = {
    VERSION: VERSION,
    ruleCount: RULES.length,
    officialDomains: OFFICIAL_DOMAINS,
    analyze: analyze,
    extractUrls: extractUrls,
    inspectUrl: inspectUrl,
    runSelfTest: runSelfTest
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
