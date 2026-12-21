import { doc, getDocFromServer, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ProducerCredit, SeoConfig, SiteContent } from '../types';

const COLLECTION = 'site_settings';

function safeString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value : '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

export interface PersistedContentSettings extends SiteContent {
  aboutVisible?: boolean;
}

export async function fetchSiteContentSettings(): Promise<PersistedContentSettings | null> {
  const ref = doc(db, COLLECTION, 'content');
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      studioName: String(data.studioName || ''),
      studioSubName: String(data.studioSubName || ''),
      heroHeadline: String(data.heroHeadline || ''),
      heroSubheadline: String(data.heroSubheadline || ''),
      heroHighlightBadge: String(data.heroHighlightBadge || ''),
      producerName: String(data.producerName || ''),
      producerRole: String(data.producerRole || ''),
      producerBio: String(data.producerBio || ''),
      producerQuote: String(data.producerQuote || ''),
      studioPhilosophy: String(data.studioPhilosophy || ''),
      studioEquipment: Array.isArray(data.studioEquipment)
        ? data.studioEquipment.map((item: unknown) => String(item || '')).filter(Boolean)
        : [],
      contactPhone: String(data.contactPhone || ''),
      contactEmail: String(data.contactEmail || ''),
      kakaoId: String(data.kakaoId || ''),
      studioAddress: String(data.studioAddress || ''),
      transitInfo: String(data.transitInfo || ''),
      instagramUrl: String(data.instagramUrl || ''),
      youtubeUrl: String(data.youtubeUrl || ''),
      soundcloudUrl: String(data.soundcloudUrl || ''),
      aboutVisible: Boolean(data.aboutVisible),
    };
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      const data = cached.data();
      return {
        studioName: String(data.studioName || ''),
        studioSubName: String(data.studioSubName || ''),
        heroHeadline: String(data.heroHeadline || ''),
        heroSubheadline: String(data.heroSubheadline || ''),
        heroHighlightBadge: String(data.heroHighlightBadge || ''),
        producerName: String(data.producerName || ''),
        producerRole: String(data.producerRole || ''),
        producerBio: String(data.producerBio || ''),
        producerQuote: String(data.producerQuote || ''),
        studioPhilosophy: String(data.studioPhilosophy || ''),
        studioEquipment: Array.isArray(data.studioEquipment)
          ? data.studioEquipment.map((item: unknown) => String(item || '')).filter(Boolean)
          : [],
        contactPhone: String(data.contactPhone || ''),
        contactEmail: String(data.contactEmail || ''),
        kakaoId: String(data.kakaoId || ''),
        studioAddress: String(data.studioAddress || ''),
        transitInfo: String(data.transitInfo || ''),
        instagramUrl: String(data.instagramUrl || ''),
        youtubeUrl: String(data.youtubeUrl || ''),
        soundcloudUrl: String(data.soundcloudUrl || ''),
        aboutVisible: Boolean(data.aboutVisible),
      };
    } catch {
      return null;
    }
  }
}

export async function saveSiteContentSettings(
  content: SiteContent,
  aboutVisible: boolean
): Promise<void> {
  const equipment = (content.studioEquipment || [])
    .map((eq) => safeString(eq.trim(), 200))
    .filter(Boolean)
    .slice(0, 30);

  const payload = {
    settingId: 'content',
    studioName: safeString(content.studioName, 120),
    studioSubName: safeString(content.studioSubName, 120),
    heroHeadline: safeString(content.heroHeadline, 200),
    heroSubheadline: safeString(content.heroSubheadline, 500),
    heroHighlightBadge: safeString(content.heroHighlightBadge, 120),
    producerName: safeString(content.producerName, 120),
    producerRole: safeString(content.producerRole, 120),
    producerBio: safeString(content.producerBio, 2000),
    producerQuote: safeString(content.producerQuote, 500),
    studioPhilosophy: safeString(content.studioPhilosophy, 2000),
    studioEquipment: equipment,
    contactPhone: safeString(content.contactPhone, 60),
    contactEmail: safeString(content.contactEmail, 120),
    kakaoId: safeString(content.kakaoId, 120),
    studioAddress: safeString(content.studioAddress, 300),
    transitInfo: safeString(content.transitInfo, 200),
    instagramUrl: safeString(content.instagramUrl, 300),
    youtubeUrl: safeString(content.youtubeUrl, 300),
    soundcloudUrl: safeString(content.soundcloudUrl, 300),
    aboutVisible: Boolean(aboutVisible),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTION, 'content'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION}/content`);
  }
}

export async function fetchCreditsSettings(): Promise<ProducerCredit[] | null> {
  const ref = doc(db, COLLECTION, 'credits');
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!Array.isArray(data.items)) return null;
    return data.items.map((item: Record<string, unknown>) => ({
      year: String(item?.year || ''),
      title: String(item?.title || ''),
      role: String(item?.role || ''),
      artistOrProject: String(item?.artistOrProject || ''),
    }));
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      const data = cached.data();
      if (!Array.isArray(data.items)) return null;
      return data.items.map((item: Record<string, unknown>) => ({
        year: String(item?.year || ''),
        title: String(item?.title || ''),
        role: String(item?.role || ''),
        artistOrProject: String(item?.artistOrProject || ''),
      }));
    } catch {
      return null;
    }
  }
}

export async function saveCreditsSettings(credits: ProducerCredit[]): Promise<void> {
  const items = credits.slice(0, 100).map((cr) => ({
    year: safeString(cr.year, 20),
    title: safeString(cr.title, 200),
    role: safeString(cr.role, 120),
    artistOrProject: safeString(cr.artistOrProject, 200),
  }));

  try {
    await setDoc(doc(db, COLLECTION, 'credits'), {
      settingId: 'credits',
      items,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION}/credits`);
  }
}

export async function fetchSeoSettings(): Promise<SeoConfig | null> {
  const ref = doc(db, COLLECTION, 'seo');
  const mapDoc = (data: Record<string, unknown>): SeoConfig => ({
    metaTitle: String(data.metaTitle || ''),
    metaDescription: String(data.metaDescription || ''),
    ogImageUrl: String(data.ogImageUrl || ''),
    keywords: String(data.keywords || ''),
    siteName: typeof data.siteName === 'string' ? data.siteName : '',
    canonicalUrl: typeof data.canonicalUrl === 'string' ? data.canonicalUrl : '',
    ogImageAlt: typeof data.ogImageAlt === 'string' ? data.ogImageAlt : '',
  });
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    return mapDoc(snap.data());
  } catch {
    try {
      const cached = await getDoc(ref);
      if (!cached.exists()) return null;
      return mapDoc(cached.data());
    } catch {
      return null;
    }
  }
}

export async function saveSeoSettings(seo: SeoConfig): Promise<void> {
  const payload = {
    settingId: 'seo',
    metaTitle: safeString(seo.metaTitle, 200),
    metaDescription: safeString(seo.metaDescription, 500),
    ogImageUrl: safeString(seo.ogImageUrl, 250000),
    keywords: safeString(seo.keywords, 500),
    siteName: safeString(seo.siteName, 80),
    canonicalUrl: safeString(seo.canonicalUrl, 240),
    ogImageAlt: safeString(seo.ogImageAlt, 160),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTION, 'seo'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION}/seo`);
  }
}
