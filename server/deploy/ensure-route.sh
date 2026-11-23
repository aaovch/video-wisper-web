#!/bin/sh
set -eu
proxy=noname-club-pilot-proxy-1
network=hema-archive-web
# The club installer may recreate its gateway. Reattach only our private network.
if ! docker network inspect "$network" --format '{{range .Containers}}{{println .Name}}{{end}}' | grep -Fxq "$proxy"; then
  docker network connect "$network" "$proxy"
fi
# Only restore the archive vhosts if the running gateway no longer has our backend.
config=$(docker exec "$proxy" wget -qO- http://127.0.0.1:2019/config/)
if printf '%s' "$config" | grep -Fq 'hema-archive:4186'; then exit 0; fi
candidate=$(mktemp)
trap 'rm -f "$candidate"' EXIT
docker exec "$proxy" cat /etc/caddy/Caddyfile > "$candidate"
if ! grep -Fq 'hema-archive:4186' "$candidate"; then
  cat /opt/hema-archive/Caddyfile.archive >> "$candidate"
fi
docker cp "$candidate" "$proxy:/tmp/Caddyfile.hema"
docker exec "$proxy" caddy validate --config /tmp/Caddyfile.hema --adapter caddyfile
docker exec "$proxy" caddy reload --config /tmp/Caddyfile.hema --adapter caddyfile
