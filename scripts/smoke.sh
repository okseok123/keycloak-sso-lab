#!/usr/bin/env bash
# 기동 후 기본 동작 점검 (curl)
set -u
cd "$(dirname "$0")/.."
echo "== containers =="; docker compose ps --format '{{.Name}} {{.Status}}'
echo "== service logs =="; docker compose logs --no-color --tail 5 service-a service-b
echo "== discovery (public) =="
curl -s http://sso.localhost:8080/realms/sso-lab/.well-known/openid-configuration | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["issuer"]);print(d["authorization_endpoint"]);print(d["token_endpoint"])'
echo "== discovery (internal, from service-a container) =="
docker compose exec -T service-a node -e 'fetch("http://keycloak:8080/realms/sso-lab/.well-known/openid-configuration").then(r=>r.json()).then(d=>console.log(d.issuer, d.token_endpoint, d.jwks_uri))'
echo "== A / B landing =="
curl -s -o /dev/null -w 'A / -> %{http_code}\n' http://app-a.localhost:3001/
curl -s -o /dev/null -w 'B / -> %{http_code}\n' http://app-b.localhost:3002/
curl -s -o /dev/null -w 'A /dashboard -> %{http_code} %{redirect_url}\n' http://app-a.localhost:3001/dashboard
curl -s -o /dev/null -w 'A /login -> %{http_code} %{redirect_url}\n' http://app-a.localhost:3001/login
