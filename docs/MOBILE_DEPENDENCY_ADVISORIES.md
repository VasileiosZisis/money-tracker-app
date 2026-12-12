# Native SVG dependency advisories

The mobile lockfile resolves `react-native-svg@15.16.0 → css-select@5.2.2 → css-what@6.2.2`. Expo SDK 58 bundles React Native SVG 15.16.0. The installed SVG package declares `css-select ^5.1.0`, and the resolved selector package declares `css-what ^6.1.0`.

| Advisory | Affected package versions | First fixed version | Impact |
| --- | --- | --- | --- |
| [GHSA-4x64-245j-54h4 / CVE-2026-141401](https://github.com/advisories/GHSA-4x64-245j-54h4) | `css-what >=3.0.0 <8.1.0` | `8.1.0` | Moderate. Applications that parse and emit untrusted selectors into stylesheets can lose selector scoping. |
| [GHSA-2xp8-p559-r942 / CVE-2026-141400](https://github.com/advisories/GHSA-2xp8-p559-r942) | `css-what >=2.0.0 <8.1.0` | `8.1.0` | Moderate. Parsing deeply nested untrusted selectors can exhaust the JavaScript stack. |
| [GHSA-9j36-46c5-8qff / CVE-2026-141399](https://github.com/advisories/GHSA-9j36-46c5-8qff) | `css-what >=3.0.0 <8.1.0` | `8.1.0` | Moderate. Serializing deeply nested selector trees from untrusted input can exhaust the JavaScript stack. |

CashContour uses SVG drawing primitives with app-defined paths, axes, and shapes. Financial values supply coordinates and text. The reviewed native code has no XML or remote SVG loading path, CSS selector parsing from records or files, or selector serialization into a stylesheet. The vulnerable dependency remains installed. The review found no reachable app input path for these advisories.

Keep SVG markup, CSS, and selectors under application control. Before adding an input path for external SVG or CSS, review and bound the input and move to a patched, compatible dependency chain. Prefer an Expo-compatible SVG update whose selector dependency resolves to `css-what >=8.1.0`. A narrowly maintained upstream patch is another option if incompatibility delays that update. An override to `8.1.0` would cross the installed selector package’s declared major-version range. The earlier audit’s automatic remediation suggested downgrading SVG to 10.0.0, outside the installed Expo SDK line. This iteration retains the lockfile and records the open dependency risk for release review.
