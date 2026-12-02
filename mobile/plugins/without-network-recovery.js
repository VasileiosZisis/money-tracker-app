const { withMainApplication } = require("expo/config-plugins");

const factory = "com.facebook.react.modules.network.OkHttpClientProvider";
const setup = `
    // Mobile refresh rotates credentials. A lost response must reach JavaScript.
    ${factory}.setOkHttpClientFactory {
      ${factory}.createClientBuilder()
        .retryOnConnectionFailure(false)
        .build()
    }
`;

function withoutNetworkRecovery(source) {
  if (source.includes(setup)) return source;
  const afterSuper = /override fun onCreate\(\)\s*\{\r?\n[ \t]+super\.onCreate\(\)\r?\n/;
  if (!afterSuper.test(source) || source.includes("setOkHttpClientFactory")) {
    throw new Error("Cannot configure the Android HTTP client in MainApplication.");
  }
  return source.replace(afterSuper, "$&" + setup);
}

module.exports = (config) => withMainApplication(config, (application) => {
  if (application.modResults.language !== "kt") {
    throw new Error("CashContour's Android HTTP configuration requires Kotlin MainApplication.");
  }
  application.modResults.contents = withoutNetworkRecovery(application.modResults.contents);
  return application;
});

module.exports.withoutNetworkRecovery = withoutNetworkRecovery;
