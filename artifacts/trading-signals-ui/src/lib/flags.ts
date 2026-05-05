const FLAG_MAP: Record<string, string> = {
  USD: "🇺🇸",
  EUR: "🇪🇺",
  GBP: "🇬🇧",
  JPY: "🇯🇵",
  CHF: "🇨🇭",
  AUD: "🇦🇺",
  CAD: "🇨🇦",
  NZD: "🇳🇿",
  BRL: "🇧🇷",
  INR: "🇮🇳",
  PKR: "🇵🇰",
  EGP: "🇪🇬",
  DZD: "🇩🇿",
  NGN: "🇳🇬",
  IDR: "🇮🇩",
  PHP: "🇵🇭",
  MXN: "🇲🇽",
  THB: "🇹🇭",
  VND: "🇻🇳",
  COP: "🇨🇴",
  BDT: "🇧🇩",
};

export function getFlag(currency: string): string {
  return FLAG_MAP[currency.toUpperCase()] ?? "";
}

export function getPairFlags(pair: string): { base: string; quote: string } {
  const [base = "", quote = ""] = pair.split("/");
  return { base: getFlag(base), quote: getFlag(quote) };
}

export function pairToSlug(pair: string): string {
  return pair.replace("/", "-");
}

export function slugToPair(slug: string): string {
  return slug.replace("-", "/");
}
