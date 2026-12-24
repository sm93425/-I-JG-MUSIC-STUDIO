/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, Suspense, lazy } from 'react';
import {
  INITIAL_CURRICULUM,
  INITIAL_POSTS,
  INITIAL_PRODUCER_CREDITS,
  INITIAL_SEO,
  INITIAL_SITE_CONTENT,
  INITIAL_THEME,
  INITIAL_AUDIO_TRACKS,
  INITIAL_INQUIRIES,
  INITIAL_HOMEPAGE_CONFIG,
} from './data/initialData';
import { INITIAL_RELEASES } from './data/releasesData';
import {
  ConsultationInquiry,
  CurriculumCourse,
  HomepageConfig,
  Post,
  ProducerCredit,
  ReleaseCategory,
  ReleaseItem,
  SeoConfig,
  SiteContent,
  ThemeConfig,
} from './types';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { AudioPlayer } from './components/AudioPlayer';
import { PricingSection } from './components/PricingSection';
import { BlogReviews } from './components/BlogReviews';
import { ContactSection } from './components/ContactSection';
import { CustomSectionRenderer } from './components/CustomSectionRenderer';
import { Footer } from './components/Footer';
import { About } from './components/About';
import { EventPopupModal } from './components/EventPopupModal';
import { recordWebsiteVisit } from './utils/visitorCounter';
import {
  flushPendingInquiries,
  saveConsultationInquiryWithRetry,
  updateConsultationEmailStatus,
} from './utils/inquiriesStore';
import {
  DEFAULT_PRIMARY_EMAIL,
  sendInquiryEmailNotification,
} from './utils/inquiryNotifier';
import {
  fetchCreditsSettings,
  fetchSeoSettings,
  fetchSiteContentSettings,
} from './utils/siteSettingsStore';
import {
  fetchHomepageSettings,
  fetchSyncedReleases,
  fetchThemeSettings,
} from './utils/siteDataStore';

const upsertMetaTag = (
  selector: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
) => {
  if (!content) return;
  let tag = document.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
};

const getTodayDateKey = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const AdminModal = lazy(() =>
  import('./components/AdminModal').then((mod) => ({ default: mod.AdminModal }))
);

const mergeHomepageConfig = (saved: Partial<HomepageConfig> | null): HomepageConfig => {
  if (!saved) return INITIAL_HOMEPAGE_CONFIG;
  return {
    sectionOrder: saved.sectionOrder || INITIAL_HOMEPAGE_CONFIG.sectionOrder,
    customCategories: saved.customCategories || INITIAL_HOMEPAGE_CONFIG.customCategories,
    portfolioCategories:
      saved.portfolioCategories || INITIAL_HOMEPAGE_CONFIG.portfolioCategories,
    sections: { ...INITIAL_HOMEPAGE_CONFIG.sections, ...(saved.sections || {}) },
    navLabels: (() => {
      const mergedNav = { ...INITIAL_HOMEPAGE_CONFIG.navLabels, ...(saved.navLabels || {}) };
      if (mergedNav.topCta === '레슨 상담 신청') {
        mergedNav.topCta = '방문 상담 예약';
      }
      return mergedNav;
    })(),
    hero: { ...INITIAL_HOMEPAGE_CONFIG.hero, ...(saved.hero || {}) },
    portfolio: { ...INITIAL_HOMEPAGE_CONFIG.portfolio, ...(saved.portfolio || {}) },
    lessonPricing: (() => {
      const merged = {
        ...INITIAL_HOMEPAGE_CONFIG.lessonPricing,
        ...(saved.lessonPricing || {}),
        plans: saved.lessonPricing?.plans || INITIAL_HOMEPAGE_CONFIG.lessonPricing.plans,
      };
      if (merged.subtitle === '제이지뮤직스튜디오의 1:1 개인 레슨 수업 금액을 안내해 드립니다.') {
        merged.subtitle = INITIAL_HOMEPAGE_CONFIG.lessonPricing.subtitle;
      }
      if (merged.footnotePrimary === '※ 월 수강료는 주 1회, 월 4회 기준입니다. 원데이 클래스는 별도입니다.') {
        merged.footnotePrimary = INITIAL_HOMEPAGE_CONFIG.lessonPricing.footnotePrimary;
      }
      return merged;
    })(),
    productionPricing: (() => {
      const merged = {
        ...INITIAL_HOMEPAGE_CONFIG.productionPricing,
        ...(saved.productionPricing || {}),
        services:
          saved.productionPricing?.services || INITIAL_HOMEPAGE_CONFIG.productionPricing.services,
      };
      if (merged.cardBadge === '현업 프로 사운드') {
        merged.cardBadge = '';
      }
      if (merged.subtitle === '제이지뮤직스튜디오의 음원 제작 및 편곡 표준 견적을 안내해 드립니다.') {
        merged.subtitle = INITIAL_HOMEPAGE_CONFIG.productionPricing.subtitle;
      }
      merged.services = merged.services.map((svc) => {
        if (svc.id === 'svc-1') {
          return {
            ...svc,
            note:
              svc.note === '작·편곡부터 믹싱/마스터링까지 풀 프로덕션'
                ? '작˙편곡부터 믹싱/마스터링까지\n풀 프로덕션'
                : svc.note,
            price: svc.price === '1,200,000원~' ? '상담 문의' : svc.price,
            priceNote: svc.price === '1,200,000원~' ? undefined : svc.priceNote,
          };
        }
        if (svc.id === 'svc-2') {
          return {
            ...svc,
            note: svc.note === '메인 멜로디 및 트랙 작곡' ? '메인 멜로디 작곡' : svc.note,
            price: svc.price === '500,000원~' ? '상담 문의' : svc.price,
            priceNote: svc.price === '500,000원~' ? undefined : svc.priceNote,
          };
        }
        if (svc.id === 'svc-3') {
          return {
            ...svc,
            note: svc.note === '장르별 상업 음원 표준 편곡' ? '장르별 음원 편곡' : svc.note,
            price: svc.price === '500,000원~' ? '상담 문의' : svc.price,
            priceNote: svc.price === '500,000원~' ? undefined : svc.priceNote,
          };
        }
        if (
          svc.id === 'svc-4' &&
          (svc.note === '가요 4분 기준 정밀 오케스트레이션' || svc.note === '가요 4분 기준 RMO 편곡')
        ) {
          return { ...svc, note: '가요 RMO 편곡' };
        }
        if (
          svc.id === 'svc-5' &&
          (svc.note === '가요 4분 기준 어쿠스틱/EP 반주' || svc.note === '가요 4분 기준 피아노 편곡')
        ) {
          return { ...svc, note: '가요 피아노 편곡' };
        }
        return svc;
      });
      return merged;
    })(),
    lessonSection: (() => {
      const merged = {
        ...INITIAL_HOMEPAGE_CONFIG.lessonSection,
        ...(saved.lessonSection || {}),
        cards: saved.lessonSection?.cards || INITIAL_HOMEPAGE_CONFIG.lessonSection.cards,
      };
      merged.cards = merged.cards.map((card) => {
        if (
          card.id === 'card-2' &&
          card.description ===
            '작은 차이가 모여 하나의 완성도를 만듭니다.\n사운드의 질감과 공간감, 섬세한 표현까지 음악의 디테일을 깊이 있게 다룹니다.'
        ) {
          return {
            ...card,
            description:
              '작은 차이가 모여 하나의 완성도를 만듭니다.\n사운드의 질감과 공간감, 섬세한 표현까지\n음악의 디테일을 깊이 있게 다룹니다.',
          };
        }
        return card;
      });
      return merged;
    })(),
    contactSection: (() => {
      const mergedContact = {
        ...INITIAL_HOMEPAGE_CONFIG.contactSection,
        ...(saved.contactSection || {}),
        lessonCourses:
          saved.contactSection?.lessonCourses || INITIAL_HOMEPAGE_CONFIG.contactSection.lessonCourses,
        productionTypes:
          saved.contactSection?.productionTypes ||
          INITIAL_HOMEPAGE_CONFIG.contactSection.productionTypes,
        experienceLevels:
          saved.contactSection?.experienceLevels ||
          INITIAL_HOMEPAGE_CONFIG.contactSection.experienceLevels,
      } as typeof INITIAL_HOMEPAGE_CONFIG.contactSection & Record<string, unknown>;
      // Strip removed legacy notification fields from stale caches
      delete mergedContact.secondaryNotificationEmail;
      delete mergedContact.notificationPhone;
      if (
        typeof mergedContact.notificationEmail === 'string' &&
        /jgmusicst(ud|du)io1026@gmail\.com/i.test(mergedContact.notificationEmail)
      ) {
        mergedContact.notificationEmail = INITIAL_HOMEPAGE_CONFIG.contactSection.notificationEmail;
      }
      return mergedContact;
    })(),
    footerSection: (() => {
      const mergedFooter = {
        ...INITIAL_HOMEPAGE_CONFIG.footerSection,
        ...(saved.footerSection || {}),
      };
      if (mergedFooter.businessInfo === '제이지뮤직스튜디오(JG MUSIC STUDIO) · 대표 : 장성민') {
        mergedFooter.businessInfo = INITIAL_HOMEPAGE_CONFIG.footerSection.businessInfo;
      }
      return mergedFooter;
    })(),
    eventPopup: INITIAL_HOMEPAGE_CONFIG.eventPopup
      ? {
          ...INITIAL_HOMEPAGE_CONFIG.eventPopup,
          ...(saved.eventPopup || {}),
        }
      : saved.eventPopup,
  };
};

export default function App() {
  // --- Persistent States from LocalStorage ---
  const [theme, setTheme] = useState<ThemeConfig>(() => {
    try {
      const saved = localStorage.getItem('jz_theme');
      return saved ? { ...INITIAL_THEME, ...JSON.parse(saved) } : INITIAL_THEME;
    } catch {
      return INITIAL_THEME;
    }
  });

  const [siteContent, setSiteContent] = useState<SiteContent>(() => {
    try {
      const saved = localStorage.getItem('jz_site_content');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed.heroHeadline === '아이디어가 완전한 트랙이 되는 곳.' ||
          parsed.heroHeadline === 'MAKE YOUR OWN MUSIC,'
        ) {
          parsed.heroHeadline = 'MAKE YOUR OWN MUSIC';
        }
        return { ...INITIAL_SITE_CONTENT, ...parsed };
      }
      return INITIAL_SITE_CONTENT;
    } catch {
      return INITIAL_SITE_CONTENT;
    }
  });

  const [releases, setReleases] = useState<ReleaseItem[]>(() => {
    try {
      const saved = localStorage.getItem('jz_releases');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      return INITIAL_RELEASES;
    } catch {
      return INITIAL_RELEASES;
    }
  });

  const [homepageConfig, setHomepageConfig] = useState<HomepageConfig>(() => {
    try {
      const saved = localStorage.getItem('jz_homepage_config');
      return saved ? mergeHomepageConfig(JSON.parse(saved)) : INITIAL_HOMEPAGE_CONFIG;
    } catch {
      return INITIAL_HOMEPAGE_CONFIG;
    }
  });

  const [posts, setPosts] = useState<Post[]>(() => {
    try {
      const saved = localStorage.getItem('jz_posts');
      return saved ? JSON.parse(saved) : INITIAL_POSTS;
    } catch {
      return INITIAL_POSTS;
    }
  });

  const [credits, setCredits] = useState<ProducerCredit[]>(() => {
    try {
      const saved = localStorage.getItem('jz_credits');
      return saved ? JSON.parse(saved) : INITIAL_PRODUCER_CREDITS;
    } catch {
      return INITIAL_PRODUCER_CREDITS;
    }
  });

  const [courses, setCourses] = useState<CurriculumCourse[]>(() => {
    try {
      const saved = localStorage.getItem('jz_curriculum');
      return saved ? JSON.parse(saved) : INITIAL_CURRICULUM;
    } catch {
      return INITIAL_CURRICULUM;
    }
  });

  const [seo, setSeo] = useState<SeoConfig>(() => {
    try {
      const saved = localStorage.getItem('jz_seo');
      if (!saved) return INITIAL_SEO;
      const parsed = JSON.parse(saved) as Partial<SeoConfig>;
      const isStale = (val?: string) =>
        typeof val === 'string' && /JZ\s*Music|홍대/i.test(val);
      return {
        ...INITIAL_SEO,
        ...parsed,
        metaTitle:
          parsed.metaTitle && !isStale(parsed.metaTitle)
            ? parsed.metaTitle
            : INITIAL_SEO.metaTitle,
        metaDescription:
          parsed.metaDescription && !isStale(parsed.metaDescription)
            ? parsed.metaDescription
            : INITIAL_SEO.metaDescription,
        keywords:
          parsed.keywords && !isStale(parsed.keywords)
            ? parsed.keywords
            : INITIAL_SEO.keywords,
        siteName:
          parsed.siteName && !isStale(parsed.siteName)
            ? parsed.siteName
            : INITIAL_SEO.siteName,
        ogImageUrl:
          parsed.ogImageUrl && !/search\.pstatic\.net/i.test(parsed.ogImageUrl)
            ? parsed.ogImageUrl
            : INITIAL_SEO.ogImageUrl,
      };
    } catch {
      return INITIAL_SEO;
    }
  });

  const [inquiries, setInquiries] = useState<ConsultationInquiry[]>(() => {
    try {
      const saved = localStorage.getItem('jz_inquiries');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (inq: ConsultationInquiry) =>
            !(inq.id === 'inq-1' && inq.name === '최현우') &&
            !(inq.id === 'inq-2' && inq.name === '박서연')
        )
        .map((inq: ConsultationInquiry) => {
          if (
            typeof inq.emailNote === 'string' &&
            /jgmusicst(?:ud|du)io1026@gmail\.com/i.test(inq.emailNote)
          ) {
            return {
              ...inq,
              emailNote: inq.emailNote
                .split(/\s*\/\s*/)
                .filter((part) => !/jgmusicst(?:ud|du)io1026@gmail\.com/i.test(part))
                .join(' / ')
                .trim(),
            };
          }
          return inq;
        });
    } catch {
      return INITIAL_INQUIRIES;
    }
  });

  // UI state
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [hasLoadedAdmin, setHasLoadedAdmin] = useState(() => {
    try {
      return sessionStorage.getItem('jz_admin_auth') === 'true';
    } catch {
      return false;
    }
  });
  const [selectedCourseForConsult, setSelectedCourseForConsult] = useState<string>('');
  const [selectedReleaseCategory, setSelectedReleaseCategory] = useState<ReleaseCategory>('ALL');
  const [isPortfolioExpanded, setIsPortfolioExpanded] = useState<boolean>(false);
  const [activeInquiryType, setActiveInquiryType] = useState<'lesson' | 'production'>('lesson');
  const [isEventPopupOpen, setIsEventPopupOpen] = useState<boolean>(() => {
    try {
      if (homepageConfig.eventPopup?.enabled === false) return false;
      return localStorage.getItem('jz_event_popup_hide_date') !== getTodayDateKey();
    } catch {
      return true;
    }
  });

  const [aboutVisible, setAboutVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem('jz_about_visible') === 'true';
    } catch {
      return false;
    }
  });

  // Record daily/total/detailed visitor analytics on homepage entry
  useEffect(() => {
    void recordWebsiteVisit();
  }, []);

  // Automatically flush any unsynced consultation inquiries saved in the local outbox
  useEffect(() => {
    const syncPending = async () => {
      const syncedIds = await flushPendingInquiries();
      if (syncedIds.length > 0) {
        const syncedSet = new Set(syncedIds);
        setInquiries((prev) =>
          prev.map((item) =>
            syncedSet.has(item.id) ? { ...item, pendingSync: false } : item
          )
        );
      }
    };

    void syncPending();
    const handleOnline = () => void syncPending();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncPending();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Hydrate ALL admin-managed site data (releases, homepageConfig, theme, content, credits, seo) from Firestore
  useEffect(() => {
    let active = true;
    const hydrateAllSiteData = async () => {
      const [
        remoteReleases,
        remoteHomepage,
        remoteTheme,
        remoteContent,
        remoteCredits,
        remoteSeo,
      ] = await Promise.all([
        fetchSyncedReleases(INITIAL_RELEASES),
        fetchHomepageSettings(),
        fetchThemeSettings(),
        fetchSiteContentSettings(),
        fetchCreditsSettings(),
        fetchSeoSettings(),
      ]);
      if (!active) return;

      if (remoteReleases && Array.isArray(remoteReleases)) {
        setReleases(remoteReleases);
      }
      if (remoteHomepage) {
        setHomepageConfig(mergeHomepageConfig(remoteHomepage));
      }
      if (remoteTheme) {
        setTheme((prev) => ({ ...prev, ...remoteTheme }));
      }
      if (remoteContent) {
        const { aboutVisible: remoteAboutVisible, ...contentFields } = remoteContent;
        setSiteContent((prev) => ({
          ...prev,
          ...contentFields,
          studioEquipment:
            contentFields.studioEquipment && contentFields.studioEquipment.length > 0
              ? contentFields.studioEquipment
              : prev.studioEquipment,
        }));
        if (typeof remoteAboutVisible === 'boolean') {
          setAboutVisible(remoteAboutVisible);
        }
      }
      if (remoteCredits && Array.isArray(remoteCredits)) {
        setCredits(remoteCredits);
      }
      if (remoteSeo) {
        setSeo((prev) => ({
          ...prev,
          ...remoteSeo,
        }));
      }
    };
    void hydrateAllSiteData();
    return () => {
      active = false;
    };
  }, []);

  // --- Auto-persist effects ---
  useEffect(() => {
    localStorage.setItem('jz_theme', JSON.stringify(theme));
    const desktopScale = (theme.fontSizeScale ?? 100) / 100;
    const mobileScale = (theme.mobileFontSizeScale ?? 100) / 100;
    document.documentElement.style.setProperty('--font-scale-desktop', String(desktopScale));
    document.documentElement.style.setProperty('--font-scale-mobile', String(mobileScale));
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('jz_site_content', JSON.stringify(siteContent));
  }, [siteContent]);

  useEffect(() => {
    try {
      localStorage.setItem('jz_releases', JSON.stringify(releases));
    } catch (err) {
      console.error('Failed to save releases to localStorage:', err);
    }
  }, [releases]);

  useEffect(() => {
    try {
      localStorage.setItem('jz_homepage_config', JSON.stringify(homepageConfig));
    } catch (err) {
      console.error('Failed to save homepageConfig to localStorage:', err);
    }
  }, [homepageConfig]);

  useEffect(() => {
    localStorage.setItem('jz_posts', JSON.stringify(posts));
  }, [posts]);

  useEffect(() => {
    localStorage.setItem('jz_credits', JSON.stringify(credits));
  }, [credits]);

  useEffect(() => {
    localStorage.setItem('jz_curriculum', JSON.stringify(courses));
  }, [courses]);

  useEffect(() => {
    localStorage.setItem('jz_seo', JSON.stringify(seo));
    const effectiveSiteName = seo.siteName?.trim() || '제이지뮤직스튜디오';
    const effectiveUrl = seo.canonicalUrl?.trim() || 'https://jgmusicstudio.netlify.app/';
    const effectiveImageAlt = seo.ogImageAlt?.trim() || effectiveSiteName;
    const rawImg = seo.ogImageUrl?.trim() || '';
    const isBlockedCrawlerImg =
      /^https?:\/\//i.test(rawImg) &&
      /(search\.pstatic\.net|map\.naver\.com|place\.naver\.com|blog\.naver\.com|instagram\.com\/p\/|youtube\.com\/watch)/i.test(rawImg);

    if (seo.metaTitle) {
      document.title = seo.metaTitle;
    }
    upsertMetaTag('meta[name="description"]', 'name', 'description', seo.metaDescription);
    upsertMetaTag('meta[name="keywords"]', 'name', 'keywords', seo.keywords);
    upsertMetaTag('meta[property="og:site_name"]', 'property', 'og:site_name', effectiveSiteName);
    upsertMetaTag('meta[property="og:title"]', 'property', 'og:title', seo.metaTitle);
    upsertMetaTag('meta[property="og:description"]', 'property', 'og:description', seo.metaDescription);
    upsertMetaTag('meta[property="og:url"]', 'property', 'og:url', effectiveUrl);
    if (rawImg && !/^data:/i.test(rawImg) && !isBlockedCrawlerImg) {
      const absImg = rawImg.startsWith('/')
        ? `${effectiveUrl.replace(/\/+$/, '')}${rawImg}`
        : rawImg;
      upsertMetaTag('meta[property="og:image"]', 'property', 'og:image', absImg);
      if (/^https:\/\//i.test(absImg)) {
        upsertMetaTag('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', absImg);
      }
      upsertMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', absImg);
      if (absImg !== INITIAL_SEO.ogImageUrl) {
        document.querySelector('meta[property="og:image:type"]')?.remove();
        document.querySelector('meta[property="og:image:width"]')?.remove();
        document.querySelector('meta[property="og:image:height"]')?.remove();
      }
      try {
        const ldScript = document.querySelector('script[type="application/ld+json"]');
        if (ldScript?.textContent) {
          const parsedLd = JSON.parse(ldScript.textContent) as Record<string, unknown>;
          if (parsedLd && typeof parsedLd === 'object') {
            parsedLd.image = absImg;
            ldScript.textContent = JSON.stringify(parsedLd, null, 2);
          }
        }
      } catch {
        // leave static JSON-LD intact if parsing fails
      }
    }
    upsertMetaTag('meta[property="og:image:alt"]', 'property', 'og:image:alt', effectiveImageAlt);
    upsertMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', seo.metaTitle);
    upsertMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', seo.metaDescription);

    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', effectiveUrl);
  }, [seo]);

  useEffect(() => {
    try {
      localStorage.setItem('jz_about_visible', aboutVisible ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [aboutVisible]);

  useEffect(() => {
    localStorage.setItem('jz_inquiries', JSON.stringify(inquiries));
  }, [inquiries]);

  // Handle consultation inquiry submit: instant 0ms confirmation, outbox-backed DB save + reliable FormData email
  const handleConsultationSubmit = (
    inquiryData: Omit<ConsultationInquiry, 'id' | 'createdAt' | 'status'>
  ) => {
    const createdAt = new Date().toLocaleString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const newInquiry: ConsultationInquiry = {
      ...inquiryData,
      id: `inq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt,
      status: 'pending',
      emailStatus: 'pending',
      emailNote: '메일 발송 요청 중',
      pendingSync: true,
    };

    // Update local state immediately so the user sees instant completion with ZERO loading wait
    setInquiries((prev) => [newInquiry, ...prev.filter((item) => item.id !== newInquiry.id)]);

    const primaryEmail =
      homepageConfig.contactSection.notificationEmail?.trim() || DEFAULT_PRIMARY_EMAIL;

    // Persist to Firestore with persistent outbox + idempotent backoff retries,
    // and send strictly ONCE to the primary email with zero delay or automatic retries
    const dbSavePromise = saveConsultationInquiryWithRetry(newInquiry).then((saved) => {
      if (saved) {
        setInquiries((prev) =>
          prev.map((item) =>
            item.id === newInquiry.id ? { ...item, pendingSync: false } : item
          )
        );
      }
      return Boolean(saved);
    });

    const emailPromise = sendInquiryEmailNotification(newInquiry, primaryEmail);

    void (async () => {
      const [dbSaved, emailResult] = await Promise.all([dbSavePromise, emailPromise]);

      setInquiries((prev) =>
        prev.map((item) =>
          item.id === newInquiry.id
            ? {
                ...item,
                emailStatus: emailResult.status,
                emailNote: emailResult.note,
                ...(emailResult.sentAt ? { emailSentAt: emailResult.sentAt } : {}),
              }
            : item
        )
      );

      // Persist email delivery status to Firestore and local outbox (best effort)
      try {
        await updateConsultationEmailStatus(
          newInquiry.id,
          emailResult.status,
          emailResult.note,
          emailResult.sentAt
        );
      } catch {
        // Local outbox already updated; inquiry record itself is safely stored
      }
      void dbSaved;
    })();
  };

  // Reset all data to factory initial state
  const handleResetAllData = () => {
    localStorage.removeItem('jz_theme');
    localStorage.removeItem('jz_site_content');
    localStorage.removeItem('jz_releases');
    localStorage.removeItem('jz_homepage_config');
    localStorage.removeItem('jz_posts');
    localStorage.removeItem('jz_credits');
    localStorage.removeItem('jz_curriculum');
    localStorage.removeItem('jz_seo');
    localStorage.removeItem('jz_about_visible');
    localStorage.removeItem('jz_inquiries');

    setTheme(INITIAL_THEME);
    setSiteContent(INITIAL_SITE_CONTENT);
    setReleases(INITIAL_RELEASES);
    setHomepageConfig(INITIAL_HOMEPAGE_CONFIG);
    setPosts(INITIAL_POSTS);
    setCredits(INITIAL_PRODUCER_CREDITS);
    setCourses(INITIAL_CURRICULUM);
    setSeo(INITIAL_SEO);
    setAboutVisible(false);
    setInquiries(INITIAL_INQUIRIES);
  };

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourseForConsult(courseId);
    const element = document.getElementById('contact');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const scrollToContact = (type?: 'lesson' | 'production') => {
    if (type) {
      setActiveInquiryType(type);
    }
    const targetId = type === 'production' ? 'work-contact' : 'contact';
    const element = document.getElementById(targetId) || document.getElementById('contact');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const scrollToPortfolio = () => {
    const element = document.getElementById('portfolio');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Dynamically select font class
  const fontClass =
    theme.fontFamily === 'serif'
      ? "font-['Noto_Serif_KR',Georgia,serif]"
      : theme.fontFamily === 'mono'
      ? "font-['JetBrains_Mono','Noto_Sans_KR',monospace]"
      : theme.fontFamily === 'ibm'
      ? "font-['IBM_Plex_Sans_KR','Plus_Jakarta_Sans',sans-serif]"
      : "font-['Plus_Jakarta_Sans','Noto_Sans_KR',sans-serif]";

  const {
    sections,
    sectionOrder = INITIAL_HOMEPAGE_CONFIG.sectionOrder,
    customCategories = [],
  } = homepageConfig;

  const renderSectionById = (sectionId: string) => {
    switch (sectionId) {
      case 'hero':
        return (
          sections.heroVisible && (
            <Hero
              key="hero"
              content={siteContent}
              homepageConfig={homepageConfig}
              onOpenConsultation={() => scrollToContact('lesson')}
              onScrollToPortfolio={scrollToPortfolio}
            />
          )
        );
      case 'portfolio':
        return (
          sections.portfolioVisible && (
            <AudioPlayer
              key="portfolio"
              tracks={INITIAL_AUDIO_TRACKS}
              releases={releases}
              homepageConfig={homepageConfig}
              selectedCategory={selectedReleaseCategory}
              onSelectCategory={setSelectedReleaseCategory}
              isExpanded={isPortfolioExpanded}
              onToggleExpand={setIsPortfolioExpanded}
            />
          )
        );
      case 'pricing':
        return (
          sections.pricingVisible && (
            <PricingSection
              key="pricing"
              homepageConfig={homepageConfig}
              showLessonPricing={true}
              showProductionPricing={false}
              onScrollToContact={scrollToContact}
            />
          )
        );
      case 'productionPricing':
        return (
          sections.productionPricingVisible && (
            <PricingSection
              key="productionPricing"
              homepageConfig={homepageConfig}
              showLessonPricing={false}
              showProductionPricing={true}
              onScrollToContact={scrollToContact}
            />
          )
        );
      case 'lesson':
        return (
          sections.lessonVisible && (
            <BlogReviews
              key="lesson"
              posts={posts}
              content={siteContent}
              homepageConfig={homepageConfig}
              onScrollToContact={() => scrollToContact('lesson')}
              onSelectCourse={handleSelectCourse}
            />
          )
        );
      case 'contact':
        return (
          sections.contactVisible && (
            <ContactSection
              key="contact"
              content={siteContent}
              courses={courses}
              homepageConfig={homepageConfig}
              selectedCourseId={selectedCourseForConsult}
              activeInquiryType={activeInquiryType}
              onInquiryTypeChange={setActiveInquiryType}
              onSubmitInquiry={handleConsultationSubmit}
            />
          )
        );
      default: {
        const customSec = customCategories.find((c) => c.id === sectionId);
        if (!customSec || !customSec.visible) return null;
        return (
          <CustomSectionRenderer
            key={customSec.id}
            section={customSec}
            onScrollToContact={scrollToContact}
          />
        );
      }
    }
  };

  return (
    <div
      className={`min-h-screen w-full overflow-x-clip text-neutral-200 transition-colors duration-300 ${fontClass}`}
      style={{ backgroundColor: theme.backgroundColor }}
    >
      {/* GNB Navigation Bar */}
      <Navbar
        content={siteContent}
        releases={releases}
        homepageConfig={homepageConfig}
        onOpenAdmin={() => {
          setHasLoadedAdmin(true);
          setIsAdminOpen(true);
        }}
        onOpenConsultation={() => scrollToContact('lesson')}
        selectedCategory={selectedReleaseCategory}
        onSelectCategory={(cat) => {
          setSelectedReleaseCategory(cat);
          setIsPortfolioExpanded(true);
        }}
      />

      {/* Ordered Homepage Sections (Built-in + Custom Categories) */}
      {sectionOrder.map((secId) => renderSectionById(secId))}

      {/* Optional Producer & Credits Section (toggled from Admin Dashboard) */}
      {aboutVisible && <About content={siteContent} credits={credits} />}

      {/* Footer */}
      {sections.footerVisible && (
        <Footer
          content={siteContent}
          homepageConfig={homepageConfig}
        />
      )}

      {/* Event Promo Popup */}
      {homepageConfig.eventPopup && homepageConfig.eventPopup.enabled && (
        <EventPopupModal
          isOpen={isEventPopupOpen}
          config={homepageConfig.eventPopup}
          onClose={() => setIsEventPopupOpen(false)}
          onDismissToday={() => {
            try {
              localStorage.setItem('jz_event_popup_hide_date', getTodayDateKey());
            } catch {
              // ignore storage errors
            }
            setIsEventPopupOpen(false);
          }}
          onAction={() => {
            setIsEventPopupOpen(false);
            scrollToContact('production');
          }}
        />
      )}

      {/* Full Integrated Admin Dashboard Modal (Code-split & loaded on demand) */}
      {(hasLoadedAdmin || isAdminOpen) && (
        <Suspense fallback={null}>
          <AdminModal
            isOpen={isAdminOpen}
            onClose={() => setIsAdminOpen(false)}
            releases={releases}
            setReleases={setReleases}
            homepageConfig={homepageConfig}
            setHomepageConfig={setHomepageConfig}
            theme={theme}
            setTheme={setTheme}
            content={siteContent}
            setContent={setSiteContent}
            credits={credits}
            setCredits={setCredits}
            courses={courses}
            setCourses={setCourses}
            seo={seo}
            setSeo={setSeo}
            aboutVisible={aboutVisible}
            setAboutVisible={setAboutVisible}
            inquiries={inquiries}
            setInquiries={setInquiries}
            onResetAllData={handleResetAllData}
          />
        </Suspense>
      )}
    </div>
  );
}
