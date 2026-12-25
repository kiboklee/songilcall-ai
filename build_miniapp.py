#!/usr/bin/env python3
"""손길콜 AI — 미니앱 판 만들기

이 폴더(웹앱 판)의 index.html 과 assets/ 를 그대로 쓰고, 미니앱에서만 달라야 하는
부분(위 구역 바, 약관·개인정보 화면 안 고지, title)만 바꾸어 work/naebiseo-miniapp/ 에 씁니다.

    python3 build_miniapp.py

- 웹앱 판을 고친 뒤 이 스크립트를 돌리면 두 판이 같은 내용이 됩니다.
- 바꿀 곳을 찾지 못하면 조용히 넘어가지 않고 멈춥니다(어긋남 방지).
"""
import pathlib
import re
import shutil
import sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = (HERE.parent / "naebiseo-miniapp").resolve()

TITLE_WEB = "<title>손길콜 AI — 말씀으로 찾는 생활 안내 · 사기 감별</title>"
TITLE_MINI = "<title>손길콜 AI · 생활안내 + 사기감별</title>"

SEGBAR = """<nav class="segbar" role="tablist" aria-label="구역 고르기">
  <button id="tab-home" type="button" role="tab" aria-selected="true" aria-controls="panel-home">말씀 찾기</button>
  <button id="tab-info" type="button" role="tab" aria-selected="false" aria-controls="panel-info">생활정보</button>
  <button id="tab-note" type="button" role="tab" aria-selected="false" aria-controls="panel-note">수첩</button>
  <button id="tab-scam" type="button" role="tab" aria-selected="false" aria-controls="panel-scam">사기 감별</button>
  <button id="tab-about" type="button" role="tab" aria-selected="false" aria-controls="panel-about">안내</button>
</nav>
"""

LEGAL = """
    <div class="card" id="legal">
      <h2>약관·개인정보 고지</h2>
      <details>
        <summary><b>이용약관 (요지)</b></summary>
        <p class="small" style="margin-top:.5rem">
          이 앱은 이기복이 개인 자격으로 만든 <b>안내 도구</b>입니다. 신청·접수·예약·결제·중개·대리·운송·상담을 하지 않으며,
          어떤 기관·업체의 공식 앱이 아닙니다. 질병의 진단·처방·요양·건강 상담을 제공하지 않고 어떤 건강 관련 기관·단체와도 무관합니다.
          법률·세무·투자 자문을 제공하지 않습니다. 사기 감별은 참고용 보조 도구로, 규칙에 걸리지 않았다고 안전한 것이 아니고
          걸렸다고 확정된 사기인 것도 아닙니다.
        </p>
        <p class="small">
          정부·지방자치단체·경찰청·금융감독원·한국인터넷진흥원·소방청 등 <b>어떤 공공기관과도 제휴·위임·승인 관계가 없으며</b>,
          공공기관의 공식 앱이나 신고·민원 접수 창구가 아닙니다. 긴급한 신고는 112(경찰)·119(소방·구조)를 직접 이용해 주세요.
        </p>
        <p class="small">
          전화번호·누리집 주소·절차는 2026년 12월 14일 확인한 내용이며, 기관·업체 사정으로 바뀔 수 있습니다.
          제작자는 안내를 따르거나 따르지 않아 생긴 손해에 대해 책임을 지지 않습니다(고의·중대한 과실은 제외).
          이용자가 직접 넣은 가족 전화번호와 수첩 내용의 정확성은 이용자가 확인합니다.
          앱의 화면·문구·규칙 데이터의 저작권은 제작자에게 있으며 무단 복제·변형·재배포를 금합니다.
          무료로 제공되며 사정에 따라 내용을 고치거나 제공을 멈출 수 있습니다. 준거법은 대한민국 법률입니다.
        </p>
      </details>
      <details style="margin-top:.5rem">
        <summary><b>개인정보 처리방침 (요지)</b></summary>
        <p class="small" style="margin-top:.5rem">
          앱은 이름·주민등록번호·주소 같은 개인정보를 <b>받지 않습니다.</b> 회원가입·로그인이 없고, 위치·연락처·사진·통화기록에
          접근하지 않으며, 광고 식별자나 분석 도구를 쓰지 않습니다. 제작자가 운영하는 서버가 없고 입력한 내용을 제작자에게 보내지 않습니다.
        </p>
        <p class="small">
          <b>기기에만 남는 것</b>: 글자 크게 설정, 가족 전화번호(이용자가 직접 적은 이름·번호), 일정 수첩에 적은 글·날짜·시간과 마침 표시한 날짜, 퀴즈 점수.
          모두 이 화면에서 직접 지울 수 있습니다. 사기 감별에 붙여넣은 글과 검색어는 저장하지 않으며 화면을 닫으면 사라집니다.
        </p>
        <p class="small">
          <b>말씀 찾기</b>: 앱은 음성을 녹음·보관하지 않습니다. 휴대폰 브라우저·운영체제가 제공하는 음성 인식 기능을 쓰며, 그 과정은 그 회사의
          약관을 따릅니다. 이 화면(미니앱)에서는 마이크를 쓰지 않고, 말씀 찾기는 웹앱·설치앱에서 동작합니다.
          <b>읽어 주기</b>는 앱에 들어 있는 성우 음성 파일과 기기의 음성 합성 기능을 씁니다. 적은 내용을 밖으로 보내지 않습니다.
        </p>
        <p class="small">
          <b>외부 링크</b>: 정부24·코레일 같은 공식 누리집으로 이동하는 링크는 그 누리집의 방침이 적용됩니다.
          앱은 개인정보를 제3자에게 제공·위탁하지 않으며, 만 14세 미만 아동의 개인정보를 수집하지 않습니다.
          문의: 이기복 · leki975988@gmail.com · kiboklee.github.io
        </p>
      </details>
      <p class="tiny" style="margin-top:.6rem">시행일 2026년 12월 14일 · © 2026 이기복 · 손길콜 AI</p>
    </div>
"""


def must(cond, message):
    if not cond:
        print("중단: " + message, file=sys.stderr)
        sys.exit(1)


def build():
    src = (HERE / "index.html").read_text(encoding="utf-8")
    must(TITLE_WEB in src, "index.html에서 웹앱 제목을 찾지 못했습니다.")
    must('<body>' in src, "index.html에서 <body>를 찾지 못했습니다.")
    must('</header>' in src, "index.html에서 </header>를 찾지 못했습니다.")
    must('</main>' in src, "index.html에서 </main>을 찾지 못했습니다.")
    must('<nav class="tabbar"' in src, "index.html에서 아래 탭 바를 찾지 못했습니다.")

    out = src.replace(TITLE_WEB, TITLE_MINI)
    out = out.replace('<link rel="canonical" href="https://kiboklee.github.io/songilcall-ai/">\n', "")
    out = out.replace('<link rel="manifest" href="./manifest.webmanifest">\n', "")
    out = out.replace("<body>", '<body class="miniapp">')
    out = out.replace("</header>", "</header>\n\n" + SEGBAR, 1)
    out, n = re.subn(r'\n<nav class="tabbar".*?</nav>\n', "\n", out, flags=re.S)
    must(n == 1, "아래 탭 바를 지우지 못했습니다.")
    must('href="./privacy.html"' in out, "약관 링크를 찾지 못했습니다.")
    out = out.replace('href="./privacy.html"', 'href="#legal"')
    out = out.replace('href="./terms.html"', 'href="#legal"')
    tail = "  </section>\n\n</main>"
    must(tail in out, "안내 구역의 끝을 찾지 못했습니다(약관 고지를 넣을 곳).")
    out = out.replace(tail, LEGAL + "\n  </section>\n\n</main>", 1)

    # 미니앱은 파일을 통째로 바꾸므로 ?v= 를 붙이지 않습니다(주소 해석 위험을 없앱니다).
    out = re.sub(r'(\./assets/[^"\']+?)\?v=[0-9a-z]+', r'\1', out)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "index.html").write_text(out, encoding="utf-8")

    # 같은 파일을 그대로 쓰는 자원들
    for name in ("assets", "icons"):
        dst = OUT / name
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(HERE / name, dst)
    for name in ("icon.svg",):
        shutil.copy2(HERE / name, OUT / name)

    print("만들었습니다:", OUT / "index.html")
    print("복사했습니다:", ", ".join(["assets/", "icons/", "icon.svg"]))


if __name__ == "__main__":
    build()
