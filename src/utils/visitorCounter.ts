import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const VISIT_DAY_STORAGE_KEY = 'jz_visit_counted_date';
const VISIT_SESSION_STORAGE_KEY = 'jz_visit_session_logged';

export interface DailyVisitorPoint {
  dateKey: string;
  label: string;
  count: number;
}

export interface HourlyVisitorPoint {
  hour: number;
  label: string;
  count: number;
}

export interface ReferrerStatItem {
  refId: string;
  source: string;
  host: string;
  count: number;
  lastDateKey: string;
}

export interface KeywordStatItem {
  kwId: string;
  keyword: string;
  source: string;
  count: number;
  lastDateKey: string;
}

export interface VisitorLogItem {
  logId: string;
  dateKey: string;
  hour: number;
  timeLabel: string;
  source: string;
  referrerHost: string;
  referrerUrl: string;
  keyword: string;
  landingPath: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  createdAtMs: number;
}

export interface VisitorStatsSummary {
  today: number;
  yesterday: number;
  total: number;
  todayDateKey: string;
  dailyHistory: DailyVisitorPoint[];
  todayHourly: HourlyVisitorPoint[];
  totalHourly: HourlyVisitorPoint[];
  referrers: ReferrerStatItem[];
  keywords: KeywordStatItem[];
  recentLogs: VisitorLogItem[];
}

interface ParsedAttribution {
  source: string;
  referrerHost: string;
  referrerUrl: string;
  keyword: string;
  landingPath: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
}

export function getKstDateKey(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

export function getKstTimeInfo(): { dateKey: string; hour: number; hourStr: string; timeLabel: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  const hour = rawHour === 24 ? 0 : Math.min(23, Math.max(0, rawHour));
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';
  const hourStr = String(hour).padStart(2, '0');

  return {
    dateKey: `${year}-${month}-${day}`,
    hour,
    hourStr,
    timeLabel: `${hourStr}:${minute}`,
  };
}

function formatShortKoreanDate(dateKey: string): string {
  const [, month, day] = dateKey.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function safeTruncate(value: string, maxLen: number): string {
  const cleaned = value.trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

/**
 * Deterministic safe Firestore document ID using two 32-bit FNV-1a hashes.
 */
function makeSafeHashId(prefix: string, raw: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const input = raw.toLowerCase();
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36);
  const part2 = (h2 >>> 0).toString(36);
  return `${prefix}_${part1}_${part2}`.slice(0, 64);
}

function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    return 'tablet';
  }
  if (/Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

function categorizeReferrer(referrerRaw: string, utmSource: string): { source: string; host: string } {
  const utmLower = utmSource.toLowerCase().trim();
  if (utmLower) {
    if (utmLower.includes('naver')) return { source: '네이버', host: utmLower };
    if (utmLower.includes('google')) return { source: '구글', host: utmLower };
    if (utmLower.includes('insta')) return { source: '인스타그램', host: utmLower };
    if (utmLower.includes('kakao')) return { source: '카카오톡', host: utmLower };
    if (utmLower.includes('youtube')) return { source: '유튜브', host: utmLower };
    if (utmLower.includes('facebook') || utmLower === 'fb') return { source: '페이스북', host: utmLower };
    if (utmLower.includes('daum')) return { source: '다음', host: utmLower };
    return { source: safeTruncate(`캠페인 (${utmSource})`, 60), host: safeTruncate(utmLower, 120) };
  }

  if (!referrerRaw) {
    return { source: '직접 접속', host: 'direct' };
  }

  try {
    const parsed = new URL(referrerRaw);
    const host = parsed.hostname.toLowerCase();

    if (typeof window !== 'undefined' && host === window.location.hostname.toLowerCase()) {
      return { source: '내부 이동', host };
    }

    if (host.includes('search.naver.com') || host.includes('m.search.naver.com')) {
      return { source: '네이버 검색', host };
    }
    if (host.includes('blog.naver.com') || host.includes('m.blog.naver.com')) {
      return { source: '네이버 블로그', host };
    }
    if (host.includes('map.naver.com') || host.includes('place.naver.com')) {
      return { source: '네이버 플레이스/지도', host };
    }
    if (host.includes('cafe.naver.com')) {
      return { source: '네이버 카페', host };
    }
    if (host.includes('naver.com')) {
      return { source: '네이버', host };
    }
    if (host.includes('google.')) {
      return { source: '구글 검색', host };
    }
    if (host.includes('search.daum.net') || host.includes('daum.net') || host.includes('kakao.com')) {
      return host.includes('daum')
        ? { source: '다음 검색', host }
        : { source: '카카오톡/카카오', host };
    }
    if (host.includes('instagram.com') || host.includes('l.instagram.com')) {
      return { source: '인스타그램', host };
    }
    if (host.includes('youtube.com') || host.includes('youtu.be') || host.includes('m.youtube.com')) {
      return { source: '유튜브', host };
    }
    if (host.includes('facebook.com') || host.includes('l.facebook.com') || host.includes('fb.com')) {
      return { source: '페이스북', host };
    }
    if (host.includes('threads.net')) {
      return { source: '스레드(Threads)', host };
    }
    if (host.includes('bing.com')) {
      return { source: 'Bing 검색', host };
    }
    if (host.includes('t.co') || host.includes('twitter.com') || host.includes('x.com')) {
      return { source: 'X (트위터)', host };
    }

    return { source: safeTruncate(host, 60), host: safeTruncate(host, 120) };
  } catch {
    return { source: '기타 사이트', host: safeTruncate(referrerRaw, 120) };
  }
}

function extractKeyword(referrerRaw: string, pageSearch: string): string {
  // 1. Check landing URL query params first (UTM / explicit keyword params)
  try {
    const pageParams = new URLSearchParams(pageSearch);
    const pageParamKeys = ['utm_term', 'keyword', 'query', 'q', 'kw'];
    for (const key of pageParamKeys) {
      const val = pageParams.get(key);
      if (val && val.trim()) {
        return safeTruncate(val.trim(), 120);
      }
    }
  } catch {
    // ignore malformed URL params
  }

  // 2. Check referrer URL query params (when provided by browser / search engine)
  if (referrerRaw) {
    try {
      const refUrl = new URL(referrerRaw);
      const refParamKeys = ['query', 'q', 'p', 'keyword', 'wd', 'search', 'utm_term', 'bk_query', 'k'];
      for (const key of refParamKeys) {
        const val = refUrl.searchParams.get(key);
        if (val && val.trim()) {
          return safeTruncate(val.trim(), 120);
        }
      }
    } catch {
      // ignore malformed referrer
    }
  }

  return '';
}

function parseCurrentAttribution(): ParsedAttribution {
  const referrerRaw = typeof document !== 'undefined' ? document.referrer || '' : '';
  const pageSearch = typeof window !== 'undefined' ? window.location.search || '' : '';
  const landingPath =
    typeof window !== 'undefined'
      ? safeTruncate(`${window.location.pathname || '/'}${window.location.hash || ''}`, 200)
      : '/';

  let utmSource = '';
  try {
    const params = new URLSearchParams(pageSearch);
    utmSource = params.get('utm_source') || '';
  } catch {
    utmSource = '';
  }

  const { source, host } = categorizeReferrer(referrerRaw, utmSource);
  const keyword = extractKeyword(referrerRaw, pageSearch);

  return {
    source: safeTruncate(source, 60),
    referrerHost: safeTruncate(host, 120),
    referrerUrl: safeTruncate(referrerRaw || 'direct', 300),
    keyword: safeTruncate(keyword, 120),
    landingPath,
    deviceType: detectDeviceType(),
  };
}

let inFlightVisit: Promise<void> | null = null;

async function incrementCounterDoc(
  collectionName: string,
  docId: string,
  createFields: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, collectionName, docId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (snap.exists()) {
      const current = Number(snap.data()?.count || 0);
      transaction.update(ref, {
        count: current + 1,
        ...(createFields.lastDateKey ? { lastDateKey: createFields.lastDateKey } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      transaction.set(ref, {
        ...createFields,
        count: 1,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function recordWebsiteVisit(): Promise<void> {
  const { dateKey: todayKey, hour, hourStr, timeLabel } = getKstTimeInfo();

  let alreadyCountedToday = false;
  let alreadyLoggedSession = false;

  try {
    alreadyCountedToday = localStorage.getItem(VISIT_DAY_STORAGE_KEY) === todayKey;
  } catch {
    alreadyCountedToday = false;
  }

  try {
    alreadyLoggedSession = sessionStorage.getItem(VISIT_SESSION_STORAGE_KEY) === 'true';
  } catch {
    alreadyLoggedSession = false;
  }

  // If both daily unique count and this browser tab session log are already recorded, skip.
  if (alreadyCountedToday && alreadyLoggedSession) {
    return;
  }

  if (inFlightVisit) {
    return inFlightVisit;
  }

  const attribution = parseCurrentAttribution();
  // Avoid inflating external referrer counts with pure internal reloads
  const isInternalHop = attribution.source === '내부 이동';

  const todayDocId = `day_${todayKey}`;
  const todayRef = doc(db, 'visitor_stats', todayDocId);
  const totalRef = doc(db, 'visitor_stats', 'total');

  inFlightVisit = (async () => {
    try {
      // 1. Unique daily + lifetime total counters (1 per browser per KST day)
      if (!alreadyCountedToday) {
        await runTransaction(db, async (transaction) => {
          const [todaySnap, totalSnap] = await Promise.all([
            transaction.get(todayRef),
            transaction.get(totalRef),
          ]);

          if (todaySnap.exists()) {
            const currentToday = Number(todaySnap.data()?.count || 0);
            transaction.update(todayRef, {
              count: currentToday + 1,
              updatedAt: serverTimestamp(),
            });
          } else {
            transaction.set(todayRef, {
              statId: todayDocId,
              dateKey: todayKey,
              count: 1,
              updatedAt: serverTimestamp(),
            });
          }

          if (totalSnap.exists()) {
            const currentTotal = Number(totalSnap.data()?.count || 0);
            transaction.update(totalRef, {
              count: currentTotal + 1,
              updatedAt: serverTimestamp(),
            });
          } else {
            transaction.set(totalRef, {
              statId: 'total',
              dateKey: 'ALL',
              count: 1,
              updatedAt: serverTimestamp(),
            });
          }
        });

        try {
          localStorage.setItem(VISIT_DAY_STORAGE_KEY, todayKey);
        } catch {
          // ignore storage restrictions
        }
      }

      // 2. Detailed hourly / referrer / keyword / recent log (once per browser session)
      if (!alreadyLoggedSession && !isInternalHop) {
        const refId = makeSafeHashId('ref', `${attribution.source}|${attribution.referrerHost}`);
        const tasks: Promise<unknown>[] = [
          incrementCounterDoc('visitor_hours', `day_${todayKey}_${hourStr}`, {
            hourDocId: `day_${todayKey}_${hourStr}`,
            dateKey: todayKey,
            hour,
          }),
          incrementCounterDoc('visitor_hours', `total_${hourStr}`, {
            hourDocId: `total_${hourStr}`,
            dateKey: 'ALL',
            hour,
          }),
          incrementCounterDoc('visitor_referrers', refId, {
            refId,
            source: attribution.source,
            host: attribution.referrerHost,
            lastDateKey: todayKey,
          }),
        ];

        if (attribution.keyword) {
          const kwId = makeSafeHashId('kw', `${attribution.keyword}|${attribution.source}`);
          tasks.push(
            incrementCounterDoc('visitor_keywords', kwId, {
              kwId,
              keyword: attribution.keyword,
              source: attribution.source,
              lastDateKey: todayKey,
            })
          );
        }

        const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        tasks.push(
          setDoc(doc(db, 'visitor_logs', logId), {
            logId,
            dateKey: todayKey,
            hour,
            timeLabel,
            source: attribution.source,
            referrerHost: attribution.referrerHost,
            referrerUrl: attribution.referrerUrl,
            keyword: attribution.keyword,
            landingPath: attribution.landingPath,
            deviceType: attribution.deviceType,
            createdAt: serverTimestamp(),
          })
        );

        await Promise.allSettled(tasks);

        try {
          sessionStorage.setItem(VISIT_SESSION_STORAGE_KEY, 'true');
        } catch {
          // ignore storage restrictions
        }
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `visitor_stats/${todayDocId}`);
      } catch {
        // Non-blocking on public landing view so visitor experience is never interrupted
      }
    } finally {
      inFlightVisit = null;
    }
  })();

  return inFlightVisit;
}

async function readStatCount(statId: string): Promise<number> {
  const path = `visitor_stats/${statId}`;
  const ref = doc(db, 'visitor_stats', statId);
  try {
    const snap = await getDocFromServer(ref);
    return snap.exists() ? Number(snap.data()?.count || 0) : 0;
  } catch (serverErr) {
    try {
      const cachedSnap = await getDoc(ref);
      return cachedSnap.exists() ? Number(cachedSnap.data()?.count || 0) : 0;
    } catch {
      handleFirestoreError(serverErr, OperationType.GET, path);
    }
  }
}

function buildEmptyHourlyBuckets(): HourlyVisitorPoint[] {
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}시`,
    count: 0,
  }));
}

async function readHourlyBuckets(dateKey: string): Promise<HourlyVisitorPoint[]> {
  const buckets = buildEmptyHourlyBuckets();
  try {
    const q = query(
      collection(db, 'visitor_hours'),
      where('dateKey', '==', dateKey),
      limit(24)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      const hour = Number(data?.hour);
      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
        buckets[hour].count = Number(data?.count || 0);
      }
    });
  } catch (err) {
    console.warn('Failed to fetch hourly visitor stats:', err);
  }
  return buckets;
}

async function readReferrerStats(): Promise<ReferrerStatItem[]> {
  try {
    let snap;
    try {
      const q = query(
        collection(db, 'visitor_referrers'),
        orderBy('count', 'desc'),
        limit(30)
      );
      snap = await getDocs(q);
    } catch {
      snap = await getDocs(query(collection(db, 'visitor_referrers'), limit(50)));
    }
    const items: ReferrerStatItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({
        refId: String(data?.refId || d.id),
        source: String(data?.source || '기타 사이트'),
        host: String(data?.host || ''),
        count: Number(data?.count || 0),
        lastDateKey: String(data?.lastDateKey || ''),
      });
    });
    items.sort((a, b) => b.count - a.count);
    return items.slice(0, 30);
  } catch (err) {
    console.warn('Failed to fetch referrer stats:', err);
    return [];
  }
}

async function readKeywordStats(): Promise<KeywordStatItem[]> {
  try {
    let snap;
    try {
      const q = query(
        collection(db, 'visitor_keywords'),
        orderBy('count', 'desc'),
        limit(30)
      );
      snap = await getDocs(q);
    } catch {
      snap = await getDocs(query(collection(db, 'visitor_keywords'), limit(50)));
    }
    const items: KeywordStatItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({
        kwId: String(data?.kwId || d.id),
        keyword: String(data?.keyword || ''),
        source: String(data?.source || '검색'),
        count: Number(data?.count || 0),
        lastDateKey: String(data?.lastDateKey || ''),
      });
    });
    items.sort((a, b) => b.count - a.count);
    return items.slice(0, 30);
  } catch (err) {
    console.warn('Failed to fetch keyword stats:', err);
    return [];
  }
}

async function readRecentLogs(): Promise<VisitorLogItem[]> {
  try {
    let snap;
    try {
      const q = query(
        collection(db, 'visitor_logs'),
        orderBy('createdAt', 'desc'),
        limit(40)
      );
      snap = await getDocs(q);
    } catch {
      snap = await getDocs(query(collection(db, 'visitor_logs'), limit(60)));
    }
    const items: VisitorLogItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const createdAt = data?.createdAt;
      const createdAtMs =
        createdAt && typeof createdAt.toMillis === 'function'
          ? createdAt.toMillis()
          : 0;
      const rawDevice = data?.deviceType;
      const deviceType: 'mobile' | 'tablet' | 'desktop' =
        rawDevice === 'mobile' || rawDevice === 'tablet' ? rawDevice : 'desktop';

      items.push({
        logId: String(data?.logId || d.id),
        dateKey: String(data?.dateKey || ''),
        hour: Number(data?.hour || 0),
        timeLabel: String(data?.timeLabel || ''),
        source: String(data?.source || '직접 접속'),
        referrerHost: String(data?.referrerHost || ''),
        referrerUrl: String(data?.referrerUrl || ''),
        keyword: String(data?.keyword || ''),
        landingPath: String(data?.landingPath || '/'),
        deviceType,
        createdAtMs,
      });
    });
    items.sort((a, b) => b.createdAtMs - a.createdAtMs || b.logId.localeCompare(a.logId));
    return items.slice(0, 40);
  } catch (err) {
    console.warn('Failed to fetch recent visitor logs:', err);
    return [];
  }
}

export async function fetchVisitorStats(): Promise<VisitorStatsSummary> {
  const todayDateKey = getKstDateKey(0);
  const dayKeys: string[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    dayKeys.push(getKstDateKey(offset));
  }

  const [
    total,
    todayHourly,
    totalHourly,
    referrers,
    keywords,
    recentLogs,
    ...dayCounts
  ] = await Promise.all([
    readStatCount('total'),
    readHourlyBuckets(todayDateKey),
    readHourlyBuckets('ALL'),
    readReferrerStats(),
    readKeywordStats(),
    readRecentLogs(),
    ...dayKeys.map((dk) => readStatCount(`day_${dk}`)),
  ]);

  const dailyHistory: DailyVisitorPoint[] = dayKeys.map((dateKey, idx) => ({
    dateKey,
    label: formatShortKoreanDate(dateKey),
    count: dayCounts[idx] || 0,
  }));

  const today = dayCounts[dayCounts.length - 1] || 0;
  const yesterday = dayCounts[dayCounts.length - 2] || 0;

  return {
    today,
    yesterday,
    total,
    todayDateKey,
    dailyHistory,
    todayHourly,
    totalHourly,
    referrers,
    keywords,
    recentLogs,
  };
}
