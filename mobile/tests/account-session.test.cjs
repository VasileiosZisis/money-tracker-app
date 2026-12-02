const assert = require("node:assert/strict");
const { test } = require("node:test");

const now = Date.parse("2026-01-01T10:00:00Z");
const time = (offset) => new Date(now + offset).toISOString();
const profile = (currency, timeZone = "Europe/Nicosia") => ({
  currency, timeZone, hasCompletedSetup: true, setupStatus: timeZone ? "COMPLETE" : "TIME_ZONE_REQUIRED",
  localDate: timeZone ? "2026-01-01" : null, currentMonth: timeZone ? "2026-01" : null,
});
const tokens = (label) => ({
  accessToken: "ma1." + label.repeat(42) + "A",
  accessTokenExpiresAt: time(15 * 60_000),
  refreshToken: "mr1." + label.repeat(42) + "A",
  refreshTokenExpiresAt: time(86_400_000),
});

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function fixture(t, saved = null, overrides = {}) {
  const { AccountApiError } = await import("../src/auth/account-api.ts");
  const { createAccountSession } = await import("../src/auth/account-session.ts");
  let clock = now;
  const storage = {
    read: t.mock.fn(async () => saved),
    write: t.mock.fn(async (value) => { saved = value; }),
    clear: t.mock.fn(async () => { saved = null; }),
  };
  const api = {
    challenge: t.mock.fn(async () => ({ nonce: "server-nonce", challengeId: "challenge", expiresAt: time(300_000) })),
    exchange: t.mock.fn(async () => tokens("a")),
    refresh: t.mock.fn(async () => tokens("b")),
    me: t.mock.fn(async () => profile("EUR")),
    logout: t.mock.fn(async () => {}),
  };
  Object.assign(api, overrides.api);
  Object.assign(storage, overrides.storage);
  const google = t.mock.fn(async () => ({ status: "token", idToken: "fixture-google-token" }));
  const session = createAccountSession(api, storage, google, () => clock);
  return {
    api, storage, google, session, AccountApiError,
    saved: () => saved, advance: (delta) => { clock += delta; },
  };
}

test("cold start shares one refresh, writes before exposing the session, and reads /me again after browser setup",
  async (t) => {
    const entered = deferred();
    const allowWrite = deferred();
    let activeProfile = profile("GBP", null);
    const { session, api } = await fixture(t, tokens("a").refreshToken, {
      storage: { write: async () => { entered.resolve(); await allowWrite.promise; } },
      api: { me: t.mock.fn(async () => activeProfile) },
    });
    const boot = session.start();
    await entered.promise;
    const concurrent = session.revalidate();
    assert.equal(api.refresh.mock.callCount(), 1);
    assert.equal(api.me.mock.callCount(), 0);
    assert.equal(session.getSnapshot().account, null);
    allowWrite.resolve();
    await Promise.all([boot, concurrent]);
    assert.equal(session.getSnapshot().account.setupStatus, "TIME_ZONE_REQUIRED");
    activeProfile = profile("GBP");
    await session.revalidate();
    assert.deepEqual(session.getSnapshot().account, activeProfile);
  });

test("pending logout clears the screen immediately and an old response cannot appear after switching accounts", async (t) => {
  const entered = deferred();
  const late = deferred();
  let callCount = 0;
  const mockRead = t.mock.fn(async () => {
    callCount++;
    if (callCount === 1) return profile("EUR");
    if (callCount === 2) { entered.resolve(); return late.promise; }
    return profile("JPY");
  });
  const { session, api, saved, google } = await fixture(t, null, { api: { me: mockRead } });
  await session.start();
  await session.signIn();
  assert.equal(google.mock.calls[0].arguments[0], "server-nonce");
  assert.deepEqual(api.exchange.mock.calls[0].arguments.slice(0, 2), ["challenge", "fixture-google-token"]);
  const stale = session.revalidate();
  await entered.promise;
  const logout = session.signOut();
  assert.equal(session.getSnapshot().account, null);
  await logout;
  assert.equal(saved(), null);
  await session.signIn();
  late.resolve(profile("EUR"));
  await stale;
  assert.equal(session.getSnapshot().account.currency, "JPY");
  assert.equal(api.logout.mock.calls[0].arguments[0], tokens("a").refreshToken);
});

test("logout racing an in-flight rotation deletes the persisted successor after the write", async (t) => {
  const writeStarted = deferred();
  const allowWrite = deferred();
  let persisted = tokens("a").refreshToken;
  const { session, api } = await fixture(t, persisted, {
    storage: {
      write: async (value) => { writeStarted.resolve(); await allowWrite.promise; persisted = value; },
      clear: async () => { persisted = null; },
    },
  });
  const boot = session.start();
  await writeStarted.promise;
  const logout = session.signOut();
  assert.equal(session.getSnapshot().account, null);
  allowWrite.resolve();
  await Promise.all([boot, logout]);
  assert.equal(persisted, null);
  assert.equal(session.getSnapshot().phase, "signed-out");
  assert.equal(api.logout.mock.calls[0].arguments[0], tokens("b").refreshToken);
});

test("a protected 401 refreshes once and replays once, but a rejected refresh clears credentials and data", async (t) => {
  const { session, api, saved, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  await session.revalidate();
  assert.equal(api.refresh.mock.callCount(), 1);
  assert.deepEqual(api.me.mock.calls.map((call) => call.arguments[0]), [
    tokens("a").accessToken, tokens("a").accessToken, tokens("b").accessToken,
  ]);
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  api.refresh.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  await session.revalidate();
  assert.equal(session.getSnapshot().phase, "signed-out");
  assert.equal(session.getSnapshot().account, null);
  assert.equal(saved(), null);
});

test("read failures keep an unexpired profile, uncertain rotation never auto-retries, and explicit retry restores it", async (t) => {
  const { session, api, saved, advance, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.revalidate();
  assert.equal(session.getSnapshot().account.currency, "EUR");
  advance(15 * 60_000);
  api.refresh.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.revalidate();
  assert.equal(session.getSnapshot().account, null);
  assert.equal(session.getSnapshot().notice, "refresh-uncertain");
  assert.equal(saved(), tokens("a").refreshToken);
  await session.revalidate();
  assert.equal(api.refresh.mock.callCount(), 1);
  api.refresh.mock.mockImplementationOnce(async () => ({
    ...tokens("b"), accessTokenExpiresAt: time(30 * 60_000),
  }));
  await session.revalidate(true);
  assert.equal(saved(), tokens("b").refreshToken);
  assert.equal(session.getSnapshot().account.currency, "EUR");
});

test("unknown Google accounts cannot create a session and offline logout still clears the device", async (t) => {
  const { session, api, saved, AccountApiError } = await fixture(t);
  await session.start();
  api.exchange.mock.mockImplementationOnce(async () => { throw new AccountApiError("WEB_ACCOUNT_REQUIRED", 403); });
  await session.signIn();
  assert.equal(saved(), null);
  assert.equal(session.getSnapshot().notice, "web-account-required");
  assert.equal(api.me.mock.callCount(), 0);
  await session.signIn();
  api.logout.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.signOut();
  assert.equal(saved(), null);
  assert.equal(session.getSnapshot().account, null);
  assert.equal(session.getSnapshot().notice, "revocation-unconfirmed");
});

test("native requests omit cookies and reject redirects so credentials stay on the configured HTTPS origin", async (t) => {
  const { createAccountApi } = await import("../src/auth/account-api.ts");
  const fetchMock = t.mock.fn(async (url, init) => {
    assert.equal(new URL(url).origin, "https://pilot.example.ts.net");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(new URL(url).search, "");
    if (new URL(url).pathname === "/api/v1/me") return Response.json({ data: profile("EUR") });
    return new Response(null, { status: 204 });
  });
  const api = createAccountApi("https://pilot.example.ts.net", fetchMock);
  await api.me(tokens("a").accessToken, new AbortController().signal);
  assert.equal(fetchMock.mock.calls[0].arguments[1].headers.Authorization, "Bearer " + tokens("a").accessToken);
  await api.logout(tokens("a").refreshToken);
  assert.deepEqual(JSON.parse(fetchMock.mock.calls[1].arguments[1].body), { refreshToken: tokens("a").refreshToken });
});

test("offline logout survives restart even when both secure deletion and overwrite fail", async () => {
  const { createSessionStorage } = await import("../src/auth/session-storage.ts");
  const credential = tokens("a").refreshToken;
  let marker = "signed-in";
  const stores = {
    readSessionMarker: async () => marker,
    writeSessionMarker: async (active) => { marker = active ? "signed-in" : "signed-out"; },
    readCredential: async () => credential,
    writeCredential: async () => { throw new Error("fixture keychain locked"); },
    deleteCredential: async () => { throw new Error("fixture keychain locked"); },
  };
  const firstProcess = createSessionStorage(stores);
  assert.equal(await firstProcess.read(), credential);
  await firstProcess.clear();
  assert.equal(await createSessionStorage(stores).read(), null);
});
