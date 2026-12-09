// Registers each account in Guacamole with one connection per operating-system
// flavour, so the boot menu can drop a signed-in account straight into the
// desktop it picked. Passwords are handed to Guacamole itself, so its own
// hashing applies. Re-running updates existing accounts to match the account
// list.
import { readFileSync } from 'node:fs';

const PORTAL = process.env.PORTAL_URL ?? 'http://portal:8080';
const ADMIN_USER = process.env.GUAC_ADMIN_USER ?? 'guacadmin';
const ADMIN_PASS = process.env.GUAC_ADMIN_PASSWORD ?? 'guacadmin';

// VNC ports match scripts/entrypoint.sh: Mint on 5900+, Tiny 11 on 5910+.
const FLAVOURS = [
    { name: 'Linux Mint', port: (index) => 5900 + index },
    { name: 'Tiny 11', port: (index) => 5910 + index },
];

const users = (process.env.DESKTOP_USERS ?? readFileSync('/etc/desktop/users.conf', 'utf8'))
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
    .join(',')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
        const at = entry.indexOf(':');
        return { user: entry.slice(0, at), pass: entry.slice(at + 1) };
    });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, { method = 'GET', token, body } = {}) {
    const url = `${PORTAL}${path}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok && res.status !== 404) {
        throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
    }
    return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function login() {
    for (let attempt = 1; attempt <= 60; attempt++) {
        try {
            const res = await fetch(`${PORTAL}/api/tokens`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ username: ADMIN_USER, password: ADMIN_PASS }),
            });
            if (res.ok) return (await res.json()).authToken;
        } catch {
            /* portal not up yet */
        }
        await sleep(2000);
    }
    throw new Error('could not sign in to Guacamole as the administrator');
}

const emptyAttributes = {
    disabled: '',
    expired: '',
    'access-window-start': '',
    'access-window-end': '',
    'valid-from': '',
    'valid-until': '',
    timezone: null,
    'guac-full-name': '',
    'guac-email-address': null,
    'guac-organization': null,
    'guac-organizational-role': null,
};

const token = await login();
const ds = '/api/session/data/postgresql';
const existingUsers = (await api(`${ds}/users`, { token })).data;
const connections = (await api(`${ds}/connections`, { token })).data;

let index = 0;
for (const { user, pass } of users) {
    if (existingUsers[user]) {
        const current = (await api(`${ds}/users/${encodeURIComponent(user)}`, { token })).data;
        await api(`${ds}/users/${encodeURIComponent(user)}`, {
            method: 'PUT',
            token,
            body: { username: user, password: pass, attributes: current.attributes ?? emptyAttributes },
        });
    } else {
        await api(`${ds}/users`, {
            method: 'POST',
            token,
            body: { username: user, password: pass, attributes: emptyAttributes },
        });
    }

    for (const flavour of FLAVOURS) {
        const parameters = {
            hostname: 'desktop',
            port: String(flavour.port(index)),
            password: pass,
            'color-depth': '24',
        };

        // Connections are global in Guacamole, so the account name is part of
        // the connection name; every account only has permission for its own.
        const connectionName = `${flavour.name} (${user})`;
        const existing = Object.entries(connections).find(([, c]) => c.name === connectionName);

        let connectionId;
        if (existing) {
            [connectionId] = existing;
            await api(`${ds}/connections/${connectionId}`, {
                method: 'PUT',
                token,
                body: {
                    parentIdentifier: 'ROOT',
                    name: connectionName,
                    protocol: 'vnc',
                    parameters,
                    attributes: connections[connectionId].attributes ?? {},
                },
            });
        } else {
            const created = await api(`${ds}/connections`, {
                method: 'POST',
                token,
                body: {
                    parentIdentifier: 'ROOT',
                    name: connectionName,
                    protocol: 'vnc',
                    parameters,
                    attributes: {},
                },
            });
            connectionId = created.data.identifier;
            connections[connectionId] = created.data;
        }

        await api(`${ds}/users/${encodeURIComponent(user)}/permissions`, {
            method: 'PATCH',
            token,
            body: [{ op: 'add', path: `/connectionPermissions/${connectionId}`, value: 'READ' }],
        }).catch((error) => {
            if (!/already exists|Conflict/i.test(error.message)) throw error;
        });

        console.log(`account ready: ${user} -> ${flavour.name} on desktop:${flavour.port(index)}`);
    }

    index += 1;
}

// Clear out connections from earlier layouts: the single connection named after
// the account, and the un-scoped "Linux Mint"/"Tiny 11" names.
const expected = new Set(
    users.flatMap(({ user }) => FLAVOURS.map((flavour) => `${flavour.name} (${user})`))
);
const legacyNames = new Set(users.map(({ user }) => user));
for (const [id, connection] of Object.entries(connections)) {
    const name = String(connection.name || '');
    const managed = legacyNames.has(name) || /^(?:Linux Mint|Tiny 11)(?: \(.*\))?$/.test(name);
    if (managed && !expected.has(name)) {
        await api(`${ds}/connections/${id}`, { method: 'DELETE', token });
        console.log(`removed stale connection: ${name}`);
    }
}

console.log(`seeded ${index} account(s) with ${FLAVOURS.length} desktops each`);
