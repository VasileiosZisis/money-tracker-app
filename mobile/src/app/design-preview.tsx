import { Redirect } from "expo-router";

import { designPreviewEnabled } from "@/design-preview/enabled";

export default function DesignPreviewRoute() {
  if (__DEV__ && designPreviewEnabled) {
    // Keep the preview module out of Metro's dependency graph for release bundles.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DesignPreview } = require("@/design-preview/design-preview") as typeof import("@/design-preview/design-preview");
    return <DesignPreview />;
  }
  return <Redirect href="/" />;
}
