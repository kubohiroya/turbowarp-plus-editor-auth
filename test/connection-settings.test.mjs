import assert from 'node:assert/strict';
import test from 'node:test';
import {createGitConnectionSettings} from '../dist/index.js';

const remote = 'https://github.com/owner/repo.git';
const state = 's'.repeat(43);
const ticket = state + '.' + 't'.repeat(43);
const authorizationUrl = 'https://github.com/login/oauth/authorize?state=' + state;

function desktopSession() {
    return {
        connection: {mode: 'desktop', proxyOrigin: 'http://127.0.0.1:4567'},
        account: {login: 'octocat'},
        bearer: 'd'.repeat(43),
        expiresAt: Date.now() + 60_000
    };
}

function desktopPreload() {
    const calls = [];
    return {
        calls,
        async begin() {
            return {userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 60_000};
        },
        async finish() {},
        async authorizeRepository(...args) {
            calls.push(args);
            return desktopSession();
        },
        async getSession() {
            return desktopSession();
        },
        async disconnect() {}
    };
}

test('passes the review grant to Desktop and exposes it in the view', async () => {
    const desktop = desktopPreload();
    const settings = createGitConnectionSettings({desktop});
    await settings.select('desktop');
    await settings.connect(remote, false, true);
    await new Promise(resolve => setTimeout(resolve));
    await settings.refresh();
    assert.deepEqual(desktop.calls, [[remote, false, true]]);
    assert.equal(settings.getView().review, true);
    assert.equal(settings.getView().state.status, 'connected');
    assert.ok(await settings.getSession(remote, false, true));
    assert.equal(await settings.getSession(remote, true, true), null);
});

test('keeps the Desktop call unchanged without review and refuses a review session', async () => {
    const desktop = desktopPreload();
    const settings = createGitConnectionSettings({desktop});
    await settings.select('desktop');
    await settings.connect(remote, true);
    await new Promise(resolve => setTimeout(resolve));
    await settings.refresh();
    assert.deepEqual(desktop.calls, [[remote, true]]);
    assert.equal(settings.getView().review, false);
    assert.ok(await settings.getSession(remote, true));
    assert.equal(await settings.getSession(remote, false, true), null);
});

test('sends the review grant to the Cloudflare BFF', async () => {
    const requests = [];
    const settings = createGitConnectionSettings({cloudflare: {
        bffOrigin: 'https://auth.example', proxyOrigin: 'https://git.example',
        fetch: async (url, init) => {
            requests.push({url, init});
            return Response.json({ticket, authorizationUrl});
        }
    }});
    await settings.select('cloudflare');
    await settings.connect(remote, false, true);
    assert.deepEqual(JSON.parse(requests[0].init.body), {remote, write: false, review: true});
    assert.equal(settings.getView().review, true);
    assert.equal(settings.getView().authorization.url, authorizationUrl);
});

test('sign-out bypasses a stuck Desktop command and invalidates commands already queued behind it',async()=>{
    const desktop=desktopPreload();let release,entered;let stopped=false;
    const started=new Promise(resolve=>{entered=resolve;}),held=new Promise(resolve=>{release=resolve;});
    desktop.begin=async()=>{entered();await held;return {userCode:'ABCD-EFGH',verificationUri:'https://github.com/login/device',expiresAt:Date.now()+60000};};
    desktop.disconnect=async()=>{stopped=true;};
    const settings=createGitConnectionSettings({desktop});await settings.select('desktop');
    const connecting=settings.connect(remote);await started;
    const queued=settings.connect(remote);const rejected=assert.rejects(queued,/SESSION_REQUIRED/);
    await settings.disconnect();assert.equal(stopped,true);assert.equal(settings.getView().state.status,'disconnected');
    assert.equal(await settings.getSession(remote),null);
    release();await connecting;await rejected;await settings.refresh();
    assert.equal(settings.getView().state.status,'disconnected');assert.deepEqual(desktop.calls,[]);
});

test('moves a connection to the renamed remote without a new login', async () => {
    const desktop = desktopPreload();
    const settings = createGitConnectionSettings({desktop});
    await settings.select('desktop');
    await settings.connect(remote, true, false, {method: 'github-app'});
    await settings.refresh();
    assert.equal(settings.getView().state.status, 'connected');
    const renamed = 'https://github.com/owner/renamed.git';
    assert.equal(await settings.renameRemote('https://github.com/owner/other.git', renamed), false);
    assert.ok(await settings.getSession(remote, true));
    assert.equal(await settings.renameRemote('https://github.com/Owner/Repo', renamed), true);
    assert.equal(await settings.getSession(remote, true), null);
    assert.ok(await settings.getSession(renamed, true));
    assert.equal(desktop.calls.length, 1);
    await assert.rejects(settings.renameRemote(renamed, 'https://example.test/x.git'), /INVALID_REMOTE/u);
});

test('the grant to write Issues is asked for, shown and required on its own', async () => {
    const calls = [];
    const session = {connection: {mode: 'desktop', proxyOrigin: 'http://127.0.0.1:45000'}, account: {login: 'octocat', id: 7},
        bearer: 'a'.repeat(43), expiresAt: Date.now() + 60_000};
    const settings = createGitConnectionSettings({desktop: {
        async begin() {return {userCode: 'ABCD-EFGH', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 60_000};},
        async finish() {}, async authorizeRepository(...args) {calls.push(args); return session;},
        async getSession() {return session;}, async disconnect() {}
    }});
    const target = 'https://github.com/owner/repo.git';
    await settings.select('desktop');
    for (const issues of [true, false]) {
        await settings.connect(target, false, false, undefined, issues);
        await new Promise(resolve => setTimeout(resolve));
        await settings.refresh();
        assert.equal(settings.getView().issues, issues);
        assert.equal(await settings.getSession(target, false, false, true), issues ? session : null);
        assert.equal(await settings.getSession(target), session);
    }
    assert.deepEqual(calls, [[target, false, false, true], [target, false]]);
});
