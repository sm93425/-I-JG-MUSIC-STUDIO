import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { HomepageConfig, ReleaseItem, ThemeConfig } from '../types';

const SETTINGS_COL = 'site_settings';
const RELEASES_COL = 'releases';
const MANIFEST_DOC_ID = 'releases_manifest';

interface ReleasesManifest {
  settingId: 'releases_manifest';
  deletedIds: string[];
  orders: Record<string, number>;
}

/**
 * Recursively strip `undefined` values because Firestore rejects them inside maps/arrays.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function safeString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value : '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function sanitizeReleasePayload(item: ReleaseItem) {
  return {
    id: safeString(item.id, 80),
    title: safeString(item.title, 200),
    artist: safeString(item.artist || '', 200),
    coverUrl: safeString(item.coverUrl || '', 500000),
    youtubeUrl: safeString(item.youtubeUrl || '', 500),
    releaseOrder: Number.isFinite(Number(item.releaseOrder)) ? Math.round(Number(item.releaseOrder)) : 0,
    category: safeString(item.category || 'MUSIC', 60),
    updatedAt: serverTimestamp(),
  };
}

function parseReleaseDoc(data: Record<string, unknown>, fallbackId: string): ReleaseItem {
  const artistStr = String(data?.artist || '').trim();
  const youtubeStr = String(data?.youtubeUrl || '').trim();
  return {
    id: String(data?.id || fallbackId),
    title: String(data?.title || ''),
    ...(artistStr ? { artist: artistStr } : {}),
    coverUrl: String(data?.coverUrl || ''),
    ...(youtubeStr ? { youtubeUrl: youtubeStr } : {}),
    releaseOrder: Number(data?.releaseOrder || 0),
    category: String(data?.category || 'MUSIC'),
  };
}

async function readManifest(): Promise<ReleasesManifest | null> {
  const ref = doc(db, SETTINGS_COL, MANIFEST_DOC_ID);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      settingId: 'releases_manifest',
      deletedIds: Array.isArray(data?.deletedIds)
        ? data.deletedIds.map((x: unknown) => String(x)).filter(Boolean)
        : [],
      orders:
        data?.orders && typeof data.orders === 'object'
          ? (data.orders as Record<string, number>)
          : {},
    };
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      const data = cached.data();
      return {
        settingId: 'releases_manifest',
        deletedIds: Array.isArray(data?.deletedIds)
          ? data.deletedIds.map((x: unknown) => String(x)).filter(Boolean)
          : [],
        orders:
          data?.orders && typeof data.orders === 'object'
            ? (data.orders as Record<string, number>)
            : {},
      };
    } catch {
      return null;
    }
  }
}

function buildOrdersMap(releases: ReleaseItem[]): Record<string, number> {
  const orders: Record<string, number> = {};
  releases.forEach((r) => {
    if (r.id && /^[a-zA-Z0-9_-]{1,80}$/.test(r.id)) {
      orders[r.id] = Number.isFinite(Number(r.releaseOrder)) ? Math.round(Number(r.releaseOrder)) : 0;
    }
  });
  return orders;
}

function computeDeletedIds(
  currentReleases: ReleaseItem[],
  initialReleases: ReleaseItem[],
  extraDeletedIds: string[] = []
): string[] {
  const currentIds = new Set(currentReleases.map((r) => r.id));
  const deleted = new Set<string>(extraDeletedIds);
  for (const initItem of initialReleases) {
    if (!currentIds.has(initItem.id)) {
      deleted.add(initItem.id);
    }
  }
  return Array.from(deleted).slice(0, 500);
}

/**
 * Fetch remote releases and merge cleanly over INITIAL_RELEASES using manifest.
 * Returns null if no remote changes exist yet.
 */
export async function fetchSyncedReleases(
  initialReleases: ReleaseItem[]
): Promise<ReleaseItem[] | null> {
  try {
    const [manifest, docsSnap] = await Promise.all([
      readManifest(),
      getDocs(query(collection(db, RELEASES_COL), limit(400))),
    ]);

    if (!manifest && docsSnap.empty) {
      return null;
    }

    const mergedMap = new Map<string, ReleaseItem>();
    for (const item of initialReleases) {
      mergedMap.set(item.id, { ...item });
    }

    // Apply deletions from manifest
    const deletedSet = new Set(manifest?.deletedIds || []);
    for (const delId of deletedSet) {
      mergedMap.delete(delId);
    }

    // Overlay added / edited releases stored in Firestore
    docsSnap.forEach((docSnap) => {
      const parsed = parseReleaseDoc(docSnap.data() as Record<string, unknown>, docSnap.id);
      if (!deletedSet.has(parsed.id) && parsed.title) {
        mergedMap.set(parsed.id, parsed);
      }
    });

    // Apply explicit order overrides from manifest
    if (manifest?.orders) {
      for (const [id, order] of Object.entries(manifest.orders)) {
        const existing = mergedMap.get(id);
        if (existing && Number.isFinite(Number(order))) {
          mergedMap.set(id, { ...existing, releaseOrder: Math.round(Number(order)) });
        }
      }
    }

    return Array.from(mergedMap.values()).sort((a, b) => b.releaseOrder - a.releaseOrder);
  } catch (err) {
    console.warn('Failed to fetch synced releases:', err);
    return null;
  }
}

export async function upsertSyncedRelease(
  item: ReleaseItem,
  allReleases: ReleaseItem[],
  initialReleases: ReleaseItem[]
): Promise<void> {
  try {
    const payload = sanitizeReleasePayload(item);
    const deletedIds = computeDeletedIds(allReleases, initialReleases);
    const orders = buildOrdersMap(allReleases);

    await Promise.all([
      setDoc(doc(db, RELEASES_COL, payload.id), payload),
      setDoc(doc(db, SETTINGS_COL, MANIFEST_DOC_ID), {
        settingId: MANIFEST_DOC_ID,
        deletedIds,
        orders,
        updatedAt: serverTimestamp(),
      }),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${RELEASES_COL}/${item.id}`);
  }
}

export async function deleteSyncedRelease(
  deletedId: string,
  remainingReleases: ReleaseItem[],
  initialReleases: ReleaseItem[]
): Promise<void> {
  try {
    const deletedIds = computeDeletedIds(remainingReleases, initialReleases, [deletedId]);
    const orders = buildOrdersMap(remainingReleases);

    await setDoc(doc(db, SETTINGS_COL, MANIFEST_DOC_ID), {
      settingId: MANIFEST_DOC_ID,
      deletedIds,
      orders,
      updatedAt: serverTimestamp(),
    });

    // Best-effort removal of individual doc if it exists in Firestore
    try {
      await deleteDoc(doc(db, RELEASES_COL, deletedId));
    } catch {
      // ignore if doc was only in INITIAL_RELEASES
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${RELEASES_COL}/${deletedId}`);
  }
}

export async function syncReleaseOrders(
  allReleases: ReleaseItem[],
  initialReleases: ReleaseItem[]
): Promise<void> {
  try {
    const deletedIds = computeDeletedIds(allReleases, initialReleases);
    const orders = buildOrdersMap(allReleases);
    await setDoc(doc(db, SETTINGS_COL, MANIFEST_DOC_ID), {
      settingId: MANIFEST_DOC_ID,
      deletedIds,
      orders,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COL}/${MANIFEST_DOC_ID}`);
  }
}

/**
 * Diff local releases vs INITIAL_RELEASES and push every added/modified item + manifest to Firestore.
 */
export async function syncAllReleasesToFirestore(
  currentReleases: ReleaseItem[],
  initialReleases: ReleaseItem[]
): Promise<{ uploadedCount: number }> {
  const initById = new Map(initialReleases.map((item) => [item.id, item]));
  const toUpload: ReleaseItem[] = [];

  for (const item of currentReleases) {
    const base = initById.get(item.id);
    if (
      !base ||
      base.title !== item.title ||
      (base.artist || '') !== (item.artist || '') ||
      base.coverUrl !== item.coverUrl ||
      (base.youtubeUrl || '') !== (item.youtubeUrl || '') ||
      (base.category || 'MUSIC') !== (item.category || 'MUSIC')
    ) {
      toUpload.push(item);
    }
  }

  try {
    // Upload in small chunks to avoid overwhelming connections
    const chunkSize = 10;
    for (let i = 0; i < toUpload.length; i += chunkSize) {
      const chunk = toUpload.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map((item) => {
          const payload = sanitizeReleasePayload(item);
          return setDoc(doc(db, RELEASES_COL, payload.id), payload);
        })
      );
    }

    const deletedIds = computeDeletedIds(currentReleases, initialReleases);
    const orders = buildOrdersMap(currentReleases);
    await setDoc(doc(db, SETTINGS_COL, MANIFEST_DOC_ID), {
      settingId: MANIFEST_DOC_ID,
      deletedIds,
      orders,
      updatedAt: serverTimestamp(),
    });

    return { uploadedCount: toUpload.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, RELEASES_COL);
  }
}

function sanitizeHomepageConfig<T extends Partial<HomepageConfig>>(config: T): T {
  const cleaned = stripUndefined(config) as T & { contactSection?: Record<string, unknown> };
  if (cleaned?.contactSection && typeof cleaned.contactSection === 'object') {
    const nextContact = { ...cleaned.contactSection };
    delete nextContact.secondaryNotificationEmail;
    delete nextContact.notificationPhone;
    if (
      typeof nextContact.notificationEmail === 'string' &&
      /jgmusicst(?:ud|du)io1026@gmail\.com/i.test(nextContact.notificationEmail)
    ) {
      nextContact.notificationEmail = 'sm93425@naver.com';
    }
    cleaned.contactSection = nextContact;
  }
  return cleaned;
}

export async function fetchHomepageSettings(): Promise<Partial<HomepageConfig> | null> {
  const ref = doc(db, SETTINGS_COL, 'homepage');
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return data?.config && typeof data.config === 'object'
      ? sanitizeHomepageConfig(data.config as Partial<HomepageConfig>)
      : null;
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      const data = cached.data();
      return data?.config && typeof data.config === 'object'
        ? sanitizeHomepageConfig(data.config as Partial<HomepageConfig>)
        : null;
    } catch {
      return null;
    }
  }
}

export async function saveHomepageSettings(config: HomepageConfig): Promise<void> {
  try {
    await setDoc(doc(db, SETTINGS_COL, 'homepage'), {
      settingId: 'homepage',
      config: sanitizeHomepageConfig(config),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COL}/homepage`);
  }
}

export async function fetchThemeSettings(): Promise<Partial<ThemeConfig> | null> {
  const ref = doc(db, SETTINGS_COL, 'theme');
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return data?.config && typeof data.config === 'object'
      ? (data.config as Partial<ThemeConfig>)
      : null;
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      const data = cached.data();
      return data?.config && typeof data.config === 'object'
        ? (data.config as Partial<ThemeConfig>)
        : null;
    } catch {
      return null;
    }
  }
}

export async function saveThemeSettings(theme: ThemeConfig): Promise<void> {
  try {
    await setDoc(doc(db, SETTINGS_COL, 'theme'), {
      settingId: 'theme',
      config: stripUndefined(theme),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COL}/theme`);
  }
}
