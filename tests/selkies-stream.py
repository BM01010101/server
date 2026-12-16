#!/usr/bin/env python3
"""Ask one Selkies machine for video and report whether H.264 actually arrives.

    tests/selkies-stream.py 16100 desktop changeme

Connects to the machine's streaming WebSocket with HTTP basic authentication,
sends START_VIDEO the way the browser client does, and counts the H.264 NAL
start codes in the reply. Only the standard library is used, so it runs inside
the desktop container or anywhere else with python3.

Exit status: 0 when the upgrade succeeds and video arrives, 1 otherwise.
"""

import base64
import os
import socket
import struct
import sys
import time

WINDOW = 6  # seconds of video to collect


def masked_text_frame(payload):
    """One masked, unfragmented text frame — clients must mask, servers must not."""
    mask = os.urandom(4)
    masked = bytes(byte ^ mask[i % 4] for i, byte in enumerate(payload))
    length = len(payload)
    if length < 126:
        header = bytes([0x81, 0x80 | length])
    elif length < 65536:
        header = bytes([0x81, 0x80 | 126]) + struct.pack(">H", length)
    else:
        header = bytes([0x81, 0x80 | 127]) + struct.pack(">Q", length)
    return header + mask + masked


def main():
    if len(sys.argv) < 2:
        print("usage: selkies-stream.py <port> [user] [password]", file=sys.stderr)
        return 2

    port = int(sys.argv[1])
    user = sys.argv[2] if len(sys.argv) > 2 else "desktop"
    password = sys.argv[3] if len(sys.argv) > 3 else ""
    host = os.environ.get("SELKIES_HOST", "127.0.0.1")
    origin = os.environ.get("SELKIES_ORIGIN", "http://%s:%d" % (host, port))

    key = base64.b64encode(os.urandom(16)).decode()
    credentials = base64.b64encode(("%s:%s" % (user, password)).encode()).decode()
    request = (
        "GET /api/websockets HTTP/1.1\r\n"
        "Host: %s:%d\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        "Sec-WebSocket-Key: %s\r\n"
        "Sec-WebSocket-Version: 13\r\n"
        "Origin: %s\r\n"
        "Authorization: Basic %s\r\n"
        "\r\n"
    ) % (host, port, key, origin, credentials)

    connection = socket.create_connection((host, port), timeout=5)
    connection.sendall(request.encode())

    response = b""
    while b"\r\n\r\n" not in response:
        chunk = connection.recv(4096)
        if not chunk:
            break
        response += chunk
    head, _, rest = response.partition(b"\r\n\r\n")
    status = head.split(b"\r\n")[0].decode(errors="replace")
    if "101" not in status:
        print("%d: %s" % (port, status))
        return 1

    connection.sendall(masked_text_frame(b'SETTINGS,{"keyboardLayout":"us"}'))
    connection.sendall(masked_text_frame(b"START_VIDEO"))

    video = bytearray(rest)
    connection.settimeout(1)
    deadline = time.time() + WINDOW
    while time.time() < deadline:
        try:
            chunk = connection.recv(65536)
        except socket.timeout:
            continue
        if not chunk:
            break
        video += chunk
    connection.close()

    # An H.264 access unit starts with a 3- or 4-byte start code.
    units = video.count(b"\x00\x00\x00\x01") + video.count(b"\x00\x00\x01")
    print(
        "%d: %s, %d bytes, %d H.264 start code(s) in %ds"
        % (port, status.split(" ", 1)[-1], len(video), units, WINDOW)
    )
    return 0 if units else 1


if __name__ == "__main__":
    sys.exit(main())
