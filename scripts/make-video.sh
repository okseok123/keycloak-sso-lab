#!/usr/bin/env bash
# 발표 영상 자동 제작
#   1) video/record.mjs  : 가상 디스플레이에 실제 Chromium 창을 띄워 SSO 시나리오를 시연하며 화면 녹화
#   2) video/compose.mjs : 발표자료 슬라이드 + 시연 녹화 + 한글 자막 → video/output/*.mp4, *.srt
# 옵션
#   --fresh        : 스택을 초기화(볼륨 삭제)한 뒤 깨끗한 상태에서 녹화
#   --compose-only : 녹화는 건너뛰고 합성만 다시 실행
# 사전 준비: scripts/build-deck.sh 로 presentation/qa/deck.pdf 를 만들어 둘 것
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-}"
if [[ "$MODE" == "--fresh" ]]; then
  docker compose down -v
  docker compose up -d --build --wait
fi
docker build -q -t sso-capture:latest capture >/dev/null
docker build -q --build-arg BASE=sso-capture:latest -t sso-video:latest video >/dev/null
STEP='node record.mjs && node compose.mjs'
[[ "$MODE" == "--compose-only" ]] && STEP='node compose.mjs'
docker run --rm --network host --ipc host --shm-size=1g \
  -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
  -v "$PWD:/work" -w /work/video sso-video:latest bash -c "
    set -e
    npm install --no-audit --no-fund --loglevel=error
    Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp >/dev/null 2>&1 &
    export DISPLAY=:99
    sleep 1
    $STEP"
