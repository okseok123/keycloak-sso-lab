# 발표 영상 녹화·합성용 이미지
#  - Playwright(Chromium) 를 가상 디스플레이(Xvfb)에서 "화면이 보이는" 모드로 실행
#  - xdotool 로 실제 마우스 포인터를 움직여 클릭 (녹화 화면에 커서·hover 가 그대로 보이도록)
#  - ffmpeg 로 화면 녹화(x11grab), 슬라이드 클립 생성, 자막(ASS) 입히기
#  - poppler-utils(pdftoppm) 로 발표자료 PDF → 슬라이드 이미지
ARG BASE=mcr.microsoft.com/playwright:v1.65.2-noble
FROM ${BASE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-noto-cjk fonts-nanum ffmpeg xvfb xdotool poppler-utils \
 && rm -rf /var/lib/apt/lists/* && fc-cache -f
