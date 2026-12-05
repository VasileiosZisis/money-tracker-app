const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { compileModsAsync, withStaticPlugin } = require("expo/config-plugins");
const appConfig = require("../app.config");

const variable = {
  web: "EXPO_PUBLIC_GOOGLE_PROOF_WEB_CLIENT_ID",
  ios: "EXPO_PUBLIC_GOOGLE_PROOF_IOS_CLIENT_ID",
  verifier: "EXPO_PUBLIC_GOOGLE_PROOF_VERIFIER_ORIGIN",
  account: "EXPO_PUBLIC_ANDROID_ACCOUNT_ORIGIN",
  pilot: "CASHCONTOUR_ANDROID_OWNER_PILOT",
  pilotWeb: "EXPO_PUBLIC_ANDROID_PILOT_WEB_CLIENT_ID",
};
const webClientId = "12345-web.apps.googleusercontent.com";
const iosClientId = "12345-ios.apps.googleusercontent.com";
const testOrigin = "https://mobile-proof.example.test";
const baseConfig = require("../app.json").expo;
const basePlugins = baseConfig.plugins;

function resolveConfig(values) {
  const previous = Object.fromEntries(Object.values(variable).map((key) => [key, process.env[key]]));
  try {
    for (const [name, key] of Object.entries(variable)) {
      if (values[name] === undefined) delete process.env[key];
      else process.env[key] = values[name];
    }
    return appConfig({ config: { ...baseConfig, extra: { fixture: true } } });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("unconfigured and Android-only installs resolve without an iOS plugin", () => {
  const unconfigured = resolveConfig({});
  assert.deepEqual(unconfigured.plugins, basePlugins);
  assert.deepEqual(unconfigured.extra.googleProof, {
    webClientId: null,
    iosClientId: null,
    verifierOrigin: null,
  });

  const android = resolveConfig({ web: webClientId, verifier: testOrigin + "/" });
  assert.deepEqual(android.plugins, basePlugins);
  assert.deepEqual(android.extra.googleProof, { webClientId, iosClientId: null, verifierOrigin: testOrigin });
});

test("the iOS plugin callback scheme is derived from the same client ID used by the app", () => {
  const config = resolveConfig({ web: webClientId, ios: iosClientId, verifier: testOrigin });
  assert.deepEqual(config.plugins, [
    ...basePlugins,
    ["react-native-nitro-google-signin", { iosUrlScheme: "com.googleusercontent.apps.12345-ios" }],
  ]);
  assert.equal(config.extra.googleProof.iosClientId, iosClientId);
  assert.equal(config.extra.fixture, true);
});

test("invalid client IDs are dropped independently of the verifier", () => {
  const config = resolveConfig({ web: "invalid", ios: "invalid", verifier: testOrigin });
  assert.deepEqual(config.plugins, basePlugins);
  assert.deepEqual(config.extra.googleProof, {
    webClientId: null,
    iosClientId: null,
    verifierOrigin: testOrigin,
  });
});

test("unsafe verifier origins are dropped independently of the client IDs", () => {
  for (const verifier of [
    "http://mobile-proof.example.test",
    "https://user:secret@mobile-proof.example.test",
    "https://mobile-proof.example.test/verify",
    "https://mobile-proof.example.test/?test=1",
    "https://mobile-proof.example.test/#test",
    "https://cashcontour.com",
    "https://www.cashcontour.com.",
  ]) {
    const config = resolveConfig({ web: webClientId, ios: iosClientId, verifier });
    assert.deepEqual(config.extra.googleProof, {
      webClientId,
      iosClientId,
      verifierOrigin: null,
    }, verifier);
  }
});

test("Expo disables request body inspection in both native development builds", async () => {
  const config = resolveConfig({});
  const plugin = config.plugins.find((name) => name === "./plugins/without-network-inspector.js");
  assert.ok(plugin);

  const projectRoot = path.dirname(require.resolve("../app.json"));
  const configured = withStaticPlugin(config, { plugin, projectRoot });
  const result = await compileModsAsync(configured, {
    projectRoot,
    introspect: true,
    platforms: ["android", "ios"],
  });
  const key = "EX_DEV_CLIENT_NETWORK_INSPECTOR";
  const { android, ios } = result._internal.modResults;

  assert.equal(android.gradleProperties.find((property) => property.key === key)?.value, "false");
  assert.equal(ios.podfileProperties[key], "false");
  assert.equal(require("../eas.json").build.development.env[key], "false");
});

test("the native account flow only accepts a private HTTPS tailnet origin", () => {
  const base = { web: webClientId, verifier: testOrigin };
  assert.equal(resolveConfig({ ...base, account: "https://pilot.example.ts.net" }).extra.mobileAccount.origin,
    "https://pilot.example.ts.net");
  for (const account of ["https://cashcontour.com", "https://shared-preview.example.test",
    "https://pilot.example.ts.net:9999", "https://pilot.example.ts.net/setup", "http://pilot.example.ts.net"]) {
    assert.equal(resolveConfig({ ...base, account }).extra.mobileAccount.origin, null);
  }
});

test("the Android owner pilot has its own app identity and uses only the canonical API", () => {
  const profile = require("../eas.json").build["android-owner-pilot"];
  assert.equal(profile.distribution, "internal");
  assert.equal(profile.android.buildType, "apk");
  assert.equal(profile.developmentClient, false);
  assert.equal(profile.credentialsSource, "remote");
  assert.equal(profile.environment, "production");
  assert.throws(() => resolveConfig({ pilot: "true", web: webClientId }), /dedicated Google Web client ID/);
  const webAudience = "12345-owner.apps.googleusercontent.com";
  const config = resolveConfig({
    pilot: profile.env.CASHCONTOUR_ANDROID_OWNER_PILOT, pilotWeb: webAudience,
    web: webClientId, ios: iosClientId, account: "https://pilot.example.ts.net", verifier: testOrigin,
  });
  assert.equal(config.android.package, "com.cashcontour");
  assert.equal(config.scheme, "cashcontour");
  assert.deepEqual(config.platforms, ["android"]);
  assert.equal(config.updates.enabled, false);
  assert.deepEqual(config.plugins, basePlugins);
  assert.equal(config.extra.googleProof, undefined);
  assert.deepEqual(config.extra.mobileAccount, {
    webClientId: webAudience, iosClientId: null, origin: "https://www.cashcontour.com",
  });
  assert.equal(resolveConfig({ pilotWeb: webAudience }).extra.mobileAccount.origin, null);
});

test("the Expo Android config disables the default network recovery before React launches", () => {
  const { withoutNetworkRecovery } = require("../plugins/without-network-recovery");
  const template = "  override fun onCreate() {\n    super.onCreate()\n    loadReactNative(this)\n  }\n";
  const patched = withoutNetworkRecovery(template);
  assert.match(patched, /setOkHttpClientFactory/);
  assert.ok(patched.indexOf("retryOnConnectionFailure(false)") < patched.indexOf("loadReactNative"));
  assert.equal(withoutNetworkRecovery(patched), patched);
  assert.throws(() => withoutNetworkRecovery("unrecognized template"));
});
