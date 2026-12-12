#!/usr/bin/env bash
# 발표자료(PPTX) 생성 + 검증 + 슬라이드 이미지 렌더링 (QA)
#   SKILL_DIR : 테마 적용(scripts/apply_theme.js)·검증(scripts/office/validate.py) 도구 경로
#   사전 준비 : docker build -t sso-office:latest presentation
set -euo pipefail
cd "$(dirname "$0")/.."
SKILL_DIR="${SKILL_DIR:?SKILL_DIR 환경변수가 필요합니다}"
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
  -e SKILL_DIR=/skill -e NODE_PATH=/work/presentation/node_modules -e REPO_URL="${REPO_URL:-}" \
  -v "$PWD:/work" -v "$SKILL_DIR:/skill:ro" -w /work/presentation sso-office:latest bash -c '
    set -e
    [ -d node_modules ] || npm install --no-audit --no-fund --loglevel=error
    node build-deck.js
    python3 /skill/scripts/office/validate.py Keycloak_SSO_실습_발표자료.pptx
    rm -rf qa && mkdir -p qa
    cp Keycloak_SSO_실습_발표자료.pptx qa/deck.pptx
    cd qa && soffice --headless --convert-to pdf deck.pptx >/dev/null 2>&1
    pdftoppm -jpeg -r 80 deck.pdf slide
    ls -1 | head -30
  '
