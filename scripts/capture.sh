#!/usr/bin/env bash
# Playwright 컨테이너(호스트 네트워크)에서 SSO 시나리오 자동 실행 + 캡처
#   --fresh : 스택을 초기화(볼륨 삭제)한 뒤 깨끗한 상태에서 캡처
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" == "--fresh" ]]; then
  docker compose down -v
  docker compose up -d --build --wait
fi
docker build -q -t sso-capture:latest capture >/dev/null
docker run --rm --network host --ipc host \
  -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
  -v "$PWD:/work" -w /work/capture \
  sso-capture:latest \
  bash -c "npm install --no-audit --no-fund --loglevel=error && node capture.mjs"
