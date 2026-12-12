# 발표자료 빌드/검수용 이미지: pptxgenjs(Node) + LibreOffice(렌더링 QA) + 한글 폰트
FROM node:20-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress fonts-noto-cjk fonts-nanum fonts-dejavu poppler-utils \
      python3-pip python3-pil python3-lxml fontconfig \
 && rm -rf /var/lib/apt/lists/* \
 && pip3 install --no-cache-dir --break-system-packages python-pptx defusedxml
# QA 렌더링에서 '맑은 고딕'을 Noto Sans CJK KR 로 대체
RUN mkdir -p /etc/fonts/conf.d && printf '%s\n' \
 '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>' \
 '<alias><family>맑은 고딕</family><prefer><family>Noto Sans CJK KR</family></prefer></alias>' \
 '<alias><family>Malgun Gothic</family><prefer><family>Noto Sans CJK KR</family></prefer></alias>' \
 '<alias><family>Consolas</family><prefer><family>DejaVu Sans Mono</family></prefer></alias>' \
 '</fontconfig>' > /etc/fonts/conf.d/99-malgun.conf && fc-cache -f
