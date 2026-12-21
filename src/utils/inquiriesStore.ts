import {
  collection,
  deleteDoc,
  doc,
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

function safeString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value.trim() : '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

export async function saveConsultationInquiry(
  inquiry: ConsultationInquiry
): Promise<ConsultationInquiry> {
  const id = safeString(inquiry.id, 64) || `inq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inquiryType: 'lesson' | 'production' =
    inquiry.inquiryType === 'production' ? 'production' : 'lesson';

  const payload = {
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
    status: 'pending' as const,
    createdAtTs: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTION, id), payload);
    return {
      ...inquiry,
      id,
      inquiryType,
      name: payload.name,
      phone: payload.phone,
      email: payload.email,
      courseId: payload.courseId,
      daw: payload.daw,
      genre: payload.genre,
      experienceLevel: payload.experienceLevel,
      message: payload.message,
      createdAt: payload.createdAt,
      status: 'pending',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION}/${id}`);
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
      if (msg.includes('index') || msg.includes('failed-precondition') || msg.includes('FAILED_PRECONDITION')) {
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
      const sortMs =
        ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;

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

export async function deleteConsultationInquiry(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION}/${id}`);
  }
}
