export function previewIsAvailable(development: boolean, flag?: string) {
  return development && flag === "1";
}

export const designPreviewEnabled = previewIsAvailable(__DEV__, process.env.EXPO_PUBLIC_DESIGN_PREVIEW);
