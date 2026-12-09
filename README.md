# Linux desktop server

A browser-accessible Linux desktop server: **Ubuntu 24.04 LTS + XFCE + Firefox**,
with **multiple accounts**, each signed in to its own desktop at the same time.

Apache Guacamole is the front door — it handles the login page, the account list
and the session streaming — so the whole thing runs on a single HTTP port and
works from anywhere, including behind an HTTP proxy.

## Quick start

```sh
docker compose -f docker-compose.base44.yml up -d --build
```

Then open <http://localhost:3000>.

| Account | Password | Desktop |
| --- | --- | --- |
| `alice` | `changeme` | its own X session |
| `bob` | `changeme2` | its own X session |
| `guacadmin` | `guacadmin` | Guacamole administrator |

Change all of these before exposing the port to anyone else.

## Accounts

Accounts live in `users.conf`, one `username:password` per line. Each one gets:

- a real Linux account inside the desktop container (own home, own XFCE session),
- an X display (`:10`, `:11`, ...) and an x11vnc server (`5900`, `5901`, ...),
- a Guacamole account that can only see its own desktop.

To add or change accounts, edit `users.conf` and re-run:

```sh
docker compose -f docker-compose.base44.yml up -d --force-recreate desktop
docker compose -f docker-compose.base44.yml run --rm seed
```

`DESKTOP_USERS="carol:secret,dave:secret"` in the environment overrides
`users.conf` entirely, which is handy when the file should not hold passwords.

## How it works

| Service | Role |
| --- | --- |
| `portal` | Guacamole web application (served at `/`), accounts in PostgreSQL |
| `guacd` | protocol bridge: Guacamole ⇄ VNC |
| `desktop` | Ubuntu 24.04, one Xvfb + XFCE + x11vnc per account |
| `db` | PostgreSQL: accounts, permissions, connections |
| `schema` | one-shot, writes Guacamole's SQL schema into a volume |
| `seed` | one-shot, creates accounts and connections through the Guacamole API |

Each viewer's screen travels over Guacamole's own WebSocket, so only port 3000
has to be reachable — no UDP, no TURN server, no per-user port.

## Notes

- **Linux Mint** is built on this same Ubuntu 24.04 base, so this is essentially
  Mint's desktop without its extra theming.
- **Windows / Tiny11** is not included: it cannot be redistributed as a container
  image, and it needs a licensed base image and much more RAM and disk.
- Sessions are VNC-backed and shared-safe (`-shared`), so one account can be
  opened from more than one browser tab.
- Give the `desktop` service more memory in the compose file if you plan to run
  many accounts with heavy applications.

## Files

- `Dockerfile` — Ubuntu 24.04 + XFCE + Firefox + Xvfb/x11vnc.
- `Dockerfile.portal` — Guacamole with the PostgreSQL authentication extension.
- `scripts/entrypoint.sh` — starts one X session and VNC endpoint per account.
- `seed.mjs` — creates the Guacamole accounts and connections.
- `db-init.sh` — applies Guacamole's schema on first boot.
- `users.conf` — the account list.
- `docker-compose.base44.yml` — the whole stack.
- `desktop.ipynb` — the original manual Xvfb/x11vnc/noVNC recipe, kept for
  reference.
