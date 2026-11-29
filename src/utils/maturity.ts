/** How settled a note or pattern is: just planted, still being worked, or settled. */
export const MATURITIES = ['seedling', 'growing', 'evergreen'] as const;
export type Maturity = (typeof MATURITIES)[number];

export function isMaturity(value: unknown): value is Maturity {
  return typeof value === 'string' && (MATURITIES as readonly string[]).includes(value);
}
