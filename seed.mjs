// Registers each account in Guacamole with its own desktop connection.
// Passwords are handed to Guacamole itself, so its own hashing applies.
// Re-running updates existing accounts to match the account list.
import { readFileSync } from 'node:fs';

const PORTAL = process.env.PORTAL_URL ?? 'http://portal:8080';
const ADMIN_USER = process.env.GUAC_ADMIN_USER ?? 'guacadmin';
const ADMIN_PASS = process.env.GUAC_ADMIN_PASSWORD ?? 'guacadmin';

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
const existingConnections = (await api(`${ds}/connections`, { token })).data;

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

    const connectionName = user;
    const parameters = {
        hostname: 'desktop',
        port: String(5900 + index),
        password: pass,
        'color-depth': '24',
    };

    let connectionId = Object.entries(existingConnections).find(([, c]) => c.name === connectionName)?.[0];
    if (connectionId) {
        await api(`${ds}/connections/${connectionId}`, {
            method: 'PUT',
            token,
            body: {
                parentIdentifier: 'ROOT',
                name: connectionName,
                protocol: 'vnc',
                parameters,
                attributes: existingConnections[connectionId].attributes ?? {},
            },
        });
    } else {
        const created = await api(`${ds}/connections`, {
            method: 'POST',
            token,
            body: { parentIdentifier: 'ROOT', name: connectionName, protocol: 'vnc', parameters, attributes: {} },
        });
        connectionId = created.data.identifier;
        existingConnections[connectionId] = created.data;
    }

    await api(`${ds}/users/${encodeURIComponent(user)}/permissions`, {
        method: 'PATCH',
        token,
        body: [{ op: 'add', path: `/connectionPermissions/${connectionId}`, value: 'READ' }],
    }).catch((error) => {
        if (!/already exists|Conflict/i.test(error.message)) throw error;
    });

    console.log(`account ready: ${user} -> desktop:${5900 + index}`);
    index += 1;
}

console.log(`seeded ${index} account(s)`);
