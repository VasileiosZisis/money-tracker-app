// PostgreSQL text and JSONB reject NUL and unpaired UTF-16 surrogates.
export function isPostgresText(value: string) {
  return !/[\u0000\uD800-\uDFFF]/u.test(value);
}
