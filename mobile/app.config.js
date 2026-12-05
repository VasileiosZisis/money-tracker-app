const googleClientIdSuffix = ".apps.googleusercontent.com";
const productionHosts = ["cashcontour.com", "www.cashcontour.com"];
const productionOrigin = "https://www.cashcontour.com";

function readGoogleClientId(value) {
  const id = value?.trim();
  return id && /^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(id) ? id : null;
}

function readVerifierOrigin(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.href === url.origin + "/" &&
      !productionHosts.includes(url.hostname.replace(/\.$/, ""))
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

module.exports = ({ config }) => {
  if (process.env.CASHCONTOUR_ANDROID_OWNER_PILOT === "true") {
    const webClientId = readGoogleClientId(process.env.EXPO_PUBLIC_ANDROID_PILOT_WEB_CLIENT_ID);
    if (!webClientId) throw new Error("The Android owner pilot requires its dedicated Google Web client ID.");
    return {
      ...config,
      name: "CashContour",
      platforms: ["android"],
      scheme: "cashcontour",
      android: { ...config.android, package: "com.cashcontour", versionCode: 1 },
      updates: { ...config.updates, enabled: false },
      extra: {
        ...config.extra,
        googleProof: undefined,
        mobileAccount: { webClientId, iosClientId: null, origin: productionOrigin },
      },
    };
  }

  const webClientId = readGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_PROOF_WEB_CLIENT_ID);
  const iosClientId = readGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_PROOF_IOS_CLIENT_ID);
  const verifierOrigin = readVerifierOrigin(process.env.EXPO_PUBLIC_GOOGLE_PROOF_VERIFIER_ORIGIN);
  const candidateOrigin = readVerifierOrigin(process.env.EXPO_PUBLIC_ANDROID_ACCOUNT_ORIGIN);
  const accountUrl = candidateOrigin && new URL(candidateOrigin);
  const accountOrigin = accountUrl && !accountUrl.port && accountUrl.hostname.endsWith(".ts.net")
    ? accountUrl.origin : null;
  const plugins = [...(config.plugins ?? [])];

  if (iosClientId) {
    plugins.push([
      "react-native-nitro-google-signin",
      { iosUrlScheme: "com.googleusercontent.apps." + iosClientId.slice(0, -googleClientIdSuffix.length) },
    ]);
  }

  return {
    ...config,
    plugins,
    extra: {
      ...config.extra,
      googleProof: { webClientId, iosClientId, verifierOrigin },
      mobileAccount: { webClientId, iosClientId, origin: accountOrigin },
    },
  };
};
