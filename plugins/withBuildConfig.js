// react-native-bluetooth-classic references BuildConfig, which AGP 8+ no longer
// generates for library modules by default (and AGP 9 removed the global opt-in
// property), so enable it for that one module from the root build.gradle.
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// withBuildConfig: bluetooth-classic';
const SNIPPET = `
${MARKER}
subprojects { sub ->
  if (sub.name == 'react-native-bluetooth-classic') {
    sub.afterEvaluate {
      sub.android.buildFeatures.buildConfig = true
    }
  }
}
`;

module.exports = function withBuildConfig(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) cfg.modResults.contents += SNIPPET;
    return cfg;
  });
};
