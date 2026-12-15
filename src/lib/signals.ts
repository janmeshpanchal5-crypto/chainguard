import type { Corridor } from "./data/types";

/**
 * Live external signals: weather (Open-Meteo) and news (GDELT DOC 2.0).
 * Both are free and key-less, so the deployed demo works without extra secrets.
 *
 * External text is UNTRUSTED (indirect prompt-injection vector). Headlines are
 * stripped, length-capped, and returned as data fields — never concatenated into
 * instructions.
 */

const TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

async function fetchJson<T>(url: string): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": "ChainGuard/0.1 (demo)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  const text = await res.text();
  const value = JSON.parse(text) as T;
  cache.set(url, { at: Date.now(), value });
  return value;
}

export interface CheckpointWeather {
  checkpoint: string;
  maxWindKmh: number | null;
  maxGustKmh: number | null;
  totalPrecipMm: number | null;
  risk: "low" | "medium" | "high";
}

export async function getCorridorWeather(corridor: Corridor): Promise<{
  ok: boolean;
  checkpoints: CheckpointWeather[];
  error?: string;
}> {
  try {
    const results = await Promise.all(
      corridor.checkpoints.map(async (cp) => {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${cp.lat}&longitude=${cp.lon}` +
          `&daily=wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&forecast_days=7&timezone=UTC`;
        const data = await fetchJson<{
          daily?: {
            wind_speed_10m_max?: (number | null)[];
            wind_gusts_10m_max?: (number | null)[];
            precipitation_sum?: (number | null)[];
          };
        }>(url);
        const max = (arr?: (number | null)[]) => {
          const nums = (arr ?? []).filter((n): n is number => typeof n === "number");
          return nums.length ? Math.max(...nums) : null;
        };
        const sum = (arr?: (number | null)[]) => {
          const nums = (arr ?? []).filter((n): n is number => typeof n === "number");
          return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) * 10) / 10 : null;
        };
        const wind = max(data.daily?.wind_speed_10m_max);
        const gust = max(data.daily?.wind_gusts_10m_max);
        const precip = sum(data.daily?.precipitation_sum);
        const risk: CheckpointWeather["risk"] =
          (gust ?? 0) >= 90 || (wind ?? 0) >= 60
            ? "high"
            : (gust ?? 0) >= 60 || (wind ?? 0) >= 40 || (precip ?? 0) >= 80
              ? "medium"
              : "low";
        return { checkpoint: cp.name, maxWindKmh: wind, maxGustKmh: gust, totalPrecipMm: precip, risk };
      }),
    );
    return { ok: true, checkpoints: results };
  } catch (err) {
    return { ok: false, checkpoints: [], error: (err as Error).message };
  }
}

export interface Headline {
  title: string;
  domain: string;
  url: string;
  seenAt: string;
}

/** Remove markup / control chars and cap length. Treat as inert data. */
export function sanitizeExternalText(raw: string, max = 180): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export async function getCorridorNews(corridor: Corridor): Promise<{
  ok: boolean;
  headlines: Headline[];
  error?: string;
}> {
  const url =
    `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(corridor.newsQuery + " sourcelang:english")}` +
    `&mode=artlist&format=json&maxrecords=8&timespan=7d&sort=datedesc`;
  try {
    const data = await fetchJson<{
      articles?: { title?: string; domain?: string; url?: string; seendate?: string }[];
    }>(url);
    const headlines = (data.articles ?? []).slice(0, 6).map((a) => ({
      title: sanitizeExternalText(a.title ?? ""),
      domain: sanitizeExternalText(a.domain ?? "", 60),
      url: (a.url ?? "").startsWith("http") ? (a.url as string).slice(0, 300) : "",
      seenAt: sanitizeExternalText(a.seendate ?? "", 20),
    }));
    return { ok: true, headlines: headlines.filter((h) => h.title) };
  } catch (err) {
    return { ok: false, headlines: [], error: (err as Error).message };
  }
}
