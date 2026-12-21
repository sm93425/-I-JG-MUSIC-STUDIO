import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ConsultationInquiry } from '../types';

const COLLECTION = 'consultations';
const PENDING_OUTBOX_KEY = 'jz_pending_inquiries';
const SAVE_RETRY_DELAYS_MS = [0, 1000, 2500, 5000];

function safeString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value.trim() : '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function normalizeEmailStatus(val: unknown): 'pending' | 'sent' | 'failed' | undefined {
  if (val === 'pending' || val === 'sent' || val === 'failed') return val;
  return undefined;
}

function sanitizeInquiryForWrite(inquiry: ConsultationInquiry): ConsultationInquiry {
  const id =
    safeString(inquiry.id, 64) ||
    `inq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inquiryType: 'lesson' | 'production' =
    inquiry.inquiryType === 'production' ? 'production' : 'lesson';

  return {
    id,
    inquiryType,
    name: safeString(inquiry.name, 80),
    phone: safeString(inquiry.phone, 40),
    email: safeString(inquiry.email, 120),
    courseId: safeString(inquiry.courseId, 160),
    daw: safeString(inquiry.daw, 80),
    genre: safeString(inquiry.genre, 80),
    experienceLevel: safeString(inquiry.experienceLevel, 80),
    message: safeString(inquiry.message, 2000),
    createdAt: safeString(inquiry.createdAt, 40),
    status: 'pending',
    emailStatus: normalizeEmailStatus(inquiry.emailStatus) || 'pending',
    emailNote: safeString(inquiry.emailNote, 240),
    emailSentAt: safeString(inquiry.emailSentAt, 40),
  };
}

// --- Persistent Local Outbox (Prevents silent loss on tab close / network drops) ---

export function getPendingInquiries(): ConsultationInquiry[] {
  try {
    const raw = localStorage.getItem(PENDING_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingInquiries(items: ConsultationInquiry[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_OUTBOX_KEY);
    } else {
      localStorage.setItem(PENDING_OUTBOX_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function enqueuePendingInquiry(inquiry: ConsultationInquiry): void {
  const current = getPendingInquiries().filter((item) => item.id !== inquiry.id);
  current.unshift({ ...inquiry, pendingSync: true });
  writePendingInquiries(current.slice(0, 50));
}

export function removePendingInquiry(id: string): void {
  const current = getPendingInquiries();
  const next = current.filter((item) => item.id !== id);
  if (next.length !== current.length) {
    writePendingInquiries(next);
  }
}

export function updatePendingInquiryEmailLocal(
  id: string,
  emailStatus: 'pending' | 'sent' | 'failed',
  emailNote: string,
  emailSentAt?: string
): void {
  const current = getPendingInquiries();
  let changed = false;
  const next = current.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    return {
      ...item,
      emailStatus,
      emailNote,
      ...(emailSentAt ? { emailSentAt } : {}),
    };
  });
  if (changed) {
    writePendingInquiries(next);
  }
}

// --- Firestore CRUD ---

export async function saveConsultationInquiry(
  inquiry: ConsultationInquiry
): Promise<ConsultationInquiry> {
  const clean = sanitizeInquiryForWrite(inquiry);
  const docRef = doc(db, COLLECTION, clean.id);

  // Check if document already exists so retries never violate createdAtTs immutability
  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      removePendingInquiry(clean.id);
      const data = existing.data();
      return {
        ...clean,
        status:
          data?.status === 'contacted' || data?.status === 'completed'
            ? data.status
            : 'pending',
        emailStatus: normalizeEmailStatus(data?.emailStatus) || clean.emailStatus,
        emailNote: typeof data?.emailNote === 'string' ? data.emailNote : clean.emailNote,
        emailSentAt: typeof data?.emailSentAt === 'string' ? data.emailSentAt : clean.emailSentAt,
        pendingSync: false,
      };
    }
  } catch {
    // Proceed to create attempt; Firestore rules still validate the payload
  }

  const payload = {
    id: clean.id,
    inquiryType: clean.inquiryType || 'lesson',
    name: clean.name,
    phone: clean.phone,
    email: clean.email,
    courseId: clean.courseId,
    daw: clean.daw,
    genre: clean.genre,
    experienceLevel: clean.experienceLevel,
    message: clean.message,
    createdAt: clean.createdAt,
    status: 'pending' as const,
    emailStatus: clean.emailStatus || ('pending' as const),
    emailNote: clean.emailNote || '',
    emailSentAt: clean.emailSentAt || '',
    createdAtTs: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
    removePendingInquiry(clean.id);
    return {
      ...clean,
      pendingSync: false,
    };
  } catch (error) {
    // If create raced against a successful earlier attempt, verify existence before failing
    try {
      const checkAfter = await getDoc(docRef);
      if (checkAfter.exists()) {
        removePendingInquiry(clean.id);
        return {
          ...clean,
          pendingSync: false,
        };
      }
    } catch {
      // Fall through to error handler
    }
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION}/${clean.id}`);
  }
}

export async function saveConsultationInquiryWithRetry(
  inquiry: ConsultationInquiry
): Promise<ConsultationInquiry | null> {
  enqueuePendingInquiry(inquiry);
  for (let i = 0; i < SAVE_RETRY_DELAYS_MS.length; i += 1) {
    const delay = SAVE_RETRY_DELAYS_MS[i];
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    try {
      const latestQueued = getPendingInquiries().find((item) => item.id === inquiry.id);
      const saved = await saveConsultationInquiry(latestQueued || inquiry);
      return saved;
    } catch {
      // Keep item in pending outbox and retry
    }
  }
  return null;
}

let flushInProgress = false;

export async function flushPendingInquiries(): Promise<string[]> {
  if (flushInProgress) return [];
  const pending = getPendingInquiries();
  if (pending.length === 0) return [];

  flushInProgress = true;
  const syncedIds: string[] = [];
  try {
    for (const item of pending) {
      try {
        await saveConsultationInquiry(item);
        syncedIds.push(item.id);
      } catch {
        // Leave in outbox for the next flush attempt
      }
    }
    return syncedIds;
  } finally {
    flushInProgress = false;
  }
}

export async function fetchConsultationInquiries(): Promise<ConsultationInquiry[]> {
  try {
    let snap;
    try {
      const q = query(
        collection(db, COLLECTION),
        orderBy('createdAtTs', 'desc'),
        limit(200)
      );
      snap = await getDocs(q);
    } catch (orderErr) {
      const msg = orderErr instanceof Error ? orderErr.message : String(orderErr);
      if (
        msg.includes('index') ||
        msg.includes('failed-precondition') ||
        msg.includes('FAILED_PRECONDITION')
      ) {
        snap = await getDocs(query(collection(db, COLLECTION), limit(200)));
      } else {
        throw orderErr;
      }
    }

    const items: { inquiry: ConsultationInquiry; sortMs: number }[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const rawStatus = data?.status;
      const status: ConsultationInquiry['status'] =
        rawStatus === 'contacted' || rawStatus === 'completed' ? rawStatus : 'pending';
      const inquiryType: 'lesson' | 'production' =
        data?.inquiryType === 'production' ? 'production' : 'lesson';
      const ts = data?.createdAtTs;
      const sortMs = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;

      items.push({
        sortMs,
        inquiry: {
          id: String(data?.id || docSnap.id),
          inquiryType,
          name: String(data?.name || ''),
          phone: String(data?.phone || ''),
          email: String(data?.email || ''),
          courseId: String(data?.courseId || ''),
          daw: String(data?.daw || ''),
          genre: String(data?.genre || ''),
          experienceLevel: String(data?.experienceLevel || ''),
          message: String(data?.message || ''),
          createdAt: String(data?.createdAt || ''),
          status,
          emailStatus: normalizeEmailStatus(data?.emailStatus),
          emailNote: typeof data?.emailNote === 'string' ? data.emailNote : '',
          emailSentAt: typeof data?.emailSentAt === 'string' ? data.emailSentAt : '',
          pendingSync: false,
        },
      });
    });
    items.sort((a, b) => b.sortMs - a.sortMs || b.inquiry.id.localeCompare(a.inquiry.id));
    return items.map((item) => item.inquiry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION);
  }
}

export async function updateConsultationInquiryStatus(
  id: string,
  status: ConsultationInquiry['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, COLLECTION, id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION}/${id}`);
  }
}

export async function updateConsultationEmailStatus(
  id: string,
  emailStatus: 'pending' | 'sent' | 'failed',
  emailNote: string,
  emailSentAt?: string
): Promise<void> {
  const safeNote = safeString(emailNote, 240);
  const safeSentAt = safeString(emailSentAt, 40);
  updatePendingInquiryEmailLocal(id, emailStatus, safeNote, safeSentAt);

  try {
    await updateDoc(doc(db, COLLECTION, id), {
      emailStatus,
      emailNote: safeNote,
      ...(safeSentAt ? { emailSentAt: safeSentAt } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION}/${id}`);
  }
}

export async function deleteConsultationInquiry(id: string): Promise<void> {
  removePendingInquiry(id);
  try {
    await deleteDoc(doc(db, COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION}/${id}`);
  }
}
