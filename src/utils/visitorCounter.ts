import {
  doc,
  getDoc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const VISIT_STORAGE_KEY = 'jz_visit_counted_date';

export interface DailyVisitorPoint {
  dateKey: string;
  label: string;
  count: number;
}

export interface VisitorStatsSummary {
  today: number;
  yesterday: number;
  total: number;
  todayDateKey: string;
  dailyHistory: DailyVisitorPoint[];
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

function formatShortKoreanDate(dateKey: string): string {
  const [, month, day] = dateKey.split('-');
  return `${Number(month)}/${Number(day)}`;
}

let inFlightVisit: Promise<void> | null = null;

export async function recordWebsiteVisit(): Promise<void> {
  const todayKey = getKstDateKey(0);
  try {
    if (localStorage.getItem(VISIT_STORAGE_KEY) === todayKey) {
      return;
    }
  } catch {
    // ignore storage read restrictions
  }

  if (inFlightVisit) {
    return inFlightVisit;
  }

  const todayDocId = `day_${todayKey}`;
  const todayRef = doc(db, 'visitor_stats', todayDocId);
  const totalRef = doc(db, 'visitor_stats', 'total');

  inFlightVisit = (async () => {
    try {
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
        localStorage.setItem(VISIT_STORAGE_KEY, todayKey);
      } catch {
        // ignore storage write restrictions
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

export async function fetchVisitorStats(): Promise<VisitorStatsSummary> {
  const todayDateKey = getKstDateKey(0);
  const dayKeys: string[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    dayKeys.push(getKstDateKey(offset));
  }

  const [total, ...dayCounts] = await Promise.all([
    readStatCount('total'),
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
  };
}
