import { en, type Strings } from "./locales/en";
import { ko } from "./locales/ko";

// Steam's language list ("koreana", "ko-KR", ...), or the browser's outside Steam.
function locale(): string {
  const steam = (window as any).LocalizationManager?.m_rgLocalesToUse?.[0];
  return String(steam ?? navigator.language).toLowerCase();
}

export const isKorean = locale().startsWith("ko");
export const strings: Strings = isKorean ? ko : en;
