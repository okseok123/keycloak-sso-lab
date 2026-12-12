# Playwright 공식 이미지 + 한글 폰트 (캡처 화면의 한글 깨짐 방지)
FROM mcr.microsoft.com/playwright:v1.65.2-noble
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-noto-cjk fonts-nanum \
 && rm -rf /var/lib/apt/lists/* && fc-cache -f
