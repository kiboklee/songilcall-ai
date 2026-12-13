/* =========================================================================
   사기 감별기 — 내장 자가검증 테스트
   · 화면의 "엔진 자가검증" 버튼과 개발용 테스트가 같은 목록을 사용합니다.
   · 규칙을 고치면 여기에 사례를 함께 추가하세요.
   ========================================================================= */
(function (root) {
  'use strict';

  var EX = {};
  var content = root.SCAM_CONTENT;
  if (content && content.EXAMPLES) {
    content.EXAMPLES.forEach(function (e) { EX[e.id] = e.text; });
  }

  var TESTS = [
    /* ── 강의 예시 8건: 모두 고위험으로 잡혀야 함 ─────────────────── */
    { name: '예시① 부업·팀미션 → 고위험', text: EX.ex1 || '', expect: { level: 'high', has: ['T1', 'T2', 'T3', 'T4', 'T5'] } },
    { name: '예시② 검찰 사칭 → 고위험', text: EX.ex2 || '', expect: { level: 'high', has: ['B1', 'B2', 'B4', 'B7'] } },
    { name: '예시③ 택배 스미싱 → 고위험', text: EX.ex3 || '', expect: { level: 'high', has: ['S1', 'URL-SHORT'] } },
    { name: '예시④ 자녀 사칭 → 고위험', text: EX.ex4 || '', expect: { level: 'high', has: ['M1', 'M2', 'M3'] } },
    { name: '예시⑤ 투자 리딩방 → 고위험', text: EX.ex5 || '', expect: { level: 'high', has: ['I1', 'I3', 'I4', 'I5', 'I6'] } },    { name: '예시⑥ 중고거래 → 고위험', text: EX.ex6 || '', expect: { level: 'high', has: ['J1', 'J2', 'URL-BRAND'] } },
    { name: '예시⑦ 대환대출 → 고위험', text: EX.ex7 || '', expect: { level: 'high', has: ['L1', 'L2', 'L3', 'U2'] } },
    { name: '예시⑧ 로맨스 → 고위험', text: EX.ex8 || '', expect: { level: 'high', has: ['R1', 'R2'] } },

    /* ── 정상 문자: 고위험이 아니어야 함 ──────────────────────────── */
    { name: '정상: 은행 입금 알림', text: '[국민은행] 12월 11일 09:32 입금 50,000원 정상 처리되었습니다.', expect: { level: 'info', maxScore: 10 } },
    { name: '정상: 약속 잡기', text: '내일 3시에 회의실에서 봐요. 자료 준비할게요.', expect: { level: 'info', maxScore: 0 } },
    { name: '정상: 택배 도착 안내(링크 없음)', text: '택배가 오늘 도착 예정입니다. 문 앞에 놓아주세요.', expect: { level: 'info', maxScore: 10 } },
    { name: '정상: 인증번호 안내 문자', text: '[카카오뱅크] 인증번호 [482913]를 입력해 주세요. 타인에게 알려주지 마세요.', expect: { level: 'info', not: ['B5'] } },
    { name: '정상: 기관 안내 + 공식 링크', text: '금융감독원 안내: 보이스피싱 예방 자료입니다. https://www.fss.or.kr', expect: { level: 'info', not: ['B10'] } },
    { name: '정상: 견적서 전달', text: '안녕하세요, 요청하신 견적서 보내드립니다. 확인 부탁드려요.', expect: { level: 'info', maxScore: 0 } },
    { name: '정상: 가족 안부 문자', text: '엄마, 저녁에 친구 집 갔다 올게.', expect: { level: 'info', maxScore: 0 } },
    { name: '정상: 공식 신고 주소', text: '경찰청 사이버범죄 신고시스템 https://ecrm.police.go.kr 에서 신고하세요.', expect: { level: 'info' } },
    { name: '정상: 펀드 안내(숫자 없음)', text: '올해 수익률이 좋은 펀드를 추천드려요. 가입은 가까운 지점에서 하세요.', expect: { level: 'info' } },
    { name: '정상: 공식 쇼핑몰 이벤트', text: '본인인증 후 쿠폰 받으세요 https://www.coupang.com/event', expect: { level: 'caution', not: ['URL-BRAND'] } },

    /* ── 신호별 정밀 검사 ─────────────────────────────────────────── */
    { name: '안전계좌 요구 → 고위험', text: '자금 보호를 위해 안전계좌로 이체하세요.', expect: { level: 'high', has: ['B2'] } },
    { name: '원격제어 앱 → 고위험', text: '수사를 위해 팀뷰어를 설치해 주세요.', expect: { level: 'high', has: ['B3'] } },
    { name: '인증번호 요구 → 고위험', text: '방금 온 인증번호 알려주세요.', expect: { level: 'high', has: ['B5'] } },
    { name: '상품권 핀번호 → 고위험', text: '상품권 핀번호 사진 찍어서 보내주세요.', expect: { level: 'high', has: ['M2'] } },
    { name: '몸캠 협박 → 고위험', text: '영상통화 녹화본 있어요. 돈 안 보내면 지인들에게 유포합니다.', expect: { level: 'high', has: ['R3'] } },
    { name: '출금 세금 요구 → 고위험', text: '출금하시려면 수익의 20% 세금을 먼저 납부하세요.', expect: { level: 'high', has: ['I5'] } },
    { name: 'IP 주소 링크 → 고위험', text: '본인 확인 http://192.168.0.11/login', expect: { level: 'high', has: ['URL-IP'] } },
    { name: 'apk 주소 → 고위험', text: '택배 주소 오류 확인 http://1.2.3.4/track.apk', expect: { level: 'high', has: ['URL-APK', 'S1'] } },
    { name: '공식 주소 흉내 → 고위험', text: '계좌 확인 http://police.go.kr.evil.com/check', expect: { level: 'high', has: ['URL-OFFICIAL-MID'] } },
    { name: '공식 주소 1글자 차이 → 주의', text: '확인 https://payinf0.or.kr', expect: { level: 'caution', has: ['URL-TYPO'] } },
    { name: '경찰청 흉내 주소 → 고위험', text: '확인 http://police-go.kr/check', expect: { level: 'high', has: ['URL-BRAND'] } },
    { name: '브랜드 흉내 주소 → 고위험', text: '결제 http://kakao-pay-event.click/pay', expect: { level: 'high', has: ['URL-BRAND'] } },
    { name: '정부지원 대출 + 링크 → 고위험', text: '정부지원 대출 승인 완료 https://loan-good.top/apply', expect: { level: 'high', has: ['L2', 'L4', 'URL-TLD'] } },
    { name: '원금보장 고수익 → 고위험', text: '원금보장, 월 30% 수익 보장합니다.', expect: { level: 'high', has: ['I1', 'I2'] } },
    { name: '재입금 요구 → 고위험', text: '수수료가 빠졌네요. 차액 12,000원 다시 입금해 주세요.', expect: { level: 'high', has: ['J2'] } },
    { name: '수사관 사칭 + 010 → 고위험', text: '검찰 수사관입니다. 010-1234-5678로 연락 주세요.', expect: { level: 'high', has: ['B1', 'B7'] } },

    /* ── 경계 사례 ─────────────────────────────────────────────────── */
    { name: '이벤트 당첨 + 단축주소 → 주의', text: '이벤트 당첨! 지금 바로 확인하세요 https://bit.ly/abc123', expect: { level: 'caution', has: ['URL-SHORT'] } },
    { name: '계좌번호 요구만 → 주의', text: '계좌번호 알려주세요.', expect: { level: 'caution', has: ['U2'] } },
    { name: '공식 계좌조회 사이트 → 추가 확인', text: 'https://www.payinfo.or.kr', expect: { level: 'info', official: true } },
    { name: '빈 입력 → 추가 확인', text: '', expect: { level: 'info', maxScore: 0 } }
  ];

  root.SCAM_TESTS = TESTS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
