# Linux desktop server

A browser-accessible desktop server: **Ubuntu 24.04 LTS + XFCE + Firefox**, with
**multiple accounts**, each signed in to its own desktop at the same time.

Every account gets **two desktops** — **Linux Mint** and **Tiny 11** — and a
secret boot menu in the top-right corner of the portal picks which one to open.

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
- two X displays (`:10`/`:20`, `:11`/`:21`, ...) and two x11vnc servers
  (`5900`/`5910`, `5901`/`5911`, ...) — one pair per OS flavour — plus a Selkies
  port per machine (`16100`, `16101`, ...),
- a Guacamole account that can only see its own two desktops — connections are
  global in Guacamole, so they are named `Linux Mint (alice)` / `Tiny 11 (alice)`
  and `seed.mjs` grants each account permission only for its own pair.

To add or change accounts, edit `users.conf` and re-run:

```sh
docker compose -f docker-compose.base44.yml up -d --force-recreate desktop
docker compose -f docker-compose.base44.yml run --rm seed
```

`DESKTOP_USERS="carol:secret,dave:secret"` in the environment overrides
`users.conf` entirely, which is handy when the file should not hold passwords.

## Boot menu

A small power button in the top-right corner of every portal page (login screen
included) opens the boot menu:

| Choice | Desktop |
| --- | --- |
| **Linux Mint** | green Mint-flavoured XFCE session, VNC `5900` + account index |
| **Tiny 11** | dark Windows 11-styled XFCE session, VNC `5910` + account index |

Picking one opens that account's matching Guacamole connection directly, so you
land in the chosen desktop instead of the connection list. Choosing while signed
out waits for the sign-in, then boots.

Both are XFCE sessions on the same Ubuntu 24.04 base with different wallpaper,
GTK theme and panel colour. **Tiny 11 is a Windows 11 look-alike, not a real
Windows install** — Windows cannot be redistributed as a container image and
needs a licensed base image plus a lot more RAM and disk.

`portal/os-menu.js` is the overlay and `scripts/desktop-theme.sh` styles each
session. The portal entrypoint repackages `guacamole.war` with the overlay on
every start, so editing `portal/os-menu.js` needs a portal restart, not a build.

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

## Low latency

Beside Guacamole, every machine also runs **Selkies** on its own port, starting
at `16100`: Mint then Tiny 11 for each account, so `16100`/`16101` are the first
account's two desktops and `16102`/`16103` the next one's. Selkies attaches to
the same Xvfb display and x11vnc session, so both protocols can show a desktop at
once.

The **Low latency** pill in the bottom-left corner of the portal lists the
machines and opens the matching port in a new tab. Sign in as `desktop` with
that machine's password. It streams H.264 over the default WebSocket transport —
one TCP port, no UDP or TURN — so it works through the same HTTP proxy as the
portal, and the framebuffer stays at the display's own 1600×900 rather than
resizing per browser.

`selkies --help` in the `desktop` container lists the tuning flags
(`--encoder`, `--framerate`, `--video-crf`).

## Notes

- **Linux Mint** is built on this same Ubuntu 24.04 base, so the Mint desktop is
  Mint's own desktop without its extra theming.
- **Tiny 11** is a Windows 11 *style* (wallpaper, dark GTK theme, dark panel) on
  top of the same Linux session, not a Windows installation.
- Sessions are VNC-backed and shared-safe (`-shared`), so one account can be
  opened from more than one browser tab.
- Give the `desktop` service more memory in the compose file if you plan to run
  many accounts with heavy applications.

## Files

- `Dockerfile` — Ubuntu 24.04 + XFCE + Firefox + Xvfb/x11vnc.
- `Dockerfile.portal` — Guacamole with the PostgreSQL authentication extension.
- `scripts/entrypoint.sh` — starts two X sessions and VNC endpoints per account.
- `scripts/desktop-theme.sh` — applies the Mint or Tiny 11 look to a session.
- `portal/os-menu.js` — the secret boot menu injected into the portal.
- `portal/selkies-launcher.js` — the low-latency pill injected into the portal.
- `portal/portal-entrypoint.sh` — injects the overlay, then starts Guacamole.
- `assets/wallpapers/` — the two desktop wallpapers.
- `seed.mjs` — creates the Guacamole accounts and connections.
- `db-init.sh` — applies Guacamole's schema on first boot.
- `users.conf` — the account list.
- `docker-compose.base44.yml` — the whole stack.
- `desktop.ipynb` — the original manual Xvfb/x11vnc/noVNC recipe, kept for
  reference.
