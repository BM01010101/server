# Linux Desktop (Selkies)

A full Linux desktop — Debian 12, XFCE4, Firefox — running in a container and
streamed to any browser by [Selkies](https://github.com/selkies-project/selkies),
with a stream tuned for low latency and high frame rate.

This replaces the manual `desktop.ipynb` recipe (Xvfb + x11vnc + noVNC): Selkies
brings its own Xvfb, D-Bus and audio server, encodes the screen as H.264 over a
single WebSocket port, and ships the web client itself.

## Run

```sh
docker compose -f docker-compose.base44.yml up -d --build
```

Open <http://localhost:3000>. The desktop starts at 1920x1080 and resizes to the
browser window.

## Performance

Everything is tuned from the service `environment:` in
`docker-compose.base44.yml`; `scripts/entrypoint.sh` only starts the session.

| Setting | Value | Why |
| --- | --- | --- |
| `SELKIES_FRAMERATE` | `60` | Smooth pointer/window movement instead of 30 fps |
| `SELKIES_VIDEO_BITRATE` | `12000` | 12 Mbps keeps 1080p60 text sharp |
| `SELKIES_VIDEO_CRF` | `23` | Quality target when the client picks CRF mode |
| `SELKIES_CPU_ENCODE_THREADING` | `true` | Spreads each frame across cores for software x264 |
| `SELKIES_ENABLE_RESIZE` | `true` | Streams at the browser's own resolution |
| `SELKIES_CONGESTION_CONTROL` | `true` | Adapts the rate to the actual path |
| `shm_size` | `2gb` | Shared memory for compositor, encoder and browser |
| `SELKIES_MODE` | `webrtc` | WebRTC media over UDP: lowest latency, no head-of-line blocking |
| `SELKIES_WEBRTC_UDP_MUX_PORT` | `59000` | One forwarded UDP port carries every viewer's media |
| `SELKIES_ENABLE_DUAL_MODE` | `true` | Viewers can switch to WebSockets where UDP is blocked |

### WebRTC transport

WebRTC connects the browser straight to this container over UDP, so the host has
to forward one port: `59000/udp` (the compose file already publishes it). Where
the host sits behind NAT, STUN (`SELKIES_STUN_HOST`, Google's by default) finds
the public path; on a static 1:1 NAT set `SELKIES_WEBRTC_PUBLIC_IP` to the public
address.

Viewers whose network blocks UDP — or who reach the desktop through an HTTP
proxy, as in the Base44 preview — cannot open that path. The stream menu then
offers a switch to WebSockets, and the preview starts on WebSockets until a relay
is configured. Add one of these to make WebRTC work everywhere:

- **Cloudflare TURN** (free tier): create a TURN key in the Cloudflare dashboard
  and supply `SELKIES_CLOUDFLARE_TURN_TOKEN_ID` and
  `SELKIES_CLOUDFLARE_TURN_API_TOKEN`; `scripts/entrypoint.sh` enables the relay
  automatically.
- **Your own TURN server**: `SELKIES_TURN_HOST`, `SELKIES_TURN_PORT`,
  `SELKIES_TURN_USERNAME`, `SELKIES_TURN_PASSWORD` (or a shared secret).

### GPU encoding

Selkies picks a hardware encoder automatically when the container can see a GPU;
`SELKIES_ENCODER=h264enc` then uses NVENC or VA-API instead of software x264,
which is the single biggest win. Uncomment one line in the compose file:

```yaml
    # NVIDIA (host needs nvidia-container-toolkit):
    gpus: all
    # Intel / AMD VA-API:
    devices: ["/dev/dri"]
```

The rest of the tuning stays the same.

## Login

The preview serves the desktop without a login (`SELKIES_ENABLE_BASIC_AUTH=false`).
Before exposing the port anywhere else, turn it on and set a password:

```yaml
      SELKIES_ENABLE_BASIC_AUTH: "true"
      SELKIES_BASIC_AUTH_USER: "user"
      SELKIES_BASIC_AUTH_PASSWORD: "<pick one>"
```

## Layout

- `Dockerfile` — Debian + XFCE4 + Firefox + the Selkies release package.
- `scripts/entrypoint.sh` — starts `selkies session` on port 8080.
- `docker-compose.base44.yml` — publishes it on port 3000 with the stream tuning.
- `firefox/policies.json` — skips Firefox's first-run wizard.
- `desktop.ipynb` — the original manual Xvfb/x11vnc/noVNC recipe, kept for reference.
