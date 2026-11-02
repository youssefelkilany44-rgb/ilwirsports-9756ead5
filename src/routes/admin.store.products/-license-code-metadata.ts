type LicenseCodeMetadataOptions = {
  isNewProduct: boolean;
  productKind: string | null | undefined;
  digitalType: string | null | undefined;
};

/** Preserve existing product metadata while allowing license delivery at creation only. */
export function mergeLicenseCodeProductMetadata(
  existingMetadata: unknown,
  options: LicenseCodeMetadataOptions,
): Record<string, unknown> {
  const previous =
    existingMetadata && typeof existingMetadata === "object" && !Array.isArray(existingMetadata)
      ? (existingMetadata as Record<string, unknown>)
      : {};

  return {
    ...previous,
    ...(options.isNewProduct &&
    options.productKind === "digital_download" &&
    options.digitalType === "license_code"
      ? { digital_type: "license_code" }
      : {}),
  };
}
