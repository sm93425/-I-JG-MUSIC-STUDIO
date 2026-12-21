import React, { useState, useEffect } from 'react';
import {
  X,
  Lock,
  Type,
  KeyRound,
  Edit3,
  Globe,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  Disc,
  LayoutGrid,
  Search,
  ArrowUp,
  ArrowDown,
  Upload,
  Eye,
  EyeOff,
  ArrowRight,
  Music,
  Film,
  Sparkles,
  Check,
  FolderPlus,
  GraduationCap,
  Briefcase,
  Layers,
  Users,
  BarChart3,
  RefreshCw,
  TrendingUp,
  Calendar,
  GripVertical,
  ArrowUpDown,
  ChevronsUp,
  ChevronsDown,
  Clock,
  Link2,
  Monitor,
  Smartphone,
  Tablet,
  ExternalLink,
  Cloud,
  Mail,
  Send,
} from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { fetchVisitorStats, VisitorStatsSummary } from '../utils/visitorCounter';
import {
  deleteConsultationInquiry,
  fetchConsultationInquiries,
  flushPendingInquiries,
  getPendingInquiries,
  saveConsultationInquiry,
  updateConsultationEmailStatus,
  updateConsultationInquiryStatus,
} from '../utils/inquiriesStore';
import {
  buildInquiryCopyText,
  buildKakaoChatUrl,
  DEFAULT_KAKAO_CHANNEL_ID,
  DEFAULT_PRIMARY_EMAIL,
  DEFAULT_SECONDARY_EMAIL,
  sendInquiryEmailNotification,
  sendTestEmailToRecipient,
} from '../utils/inquiryNotifier';
import {
  saveCreditsSettings,
  saveSeoSettings,
  saveSiteContentSettings,
} from '../utils/siteSettingsStore';
import {
  deleteSyncedRelease,
  saveHomepageSettings,
  saveThemeSettings,
  syncAllReleasesToFirestore,
  syncReleaseOrders,
  upsertSyncedRelease,
} from '../utils/siteDataStore';
import {
  ConsultationInquiry,
  CurriculumCourse,
  CustomHomepageCategory,
  CustomSectionCard,
  HomepageConfig,
  LessonPlanItem,
  PortfolioCategoryConfig,
  ProducerCredit,
  ProductionServiceItem,
  ReleaseCategory,
  ReleaseItem,
  SeoConfig,
  SiteContent,
  ThemeConfig,
} from '../types';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { INITIAL_RELEASES } from '../data/releasesData';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  releases: ReleaseItem[];
  setReleases: React.Dispatch<React.SetStateAction<ReleaseItem[]>>;
  homepageConfig: HomepageConfig;
  setHomepageConfig: React.Dispatch<React.SetStateAction<HomepageConfig>>;
  theme: ThemeConfig;
  setTheme: React.Dispatch<React.SetStateAction<ThemeConfig>>;
  content: SiteContent;
  setContent: React.Dispatch<React.SetStateAction<SiteContent>>;
  credits: ProducerCredit[];
  setCredits: React.Dispatch<React.SetStateAction<ProducerCredit[]>>;
  courses: CurriculumCourse[];
  setCourses: React.Dispatch<React.SetStateAction<CurriculumCourse[]>>;
  seo: SeoConfig;
  setSeo: React.Dispatch<React.SetStateAction<SeoConfig>>;
  aboutVisible: boolean;
  setAboutVisible: React.Dispatch<React.SetStateAction<boolean>>;
  inquiries: ConsultationInquiry[];
  setInquiries: React.Dispatch<React.SetStateAction<ConsultationInquiry[]>>;
  onResetAllData: () => void;
}

type AdminMainTab =
  | 'releases'
  | 'visitors'
  | 'lessonInquiries'
  | 'workInquiries'
  | 'categories'
  | 'homepage'
  | 'typography'
  | 'password'
  | 'content'
  | 'seo'
  | `custom:${string}`;

type HomepageSubTab =
  | 'overview'
  | 'hero'
  | 'portfolio'
  | 'lessonPricing'
  | 'productionPricing'
  | 'lessonSection'
  | 'contactSection'
  | 'footerSection'
  | 'eventPopup';

const DEFAULT_ADMIN_MENU_ORDER: AdminMainTab[] = [
  'releases',
  'visitors',
  'lessonInquiries',
  'workInquiries',
  'categories',
  'homepage',
  'typography',
  'content',
  'seo',
  'password',
];

const ADMIN_MENU_ORDER_STORAGE_KEY = 'jz_admin_tab_order';

const normalizeAdminMenuOrder = (
  saved: AdminMainTab[],
  customCats: CustomHomepageCategory[]
): AdminMainTab[] => {
  const customKeys: AdminMainTab[] = customCats.map((c) => `custom:${c.id}` as AdminMainTab);
  const validSet = new Set<AdminMainTab>([...DEFAULT_ADMIN_MENU_ORDER, ...customKeys]);
  const deduped: AdminMainTab[] = [];
  for (const key of saved) {
    if (validSet.has(key) && !deduped.includes(key)) {
      deduped.push(key);
    }
  }
  for (const key of DEFAULT_ADMIN_MENU_ORDER) {
    if (!deduped.includes(key)) {
      deduped.push(key);
    }
  }
  const typoIdx = deduped.indexOf('typography');
  for (const cKey of customKeys) {
    if (!deduped.includes(cKey)) {
      if (typoIdx >= 0) {
        deduped.splice(typoIdx, 0, cKey);
      } else {
        deduped.push(cKey);
      }
    }
  }
  return deduped;
};

const reorderArray = <T,>(list: T[], fromIndex: number, toIndex: number): T[] => {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
};

const BUILTIN_SECTION_META: Record<
  string,
  {
    title: string;
    desc: string;
    visKey: keyof HomepageConfig['sections'];
    subTab: HomepageSubTab;
  }
> = {
  hero: {
    title: '히어로 배너 섹션',
    desc: '최상단 메인 헤드라인, 로고, 예약 버튼',
    visKey: 'heroVisible',
    subTab: 'hero',
  },
  portfolio: {
    title: '발매 작품 (DISCOGRAPHY)',
    desc: '음원 / 프로그램 / BGM 포트폴리오 섹션',
    visKey: 'portfolioVisible',
    subTab: 'portfolio',
  },
  pricing: {
    title: '레슨 금액표 (LESSON PRICE)',
    desc: '1:1 개인 레슨 클래스 및 수강료 테이블',
    visKey: 'pricingVisible',
    subTab: 'lessonPricing',
  },
  productionPricing: {
    title: '음원 제작 견적 (MUSIC PRODUCTION)',
    desc: '음원 제작 및 편곡 표준 견적 테이블',
    visKey: 'productionPricingVisible',
    subTab: 'productionPricing',
  },
  lesson: {
    title: '레슨 문의 안내 (START YOUR MUSIC)',
    desc: '3가지 핵심 안내 카드 및 빠른 상담 배너',
    visKey: 'lessonVisible',
    subTab: 'lessonSection',
  },
  contact: {
    title: '방문 상담 예약 & 오시는 길',
    desc: '스튜디오 위치 안내, 연락처, 레슨/작업 문의 폼',
    visKey: 'contactVisible',
    subTab: 'contactSection',
  },
};

const isProductionInquiry = (inq: ConsultationInquiry): boolean => {
  if (inq.inquiryType === 'production') return true;
  if (inq.inquiryType === 'lesson') return false;
  return inq.courseId.startsWith('[작업의뢰]');
};

const compressImageFile = (file: File, maxSize = 800): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('파일을 읽을 수 없습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('올바른 이미지 파일이 아닙니다.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width >= height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const preferredType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let dataUrl =
          preferredType === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.82);
        // Keep uploaded images compact so Firestore documents save reliably across devices
        if (dataUrl.length > 320000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (dataUrl.length > 420000) {
          const shrinkCanvas = document.createElement('canvas');
          const ratio = Math.min(1, 600 / Math.max(width, height));
          shrinkCanvas.width = Math.max(1, Math.round(width * ratio));
          shrinkCanvas.height = Math.max(1, Math.round(height * ratio));
          const sCtx = shrinkCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(img, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
            dataUrl = shrinkCanvas.toDataURL('image/jpeg', 0.72);
          }
        }
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
};

const AUTO_LOGOUT_MS = 5 * 60 * 1000;

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  onClose,
  releases,
  setReleases,
  homepageConfig,
  setHomepageConfig,
  theme,
  setTheme,
  content,
  setContent,
  credits,
  setCredits,
  courses,
  seo,
  setSeo,
  aboutVisible,
  setAboutVisible,
  inquiries,
  setInquiries,
  onResetAllData,
}) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (sessionStorage.getItem('jz_admin_auth') !== 'true') return false;
    const closedAt = sessionStorage.getItem('jz_admin_closed_at');
    if (closedAt && Date.now() - Number(closedAt) >= AUTO_LOGOUT_MS) {
      sessionStorage.removeItem('jz_admin_auth');
      sessionStorage.removeItem('jz_admin_closed_at');
      return false;
    }
    return true;
  });
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [activeTab, setActiveTab] = useState<AdminMainTab>('releases');
  const [homepageSubTab, setHomepageSubTab] = useState<HomepageSubTab>('overview');

  const portfolioCategories =
    homepageConfig.portfolioCategories || INITIAL_HOMEPAGE_CONFIG.portfolioCategories;
  const customCategories = homepageConfig.customCategories || [];
  const sectionOrder = homepageConfig.sectionOrder || INITIAL_HOMEPAGE_CONFIG.sectionOrder;

  // --- Admin Sidebar & List Reordering States ---
  const [adminMenuOrder, setAdminMenuOrder] = useState<AdminMainTab[]>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_MENU_ORDER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return normalizeAdminMenuOrder(parsed as AdminMainTab[], customCategories);
        }
      }
    } catch {
      // ignore storage errors
    }
    return normalizeAdminMenuOrder(DEFAULT_ADMIN_MENU_ORDER, customCategories);
  });
  const [isEditingMenuOrder, setIsEditingMenuOrder] = useState(false);
  const [dragInfo, setDragInfo] = useState<{
    scope: string;
    index: number;
    extra?: string;
  } | null>(null);
  const [dragOverInfo, setDragOverInfo] = useState<{
    scope: string;
    index: number;
  } | null>(null);
  const [dragEnabledKey, setDragEnabledKey] = useState<string | null>(null);

  useEffect(() => {
    setAdminMenuOrder((prev) => normalizeAdminMenuOrder(prev, customCategories));
  }, [customCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(ADMIN_MENU_ORDER_STORAGE_KEY, JSON.stringify(adminMenuOrder));
    } catch {
      // ignore storage errors
    }
  }, [adminMenuOrder]);

  // --- Release Manager State ---
  const [releaseFilter, setReleaseFilter] = useState<ReleaseCategory>('ALL');
  const [releaseSearch, setReleaseSearch] = useState('');
  const [isReleaseFormOpen, setIsReleaseFormOpen] = useState(false);
  const [editingReleaseId, setEditingReleaseId] = useState<string | null>(null);
  const [confirmDeleteReleaseId, setConfirmDeleteReleaseId] = useState<string | null>(null);
  const [releaseForm, setReleaseForm] = useState<{
    title: string;
    artist: string;
    category: string;
    coverUrl: string;
    youtubeUrl: string;
    releaseOrder: number;
  }>({
    title: '',
    artist: '',
    category: 'MUSIC',
    coverUrl: '/assets/aistudio/KakaoTalk_20261029_152546267_01_40abeb0d.png',
    youtubeUrl: '',
    releaseOrder: 145,
  });

  // --- Category Builder State ---
  const [newCustomCatForm, setNewCustomCatForm] = useState<{
    navLabel: string;
    badge: string;
    title: string;
    subtitle: string;
    layout: 'cards' | 'list' | 'banner';
  }>({
    navLabel: '',
    badge: 'STUDIO CATEGORY',
    title: '',
    subtitle: '',
    layout: 'cards',
  });
  const [isNewCatFormOpen, setIsNewCatFormOpen] = useState(false);
  const [newPortfolioCatForm, setNewPortfolioCatForm] = useState<{
    label: string;
    shortTag: string;
    aspectRatio: 'square' | 'poster';
  }>({
    label: '',
    shortTag: '',
    aspectRatio: 'square',
  });
  const [confirmRemoveSectionId, setConfirmRemoveSectionId] = useState<string | null>(null);
  const [confirmRemovePortfolioCatId, setConfirmRemovePortfolioCatId] = useState<string | null>(null);

  // --- Homepage Form Option Draft Inputs ---
  const [newLessonCourseOption, setNewLessonCourseOption] = useState('');
  const [newProductionTypeOption, setNewProductionTypeOption] = useState('');
  const [newExperienceLevelOption, setNewExperienceLevelOption] = useState('');

  // --- Confirmation States ---
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [confirmDeleteInquiryId, setConfirmDeleteInquiryId] = useState<string | null>(null);

  // Credit form state
  const [newCredit, setNewCredit] = useState<ProducerCredit>({
    year: '2026',
    title: '',
    role: '',
    artistOrProject: '',
  });
  const [editingCreditIdx, setEditingCreditIdx] = useState<number | null>(null);
  const [editingCreditDraft, setEditingCreditDraft] = useState<ProducerCredit>({
    year: '',
    title: '',
    role: '',
    artistOrProject: '',
  });
  const [newEquipmentInput, setNewEquipmentInput] = useState('');
  const [contentSaving, setContentSaving] = useState(false);
  const [seoSaving, setSeoSaving] = useState(false);
  const [seoCopied, setSeoCopied] = useState(false);
  const [seoImgBroken, setSeoImgBroken] = useState(false);

  // --- Password Change State ---
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [passwordChangeError, setPasswordChangeError] = useState('');
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState('');

  // --- Visitor Analytics State ---
  const [visitorStats, setVisitorStats] = useState<VisitorStatsSummary | null>(null);
  const [visitorStatsLoading, setVisitorStatsLoading] = useState(false);
  const [visitorStatsError, setVisitorStatsError] = useState('');
  const [hourlyViewMode, setHourlyViewMode] = useState<'today' | 'total'>('today');

  // --- Consultation Inquiries Sync State ---
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [inquiriesError, setInquiriesError] = useState('');
  const [resendingEmailId, setResendingEmailId] = useState<string | null>(null);
  const [testingEmailKey, setTestingEmailKey] = useState<string | null>(null);
  const [syncingInquiryId, setSyncingInquiryId] = useState<string | null>(null);

  // --- Global Cloud Sync State ---
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const autoSyncReadyRef = React.useRef(false);
  const prevSnapshotsRef = React.useRef<{
    homepage: string;
    theme: string;
    content: string;
    credits: string;
    seo: string;
  } | null>(null);

  const loadVisitorStats = async () => {
    setVisitorStatsLoading(true);
    setVisitorStatsError('');
    try {
      const stats = await fetchVisitorStats();
      setVisitorStats(stats);
    } catch {
      setVisitorStatsError('방문자 통계를 불러오지 못했습니다. 네트워크 또는 데이터베이스 상태를 확인해 주세요.');
    } finally {
      setVisitorStatsLoading(false);
    }
  };

  const loadInquiries = async () => {
    setInquiriesLoading(true);
    setInquiriesError('');
    try {
      // Flush any locally queued inquiries before reading remote list
      await flushPendingInquiries();
      const remoteList = await fetchConsultationInquiries();
      const remoteIds = new Set(remoteList.map((item) => item.id));
      const queuedPending = getPendingInquiries().filter((item) => !remoteIds.has(item.id));
      const nowMs = Date.now();
      // Preserve queued outbox items + brand-new submissions (<60s old)
      setInquiries((prevLocal) => {
        const queuedIds = new Set(queuedPending.map((item) => item.id));
        const recentUnsynced = prevLocal.filter((item) => {
          if (remoteIds.has(item.id) || queuedIds.has(item.id)) return false;
          if (item.pendingSync) return true;
          const match = /^inq_(\d+)_/.exec(item.id);
          if (!match) return false;
          return nowMs - Number(match[1]) < 60000;
        });
        return [
          ...queuedPending.map((item) => ({ ...item, pendingSync: true })),
          ...recentUnsynced,
          ...remoteList,
        ];
      });
    } catch {
      setInquiriesError('서버에서 상담 신청 내역을 불러오지 못했습니다. 네트워크 또는 보안 규칙 상태를 확인해 주세요.');
    } finally {
      setInquiriesLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && isAuthenticated) {
      void loadVisitorStats();
      void loadInquiries();
      // Snapshot initial values on open so opening the modal does not trigger unnecessary writes
      prevSnapshotsRef.current = {
        homepage: JSON.stringify(homepageConfig),
        theme: JSON.stringify(theme),
        content: JSON.stringify({ content, aboutVisible }),
        credits: JSON.stringify(credits),
        seo: JSON.stringify(seo),
      };
      autoSyncReadyRef.current = true;
    } else {
      autoSyncReadyRef.current = false;
    }
  }, [isOpen, isAuthenticated]);

  // Debounced auto-sync for homepageConfig
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !autoSyncReadyRef.current || !prevSnapshotsRef.current) return;
    const snap = JSON.stringify(homepageConfig);
    if (snap === prevSnapshotsRef.current.homepage) return;
    prevSnapshotsRef.current.homepage = snap;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void saveHomepageSettings(homepageConfig)
        .then(() => setCloudSyncStatus('saved'))
        .catch(() => setCloudSyncStatus('error'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [homepageConfig, isOpen, isAuthenticated]);

  // Debounced auto-sync for theme
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !autoSyncReadyRef.current || !prevSnapshotsRef.current) return;
    const snap = JSON.stringify(theme);
    if (snap === prevSnapshotsRef.current.theme) return;
    prevSnapshotsRef.current.theme = snap;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void saveThemeSettings(theme)
        .then(() => setCloudSyncStatus('saved'))
        .catch(() => setCloudSyncStatus('error'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [theme, isOpen, isAuthenticated]);

  // Debounced auto-sync for content + aboutVisible
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !autoSyncReadyRef.current || !prevSnapshotsRef.current) return;
    const snap = JSON.stringify({ content, aboutVisible });
    if (snap === prevSnapshotsRef.current.content) return;
    prevSnapshotsRef.current.content = snap;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void saveSiteContentSettings(content, aboutVisible)
        .then(() => setCloudSyncStatus('saved'))
        .catch(() => setCloudSyncStatus('error'));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [content, aboutVisible, isOpen, isAuthenticated]);

  // Debounced auto-sync for credits
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !autoSyncReadyRef.current || !prevSnapshotsRef.current) return;
    const snap = JSON.stringify(credits);
    if (snap === prevSnapshotsRef.current.credits) return;
    prevSnapshotsRef.current.credits = snap;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void saveCreditsSettings(credits)
        .then(() => setCloudSyncStatus('saved'))
        .catch(() => setCloudSyncStatus('error'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [credits, isOpen, isAuthenticated]);

  // Debounced auto-sync for seo
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !autoSyncReadyRef.current || !prevSnapshotsRef.current) return;
    const snap = JSON.stringify(seo);
    if (snap === prevSnapshotsRef.current.seo) return;
    prevSnapshotsRef.current.seo = snap;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void saveSeoSettings(seo)
        .then(() => setCloudSyncStatus('saved'))
        .catch(() => setCloudSyncStatus('error'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [seo, isOpen, isAuthenticated]);

  const handleSyncAllNow = async () => {
    if (isSyncingAll) return;
    setIsSyncingAll(true);
    setCloudSyncStatus('saving');
    try {
      await Promise.all([
        syncAllReleasesToFirestore(releases, INITIAL_RELEASES),
        saveHomepageSettings(homepageConfig),
        saveThemeSettings(theme),
        saveSiteContentSettings(content, aboutVisible),
        saveCreditsSettings(credits),
        saveSeoSettings(seo),
      ]);
      setCloudSyncStatus('saved');
      showSavedMessage('모든 수정 내용과 발매 작품이 서버에 저장되어 전 기기에 적용됩니다.');
    } catch {
      setCloudSyncStatus('error');
      showSavedMessage('일부 항목의 서버 저장에 실패했습니다. 네트워크 상태를 확인 후 다시 시도해 주세요.');
    } finally {
      setIsSyncingAll(false);
    }
  };

  // Feedback notifications
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const showSavedMessage = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  // Auto-logout 5 minutes after closing AdminModal
  useEffect(() => {
    if (!isAuthenticated) {
      sessionStorage.removeItem('jz_admin_closed_at');
      return;
    }

    if (isOpen) {
      const closedAt = sessionStorage.getItem('jz_admin_closed_at');
      if (closedAt && Date.now() - Number(closedAt) >= AUTO_LOGOUT_MS) {
        setIsAuthenticated(false);
        sessionStorage.removeItem('jz_admin_auth');
        sessionStorage.removeItem('jz_admin_closed_at');
        setPasswordInput('');
        return;
      }
      sessionStorage.removeItem('jz_admin_closed_at');
      return;
    }

    const existingClosedAt = sessionStorage.getItem('jz_admin_closed_at');
    const closedTimestamp = existingClosedAt ? Number(existingClosedAt) : Date.now();
    if (!existingClosedAt) {
      sessionStorage.setItem('jz_admin_closed_at', String(closedTimestamp));
    }

    const remaining = Math.max(0, AUTO_LOGOUT_MS - (Date.now() - closedTimestamp));
    const timer = setTimeout(() => {
      setIsAuthenticated(false);
      sessionStorage.removeItem('jz_admin_auth');
      sessionStorage.removeItem('jz_admin_closed_at');
      setPasswordInput('');
    }, remaining);

    return () => clearTimeout(timer);
  }, [isOpen, isAuthenticated]);

  if (!isOpen) return null;

  const getActiveAdminPassword = () => {
    return localStorage.getItem('jz_admin_password') || '1234567890A!';
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput === getActiveAdminPassword()) {
      setIsAuthenticated(true);
      sessionStorage.setItem('jz_admin_auth', 'true');
      sessionStorage.removeItem('jz_admin_closed_at');
      setAuthError('');
    } else {
      setAuthError('비밀번호가 일치하지 않습니다.');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    sessionStorage.removeItem('jz_admin_auth');
    sessionStorage.removeItem('jz_admin_closed_at');
    setPasswordInput('');
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeError('');
    setPasswordChangeSuccess('');

    const currentActive = getActiveAdminPassword();
    if (currentPasswordInput !== currentActive) {
      setPasswordChangeError('기존 비밀번호가 일치하지 않습니다.');
      return;
    }
    if (newPasswordInput.trim().length < 4) {
      setPasswordChangeError('변경할 비밀번호는 4자 이상 입력해주세요.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordChangeError('새 비밀번호와 비밀번호 재확인이 일치하지 않습니다.');
      return;
    }

    localStorage.setItem('jz_admin_password', newPasswordInput);
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setPasswordChangeSuccess('비밀번호가 성공적으로 변경되었습니다. 다음 로그인부터 새 비밀번호가 적용됩니다.');
    showSavedMessage('관리자 비밀번호가 변경되었습니다.');
  };

  // --- Release Manager Helpers ---
  const getNextReleaseOrder = () => {
    if (releases.length === 0) return 1;
    return Math.max(...releases.map((r) => r.releaseOrder || 0)) + 1;
  };

  const handleOpenNewReleaseForm = () => {
    setEditingReleaseId(null);
    const defaultCat =
      releaseFilter === 'ALL' ? portfolioCategories[0]?.id || 'MUSIC' : releaseFilter;
    setReleaseForm({
      title: '',
      artist: '',
      category: defaultCat,
      coverUrl: '/assets/aistudio/KakaoTalk_20261029_152546267_01_40abeb0d.png',
      youtubeUrl: '',
      releaseOrder: getNextReleaseOrder(),
    });
    setIsReleaseFormOpen(true);
  };

  const handleStartEditRelease = (item: ReleaseItem) => {
    setEditingReleaseId(item.id);
    setReleaseForm({
      title: item.title,
      artist: item.artist || '',
      category: item.category || portfolioCategories[0]?.id || 'MUSIC',
      coverUrl: item.coverUrl,
      youtubeUrl: item.youtubeUrl || '',
      releaseOrder: item.releaseOrder,
    });
    setIsReleaseFormOpen(true);
  };

  const handleReleaseImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 800);
      setReleaseForm((prev) => ({ ...prev, coverUrl: dataUrl }));
      showSavedMessage('커버 이미지가 업로드되었습니다.');
    } catch {
      showSavedMessage('이미지 파일을 처리하지 못했습니다.');
    }
  };

  const handleHeroLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 900);
      setHomepageConfig((prev) => ({
        ...prev,
        hero: { ...prev.hero, logoUrl: dataUrl },
      }));
      showSavedMessage('로고 이미지가 반영되었습니다.');
    } catch {
      showSavedMessage('이미지 파일을 처리하지 못했습니다.');
    }
  };

  const handleCustomCardImageUpload = async (
    catId: string,
    cardId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 800);
      handleUpdateCustomCard(catId, cardId, { imageUrl: dataUrl });
      showSavedMessage('이미지가 업로드되었습니다.');
    } catch {
      showSavedMessage('이미지 파일을 처리하지 못했습니다.');
    }
  };

  const handleSaveRelease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseForm.title.trim()) return;

    const cleanRelease: ReleaseItem = {
      id: editingReleaseId || `release-${Date.now()}`,
      title: releaseForm.title.trim(),
      artist: releaseForm.artist.trim() || undefined,
      category: releaseForm.category,
      coverUrl:
        releaseForm.coverUrl.trim() ||
        '/assets/aistudio/KakaoTalk_20261029_152546267_01_40abeb0d.png',
      youtubeUrl: releaseForm.youtubeUrl.trim() || undefined,
      releaseOrder: Number(releaseForm.releaseOrder) || getNextReleaseOrder(),
    };

    const nextReleases = editingReleaseId
      ? releases.map((r) => (r.id === editingReleaseId ? cleanRelease : r))
      : [cleanRelease, ...releases];

    setReleases(nextReleases);
    setIsReleaseFormOpen(false);
    setEditingReleaseId(null);
    setCloudSyncStatus('saving');
    showSavedMessage(
      editingReleaseId
        ? '발매 작품 수정 중... 서버에 반영하고 있습니다.'
        : '새 발매 작품 등록 중... 서버에 반영하고 있습니다.'
    );

    void upsertSyncedRelease(cleanRelease, nextReleases, INITIAL_RELEASES)
      .then(() => {
        setCloudSyncStatus('saved');
        showSavedMessage(
          editingReleaseId
            ? '발매 작품 수정이 서버에 저장되어 모든 기기에 반영됩니다.'
            : '새 발매 작품이 서버에 저장되어 모든 기기에 반영됩니다.'
        );
      })
      .catch(() => {
        setCloudSyncStatus('error');
        showSavedMessage('서버 저장에 실패했습니다. 상단의 "전체 서버 저장"을 다시 눌러 주세요.');
      });
  };

  const handleDeleteRelease = (id: string) => {
    const nextReleases = releases.filter((r) => r.id !== id);
    setReleases(nextReleases);
    setConfirmDeleteReleaseId(null);
    if (editingReleaseId === id) {
      setIsReleaseFormOpen(false);
      setEditingReleaseId(null);
    }
    setCloudSyncStatus('saving');
    showSavedMessage('발매 작품이 삭제되었습니다. 서버에 반영 중...');

    void deleteSyncedRelease(id, nextReleases, INITIAL_RELEASES)
      .then(() => {
        setCloudSyncStatus('saved');
        showSavedMessage('발매 작품 삭제가 서버에 반영되었습니다.');
      })
      .catch(() => {
        setCloudSyncStatus('error');
        showSavedMessage('삭제 서버 반영에 실패했습니다. "전체 서버 저장"을 다시 눌러 주세요.');
      });
  };

  // Sorted releases matching AudioPlayer order
  const categoryPriority: Record<string, number> = {};
  portfolioCategories.forEach((c, idx) => {
    categoryPriority[c.id] = idx + 1;
  });

  const sortedReleases = [...releases].sort((a, b) => {
    const catA = a.category || 'MUSIC';
    const catB = b.category || 'MUSIC';
    if (catA !== catB) {
      return (categoryPriority[catA] || 99) - (categoryPriority[catB] || 99);
    }
    return b.releaseOrder - a.releaseOrder;
  });

  const filteredAdminReleases = sortedReleases.filter((item) => {
    const itemCat = item.category || 'MUSIC';
    const matchesCat = releaseFilter === 'ALL' || itemCat === releaseFilter;
    const q = releaseSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      (item.artist || '').toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const handleMoveReleasePosition = (
    itemCat: string,
    fromIndexInCat: number,
    toIndexInCat: number
  ) => {
    const sameCategoryList = sortedReleases.filter((r) => (r.category || 'MUSIC') === itemCat);
    if (
      fromIndexInCat === toIndexInCat ||
      fromIndexInCat < 0 ||
      toIndexInCat < 0 ||
      fromIndexInCat >= sameCategoryList.length ||
      toIndexInCat >= sameCategoryList.length
    ) {
      return;
    }

    const reorderedCat = reorderArray(sameCategoryList, fromIndexInCat, toIndexInCat);
    // Assign strictly descending releaseOrder numbers preserving the category's existing order ceiling
    const existingOrders = sameCategoryList.map((r) => r.releaseOrder || 0);
    const maxOrder = Math.max(...existingOrders, reorderedCat.length);
    const uniquePool: number[] = [];
    const sortedExistingDesc = [...existingOrders].sort((a, b) => b - a);
    const hasAllDistinct = sortedExistingDesc.every(
      (val, i) => i === 0 || val < sortedExistingDesc[i - 1]
    );
    if (hasAllDistinct) {
      uniquePool.push(...sortedExistingDesc);
    } else {
      for (let i = 0; i < reorderedCat.length; i += 1) {
        uniquePool.push(maxOrder - i);
      }
    }

    const newOrderById = new Map<string, number>();
    reorderedCat.forEach((r, idx) => {
      newOrderById.set(r.id, uniquePool[idx]);
    });

    const nextReleases = releases.map((r) =>
      newOrderById.has(r.id) ? { ...r, releaseOrder: newOrderById.get(r.id)! } : r
    );
    setReleases(nextReleases);
    setCloudSyncStatus('saving');
    showSavedMessage('작품 순서가 변경되었습니다. 서버에 저장 중...');
    void syncReleaseOrders(nextReleases, INITIAL_RELEASES)
      .then(() => {
        setCloudSyncStatus('saved');
        showSavedMessage('작품 순서가 서버에 저장되었습니다.');
      })
      .catch(() => {
        setCloudSyncStatus('error');
        showSavedMessage('순서 서버 저장에 실패했습니다. 다시 시도해 주세요.');
      });
  };

  const handleSwapReleaseOrder = (item: ReleaseItem, direction: 'up' | 'down') => {
    const itemCat = item.category || 'MUSIC';
    const sameCategoryList = sortedReleases.filter((r) => (r.category || 'MUSIC') === itemCat);
    const currentIndex = sameCategoryList.findIndex((r) => r.id === item.id);
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    handleMoveReleasePosition(itemCat, currentIndex, targetIndex);
  };

  const handleMoveReleaseEdge = (item: ReleaseItem, edge: 'top' | 'bottom') => {
    const itemCat = item.category || 'MUSIC';
    const sameCategoryList = sortedReleases.filter((r) => (r.category || 'MUSIC') === itemCat);
    const currentIndex = sameCategoryList.findIndex((r) => r.id === item.id);
    const targetIndex = edge === 'top' ? 0 : sameCategoryList.length - 1;
    handleMoveReleasePosition(itemCat, currentIndex, targetIndex);
  };

  // --- Custom Category & Section Management ---
  const handleCreateCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newCustomCatForm.navLabel.trim() || newCustomCatForm.title.trim();
    const title = newCustomCatForm.title.trim() || newCustomCatForm.navLabel.trim();
    if (!label && !title) return;

    const newId = `custom-${Date.now()}`;
    const newCategory: CustomHomepageCategory = {
      id: newId,
      navLabel: label,
      showInNav: true,
      visible: true,
      badge: newCustomCatForm.badge.trim() || 'CATEGORY',
      title,
      subtitle: newCustomCatForm.subtitle.trim(),
      layout: newCustomCatForm.layout,
      items: [
        {
          id: `item-${Date.now()}`,
          title: `${title} 첫 번째 항목`,
          subtitle: '',
          description: '여기에 상세 설명을 입력하세요.',
          badge: 'NEW',
        },
      ],
      ctaText: '',
      ctaAction: 'lesson',
    };

    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: [...(prev.customCategories || []), newCategory],
      sectionOrder: [...(prev.sectionOrder || INITIAL_HOMEPAGE_CONFIG.sectionOrder), newId],
    }));

    setNewCustomCatForm({
      navLabel: '',
      badge: 'STUDIO CATEGORY',
      title: '',
      subtitle: '',
      layout: 'cards',
    });
    setIsNewCatFormOpen(false);
    setActiveTab(`custom:${newId}`);
    showSavedMessage(`'${label}' 카테고리가 생성되었습니다.`);
  };

  const handleUpdateCustomCategory = (
    catId: string,
    patch: Partial<CustomHomepageCategory>
  ) => {
    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).map((c) =>
        c.id === catId ? { ...c, ...patch } : c
      ),
    }));
  };

  const handleAddCustomCard = (catId: string) => {
    const newCard: CustomSectionCard = {
      id: `item-${Date.now()}`,
      title: '새 항목 제목',
      subtitle: '',
      description: '세부 내용을 입력하세요.',
      badge: '',
    };
    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).map((c) =>
        c.id === catId ? { ...c, items: [...c.items, newCard] } : c
      ),
    }));
    showSavedMessage('새 항목이 추가되었습니다.');
  };

  const handleUpdateCustomCard = (
    catId: string,
    cardId: string,
    patch: Partial<CustomSectionCard>
  ) => {
    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).map((c) =>
        c.id === catId
          ? {
              ...c,
              items: c.items.map((item) => (item.id === cardId ? { ...item, ...patch } : item)),
            }
          : c
      ),
    }));
  };

  const handleDeleteCustomCard = (catId: string, cardId: string) => {
    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).map((c) =>
        c.id === catId ? { ...c, items: c.items.filter((item) => item.id !== cardId) } : c
      ),
    }));
    showSavedMessage('항목이 삭제되었습니다.');
  };

  const handleReorderCustomCard = (catId: string, fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setHomepageConfig((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).map((c) =>
        c.id === catId ? { ...c, items: reorderArray(c.items, fromIndex, toIndex) } : c
      ),
    }));
    showSavedMessage('항목 순서가 변경되었습니다.');
  };

  const handleMoveCustomCard = (catId: string, index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderCustomCard(catId, index, target);
  };

  const handleReorderSectionOrder = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= sectionOrder.length ||
      toIndex >= sectionOrder.length
    ) {
      return;
    }
    const nextOrder = reorderArray(sectionOrder, fromIndex, toIndex);
    setHomepageConfig((prev) => ({ ...prev, sectionOrder: nextOrder }));
    showSavedMessage('카테고리 순서가 변경되었습니다.');
  };

  const handleMoveSectionOrder = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderSectionOrder(index, target);
  };

  const handleRemoveSection = (sectionId: string) => {
    const isBuiltIn = Boolean(BUILTIN_SECTION_META[sectionId]);
    setHomepageConfig((prev) => {
      const nextOrder = (prev.sectionOrder || []).filter((id) => id !== sectionId);
      if (isBuiltIn) {
        const meta = BUILTIN_SECTION_META[sectionId];
        return {
          ...prev,
          sectionOrder: nextOrder,
          sections: { ...prev.sections, [meta.visKey]: false },
        };
      }
      return {
        ...prev,
        sectionOrder: nextOrder,
        customCategories: (prev.customCategories || []).filter((c) => c.id !== sectionId),
      };
    });
    if (activeTab === `custom:${sectionId}`) {
      setActiveTab('categories');
    }
    setConfirmRemoveSectionId(null);
    showSavedMessage('카테고리가 제거되었습니다.');
  };

  const handleRestoreBuiltInSection = (sectionId: string) => {
    const meta = BUILTIN_SECTION_META[sectionId];
    if (!meta) return;
    setHomepageConfig((prev) => ({
      ...prev,
      sectionOrder: prev.sectionOrder.includes(sectionId)
        ? prev.sectionOrder
        : [...prev.sectionOrder, sectionId],
      sections: { ...prev.sections, [meta.visKey]: true },
    }));
    showSavedMessage(`'${meta.title}' 카테고리가 복구되었습니다.`);
  };

  // --- Portfolio Sub-Category Add / Update / Remove ---
  const handleAddPortfolioCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPortfolioCatForm.label.trim();
    if (!label) return;
    const shortTag = (newPortfolioCatForm.shortTag.trim() || label).toUpperCase();
    const newId = `CAT_${Date.now()}`;
    const newCat: PortfolioCategoryConfig = {
      id: newId,
      label,
      shortTag,
      aspectRatio: newPortfolioCatForm.aspectRatio,
    };
    setHomepageConfig((prev) => ({
      ...prev,
      portfolioCategories: [
        ...(prev.portfolioCategories || INITIAL_HOMEPAGE_CONFIG.portfolioCategories),
        newCat,
      ],
    }));
    setNewPortfolioCatForm({ label: '', shortTag: '', aspectRatio: 'square' });
    showSavedMessage(`발매 작품 카테고리 '${label}'가 추가되었습니다.`);
  };

  const handleUpdatePortfolioCategory = (
    catId: string,
    patch: Partial<PortfolioCategoryConfig>
  ) => {
    setHomepageConfig((prev) => ({
      ...prev,
      portfolioCategories: (
        prev.portfolioCategories || INITIAL_HOMEPAGE_CONFIG.portfolioCategories
      ).map((c) => (c.id === catId ? { ...c, ...patch } : c)),
    }));
  };

  const handleRemovePortfolioCategory = (catId: string) => {
    if (portfolioCategories.length <= 1) return;
    const remaining = portfolioCategories.filter((c) => c.id !== catId);
    const fallbackId = remaining[0].id;
    setHomepageConfig((prev) => ({
      ...prev,
      portfolioCategories: remaining,
    }));
    // Reassign releases in deleted category to first remaining category so no items become orphaned
    setReleases((prev) =>
      prev.map((r) => ((r.category || 'MUSIC') === catId ? { ...r, category: fallbackId } : r))
    );
    if (releaseFilter === catId) setReleaseFilter('ALL');
    setConfirmRemovePortfolioCatId(null);
    showSavedMessage('발매 작품 카테고리가 제거되었습니다.');
  };

  const handleReorderPortfolioCategory = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= portfolioCategories.length ||
      toIndex >= portfolioCategories.length
    ) {
      return;
    }
    setHomepageConfig((prev) => ({
      ...prev,
      portfolioCategories: reorderArray(
        prev.portfolioCategories || INITIAL_HOMEPAGE_CONFIG.portfolioCategories,
        fromIndex,
        toIndex
      ),
    }));
    showSavedMessage('발매 작품 카테고리 순서가 변경되었습니다.');
  };

  const handleMovePortfolioCategory = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderPortfolioCategory(index, target);
  };

  // --- Homepage Lesson & Production Plan Helpers ---
  const handleAddLessonPlan = () => {
    const newPlan: LessonPlanItem = {
      id: `plan-${Date.now()}`,
      name: '새 레슨 반',
      time: '60분',
      price: '상담 문의',
      popular: false,
    };
    setHomepageConfig((prev) => ({
      ...prev,
      lessonPricing: {
        ...prev.lessonPricing,
        plans: [...prev.lessonPricing.plans, newPlan],
      },
    }));
    showSavedMessage('새 레슨 과정이 추가되었습니다.');
  };

  const handleUpdateLessonPlan = (id: string, patch: Partial<LessonPlanItem>) => {
    setHomepageConfig((prev) => ({
      ...prev,
      lessonPricing: {
        ...prev.lessonPricing,
        plans: prev.lessonPricing.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      },
    }));
  };

  const handleReorderLessonPlan = (fromIndex: number, toIndex: number) => {
    const plans = homepageConfig.lessonPricing.plans;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= plans.length ||
      toIndex >= plans.length
    ) {
      return;
    }
    setHomepageConfig((prev) => ({
      ...prev,
      lessonPricing: {
        ...prev.lessonPricing,
        plans: reorderArray(prev.lessonPricing.plans, fromIndex, toIndex),
      },
    }));
    showSavedMessage('레슨 과정 순서가 변경되었습니다.');
  };

  const handleMoveLessonPlan = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderLessonPlan(index, target);
  };

  const handleDeleteLessonPlan = (id: string) => {
    setHomepageConfig((prev) => ({
      ...prev,
      lessonPricing: {
        ...prev.lessonPricing,
        plans: prev.lessonPricing.plans.filter((p) => p.id !== id),
      },
    }));
    showSavedMessage('레슨 항목이 삭제되었습니다.');
  };

  const handleAddProductionService = () => {
    const newSvc: ProductionServiceItem = {
      id: `svc-${Date.now()}`,
      service: '새 제작 서비스',
      price: '상담 문의',
      priceNote: '',
      note: '상세 설명 입력',
    };
    setHomepageConfig((prev) => ({
      ...prev,
      productionPricing: {
        ...prev.productionPricing,
        services: [...prev.productionPricing.services, newSvc],
      },
    }));
    showSavedMessage('새 제작 견적 항목이 추가되었습니다.');
  };

  const handleUpdateProductionService = (id: string, patch: Partial<ProductionServiceItem>) => {
    setHomepageConfig((prev) => ({
      ...prev,
      productionPricing: {
        ...prev.productionPricing,
        services: prev.productionPricing.services.map((s) =>
          s.id === id ? { ...s, ...patch } : s
        ),
      },
    }));
  };

  const handleReorderProductionService = (fromIndex: number, toIndex: number) => {
    const services = homepageConfig.productionPricing.services;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= services.length ||
      toIndex >= services.length
    ) {
      return;
    }
    setHomepageConfig((prev) => ({
      ...prev,
      productionPricing: {
        ...prev.productionPricing,
        services: reorderArray(prev.productionPricing.services, fromIndex, toIndex),
      },
    }));
    showSavedMessage('제작 견적 순서가 변경되었습니다.');
  };

  const handleMoveProductionService = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderProductionService(index, target);
  };

  const handleDeleteProductionService = (id: string) => {
    setHomepageConfig((prev) => ({
      ...prev,
      productionPricing: {
        ...prev.productionPricing,
        services: prev.productionPricing.services.filter((s) => s.id !== id),
      },
    }));
    showSavedMessage('제작 견적 항목이 삭제되었습니다.');
  };

  // --- Lesson Cards, Contact Options, Credits, Admin Menu Reordering Helpers ---
  const handleReorderLessonCard = (fromIndex: number, toIndex: number) => {
    const cards = homepageConfig.lessonSection.cards;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= cards.length ||
      toIndex >= cards.length
    ) {
      return;
    }
    setHomepageConfig((prev) => ({
      ...prev,
      lessonSection: {
        ...prev.lessonSection,
        cards: reorderArray(prev.lessonSection.cards, fromIndex, toIndex),
      },
    }));
    showSavedMessage('레슨 안내 카드 순서가 변경되었습니다.');
  };

  const handleMoveLessonCard = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderLessonCard(index, target);
  };

  const handleReorderContactOption = (
    field: 'lessonCourses' | 'productionTypes' | 'experienceLevels',
    fromIndex: number,
    toIndex: number
  ) => {
    const list = homepageConfig.contactSection[field];
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length
    ) {
      return;
    }
    setHomepageConfig((prev) => ({
      ...prev,
      contactSection: {
        ...prev.contactSection,
        [field]: reorderArray(prev.contactSection[field], fromIndex, toIndex),
      },
    }));
    showSavedMessage('선택 항목 순서가 변경되었습니다.');
  };

  const handleMoveContactOption = (
    field: 'lessonCourses' | 'productionTypes' | 'experienceLevels',
    index: number,
    direction: 'up' | 'down'
  ) => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderContactOption(field, index, target);
  };

  // --- Credits & Site Content Operations ---
  const persistContentAndCredits = async (
    nextContent: SiteContent,
    nextCredits: ProducerCredit[],
    nextAboutVisible: boolean,
    successText = '프로듀서 & 크레딧 설정이 서버에 저장되었습니다.'
  ) => {
    setContentSaving(true);
    try {
      await Promise.all([
        saveSiteContentSettings(nextContent, nextAboutVisible),
        saveCreditsSettings(nextCredits),
      ]);
      showSavedMessage(successText);
    } catch {
      showSavedMessage('로컬에는 반영되었으나 서버 저장에 실패했습니다. 잠시 후 다시 저장해 주세요.');
    } finally {
      setContentSaving(false);
    }
  };

  const handleSaveSeo = async () => {
    setSeoSaving(true);
    try {
      await saveSeoSettings(seo);
      showSavedMessage('SEO 검색 최적화 설정이 서버에 저장되었습니다.');
    } catch {
      showSavedMessage('로컬에는 반영되었으나 서버 저장에 실패했습니다. 잠시 후 다시 저장해 주세요.');
    } finally {
      setSeoSaving(false);
    }
  };

  const handleUploadOgImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 800);
      setSeo((prev) => ({ ...prev, ogImageUrl: dataUrl }));
      showSavedMessage('OG 대표 이미지가 적용되었습니다. 아래 저장 버튼을 눌러 서버에 반영하세요.');
    } catch {
      showSavedMessage('이미지 변환에 실패했습니다. 다른 이미지 파일을 선택해 주세요.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddEquipment = () => {
    const trimmed = newEquipmentInput.trim();
    if (!trimmed) return;
    setContent((prev) => ({
      ...prev,
      studioEquipment: [...(prev.studioEquipment || []), trimmed],
    }));
    setNewEquipmentInput('');
  };

  const handleRemoveEquipment = (index: number) => {
    setContent((prev) => ({
      ...prev,
      studioEquipment: (prev.studioEquipment || []).filter((_, i) => i !== index),
    }));
  };

  const handleAddCredit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCredit.title.trim()) return;
    const nextCredits = [{ ...newCredit }, ...credits];
    setCredits(nextCredits);
    setNewCredit({
      year: '2026',
      title: '',
      role: '',
      artistOrProject: '',
    });
    void persistContentAndCredits(content, nextCredits, aboutVisible, '새 크레딧이 추가 및 저장되었습니다.');
  };

  const handleStartEditCredit = (idx: number) => {
    setEditingCreditIdx(idx);
    setEditingCreditDraft({ ...credits[idx] });
  };

  const handleSaveEditCredit = () => {
    if (editingCreditIdx === null || !editingCreditDraft.title.trim()) return;
    const nextCredits = credits.map((cr, i) =>
      i === editingCreditIdx ? { ...editingCreditDraft } : cr
    );
    setCredits(nextCredits);
    setEditingCreditIdx(null);
    void persistContentAndCredits(content, nextCredits, aboutVisible, '크레딧이 수정 및 저장되었습니다.');
  };

  const handleReorderCredit = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= credits.length ||
      toIndex >= credits.length
    ) {
      return;
    }
    const nextCredits = reorderArray(credits, fromIndex, toIndex);
    setCredits(nextCredits);
    void persistContentAndCredits(content, nextCredits, aboutVisible, '크레딧 순서가 변경 및 저장되었습니다.');
  };

  const handleMoveCredit = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    handleReorderCredit(index, target);
  };

  const handleDeleteCredit = (index: number) => {
    const nextCredits = credits.filter((_, i) => i !== index);
    setCredits(nextCredits);
    if (editingCreditIdx === index) setEditingCreditIdx(null);
    void persistContentAndCredits(content, nextCredits, aboutVisible, '크레딧이 삭제 및 저장되었습니다.');
  };

  // --- Admin Sidebar Menu Ordering ---
  const handleReorderAdminMenu = (fromIndex: number, toIndex: number) => {
    setAdminMenuOrder((prev) => reorderArray(prev, fromIndex, toIndex));
  };

  const handleResetAdminMenuOrder = () => {
    setAdminMenuOrder(normalizeAdminMenuOrder(DEFAULT_ADMIN_MENU_ORDER, customCategories));
    showSavedMessage('관리자 메뉴 순서가 기본값으로 복원되었습니다.');
  };

  // --- Inquiries Operations ---
  const lessonInquiries = inquiries.filter((inq) => !isProductionInquiry(inq));
  const workInquiries = inquiries.filter((inq) => isProductionInquiry(inq));
  const pendingLessonCount = lessonInquiries.filter((q) => q.status === 'pending').length;
  const pendingWorkCount = workInquiries.filter((q) => q.status === 'pending').length;

  const handleUpdateInquiryStatus = async (
    id: string,
    status: 'pending' | 'contacted' | 'completed'
  ) => {
    const previous = inquiries;
    setInquiries(inquiries.map((inq) => (inq.id === id ? { ...inq, status } : inq)));
    try {
      await updateConsultationInquiryStatus(id, status);
      showSavedMessage('상담 상태가 변경 및 저장되었습니다.');
    } catch {
      setInquiries(previous);
      showSavedMessage('상태 저장에 실패했습니다. 네트워크 상태를 확인해 주세요.');
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    const previous = inquiries;
    setInquiries(inquiries.filter((inq) => inq.id !== id));
    setConfirmDeleteInquiryId(null);
    try {
      await deleteConsultationInquiry(id);
      showSavedMessage('상담 내역이 영구 삭제되었습니다.');
    } catch {
      setInquiries(previous);
      showSavedMessage('상담 내역 삭제에 실패했습니다. 네트워크 상태를 확인해 주세요.');
    }
  };

  const handleSyncSingleInquiry = async (inq: ConsultationInquiry) => {
    setSyncingInquiryId(inq.id);
    try {
      const saved = await saveConsultationInquiry(inq);
      setInquiries((prev) =>
        prev.map((item) => (item.id === inq.id ? { ...saved, pendingSync: false } : item))
      );
      showSavedMessage('상담 내역이 서버 데이터베이스에 저장되었습니다.');
    } catch {
      showSavedMessage('서버 저장에 실패했습니다. 네트워크 상태를 확인해 주세요.');
    } finally {
      setSyncingInquiryId(null);
    }
  };

  const handleResendInquiryEmail = async (inq: ConsultationInquiry) => {
    setResendingEmailId(inq.id);
    const primaryEmail =
      homepageConfig.contactSection.notificationEmail?.trim() || DEFAULT_PRIMARY_EMAIL;
    const secondaryEmail =
      homepageConfig.contactSection.secondaryNotificationEmail !== undefined
        ? homepageConfig.contactSection.secondaryNotificationEmail.trim()
        : DEFAULT_SECONDARY_EMAIL;
    const targetEmails = [primaryEmail, secondaryEmail].filter(Boolean);
    try {
      const result = await sendInquiryEmailNotification(inq, targetEmails);
      setInquiries((prev) =>
        prev.map((item) =>
          item.id === inq.id
            ? {
                ...item,
                emailStatus: result.status,
                emailNote: result.note,
                ...(result.sentAt ? { emailSentAt: result.sentAt } : {}),
              }
            : item
        )
      );
      if (!inq.pendingSync) {
        try {
          await updateConsultationEmailStatus(
            inq.id,
            result.status,
            result.note,
            result.sentAt
          );
        } catch {
          // ignore status update error
        }
      }
      showSavedMessage(
        result.ok
          ? `메일 알림 결과: ${result.note}`
          : `메일 재전송 실패: ${result.note}`
      );
    } finally {
      setResendingEmailId(null);
    }
  };

  const handleTestSingleEmail = async (recipient: string) => {
    const clean = recipient.trim();
    if (!clean) return;
    setTestingEmailKey(clean);
    try {
      const result = await sendTestEmailToRecipient(clean);
      showSavedMessage(
        result.ok
          ? `[${clean}] 테스트 메일 전송 완료 — 받은편지함/스팸함을 확인하세요.`
          : `[${clean}] 전송 실패: ${result.note}`
      );
    } finally {
      setTestingEmailKey(null);
    }
  };

  const handleCopyInquiryForKakao = async (inq: ConsultationInquiry) => {
    try {
      await navigator.clipboard.writeText(buildInquiryCopyText(inq));
      showSavedMessage('신청 내용이 복사되었습니다. 카카오톡 채팅창에 붙여넣기 해주세요.');
    } catch {
      showSavedMessage('카카오톡 채널 채팅창이 열립니다.');
    }
  };

  const removedBuiltInSectionIds = Object.keys(BUILTIN_SECTION_META).filter(
    (id) => !sectionOrder.includes(id)
  );

  const homepageSubTabs: { key: HomepageSubTab; label: string }[] = [
    { key: 'overview', label: '전체 섹션 · 메뉴' },
    { key: 'hero', label: '히어로 배너' },
    { key: 'portfolio', label: '발매 작품 헤더' },
    { key: 'lessonPricing', label: '레슨 금액표' },
    { key: 'productionPricing', label: '음원 제작 견적' },
    { key: 'lessonSection', label: '레슨 문의' },
    { key: 'contactSection', label: '방문 상담 · 위치 · 폼' },
    { key: 'footerSection', label: '푸터 설정' },
    { key: 'eventPopup', label: '이벤트 팝업' },
  ];

  const activeCustomCategory = activeTab.startsWith('custom:')
    ? customCategories.find((c) => `custom:${c.id}` === activeTab)
    : undefined;

  const renderInquiryList = (
    list: ConsultationInquiry[],
    title: string,
    description: string,
    isWork: boolean
  ) => (
    <div className="space-y-6">
      <div className="pb-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-white">{title}</h3>
          <p className="text-xs text-neutral-400 mt-1">{description}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono text-neutral-400">총 {list.length}건</span>
          <button
            type="button"
            onClick={() => void loadInquiries()}
            disabled={inquiriesLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/10 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${inquiriesLoading ? 'animate-spin' : ''}`} />
            <span>{inquiriesLoading ? '동기화 중...' : '새로고침'}</span>
          </button>
        </div>
      </div>

      {inquiriesError && (
        <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-950/30 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{inquiriesError}</span>
        </div>
      )}

      {/* Database, Dual Email & KakaoTalk Channel Info Banner */}
      {(() => {
        const primary =
          homepageConfig.contactSection.notificationEmail?.trim() || DEFAULT_PRIMARY_EMAIL;
        const secondary =
          homepageConfig.contactSection.secondaryNotificationEmail !== undefined
            ? homepageConfig.contactSection.secondaryNotificationEmail.trim()
            : DEFAULT_SECONDARY_EMAIL;
        const recipients = [primary, secondary].filter(Boolean);
        const kakaoChatUrl = buildKakaoChatUrl(homepageConfig.contactSection.kakaoUrl);
        return (
          <div className="p-3.5 rounded-xl border border-white/10 bg-neutral-900/60 flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-neutral-200 font-semibold leading-relaxed">
                실시간 DB 자동 저장 + 이메일 순차 발송:{' '}
                <span className="font-mono text-white">{recipients.join(', ')}</span>
              </p>
              <a
                href={kakaoChatUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FEE500] hover:bg-[#f5dc00] text-[#191919] text-[11px] font-bold transition-colors shrink-0"
              >
                <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3c-5.523 0-10 3.582-10 8 0 2.852 1.848 5.357 4.636 6.713-.205.772-.743 2.793-.852 3.228-.135.54.197.533.414.389.17-.113 2.702-1.835 3.799-2.585.65.094 1.32.145 2.003.145 5.523 0 10-3.582 10-8s-4.477-8-10-8z" />
                </svg>
                <span>카카오톡 채널 ({DEFAULT_KAKAO_CHANNEL_ID})</span>
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {recipients.map((email) => (
                <button
                  key={email}
                  type="button"
                  onClick={() => void handleTestSingleEmail(email)}
                  disabled={testingEmailKey === email}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-neutral-100 border border-white/10 text-[11px] font-medium disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Mail className="h-3 w-3 shrink-0" />
                  <span>
                    {testingEmailKey === email ? `${email} 확인 중...` : `${email} 수신 테스트`}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              • 메일은 동시 요청 차단을 피하기 위해 각 주소로 순차 전송됩니다. 특정 주소로 메일이 오지 않는다면 위 <strong>수신 테스트</strong>를 누른 뒤 해당 받은편지함·스팸함의 <span className="text-neutral-200 font-mono">formsubmit.co</span> <strong>Activate Form</strong> 인증 링크를 클릭해 주세요.<br />
              • 개인 카카오톡 아이디(<span className="text-neutral-200 font-mono">{DEFAULT_KAKAO_CHANNEL_ID}</span>)로 자동 백그라운드 알림을 보내려면 카카오 비즈메시지(알림톡) 유료 API가 필요하며, 현재는 신청 완료 화면과 아래 카드에서 <strong>카카오톡 채널 채팅</strong>으로 신청 내용이 자동 복사되어 바로 연결됩니다.
            </p>
          </div>
        );
      })()}

      {inquiriesLoading && list.length === 0 ? (
        <div className="p-12 text-center border border-white/10 rounded-xl bg-neutral-900/40 text-neutral-400 text-xs">
          상담 신청 내역을 불러오는 중입니다...
        </div>
      ) : list.length === 0 ? (
        <div className="p-12 text-center border border-white/10 rounded-xl bg-neutral-900/40 text-neutral-400 text-xs">
          현재 접수된 {isWork ? '작업 상담 신청' : '레슨 상담 신청'} 내역이 없습니다.
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((inq) => {
            const course = courses.find((c) => c.id === inq.courseId);
            const displayCourseOrType = course
              ? `[${course.level}] ${course.name}`
              : inq.courseId.replace(/^\[작업의뢰\]\s*/, '');

            return (
              <div
                key={inq.id}
                className="p-5 rounded-xl border border-white/10 bg-neutral-900/60 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/5">
                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold text-white">{inq.name}</span>
                    <span className="font-mono text-xs text-neutral-400">{inq.phone}</span>
                    {inq.email && (
                      <span className="text-xs text-neutral-500 hidden sm:inline">
                        ({inq.email})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={inq.status}
                      onChange={(e) =>
                        handleUpdateInquiryStatus(
                          inq.id,
                          e.target.value as ConsultationInquiry['status']
                        )
                      }
                      className={`text-xs px-2.5 py-1 rounded font-semibold border ${
                        inq.status === 'pending'
                          ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                          : inq.status === 'contacted'
                          ? 'bg-blue-950/60 border-blue-500/40 text-blue-300'
                          : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      <option value="pending">대기 중 (미연락)</option>
                      <option value="contacted">연락 완료 (일정 조율)</option>
                      <option value="completed">상담 완료</option>
                    </select>

                    {confirmDeleteInquiryId === inq.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleDeleteInquiry(inq.id)}
                          className="px-2 py-1 text-xs rounded bg-red-600 text-white font-semibold"
                        >
                          삭제 확인
                        </button>
                        <button
                          onClick={() => setConfirmDeleteInquiryId(null)}
                          className="px-2 py-1 text-xs rounded bg-white/10 text-neutral-300"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteInquiryId(inq.id)}
                        className="p-1 text-neutral-500 hover:text-red-400 transition-colors"
                        aria-label="삭제"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-neutral-300">
                  <div>
                    <span className="text-neutral-500 block">
                      {isWork ? '작업 의뢰 분야:' : '희망 수강 과정:'}
                    </span>
                    <span className="font-semibold text-white">{displayCourseOrType}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">음악 경험:</span>
                    <span>{inq.experienceLevel || '-'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">주 DAW / 장르:</span>
                    <span>{inq.daw || inq.genre || '-'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">접수 일시:</span>
                    <span className="font-mono text-neutral-400">{inq.createdAt}</span>
                  </div>
                </div>

                {inq.message && (
                  <div className="p-3 rounded bg-black/40 border border-white/5 text-xs text-neutral-300 leading-relaxed">
                    <span className="font-semibold text-neutral-400 block mb-1">
                      문의 및 희망 일정:
                    </span>
                    {inq.message}
                  </div>
                )}

                <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {inq.pendingSync && (
                      <button
                        type="button"
                        onClick={() => void handleSyncSingleInquiry(inq)}
                        disabled={syncingInquiryId === inq.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-200 font-semibold hover:bg-amber-900/70 disabled:opacity-50 cursor-pointer"
                      >
                        <Cloud className="h-3 w-3" />
                        <span>
                          {syncingInquiryId === inq.id
                            ? '서버 저장 중...'
                            : '서버 동기화 대기 · 지금 저장'}
                        </span>
                      </button>
                    )}

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
                        inq.emailStatus === 'sent'
                          ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
                          : inq.emailStatus === 'failed'
                          ? 'bg-red-950/50 border-red-500/40 text-red-300'
                          : 'bg-neutral-800/70 border-white/10 text-neutral-300'
                      }`}
                    >
                      <Mail className="h-3 w-3 shrink-0" />
                      <span>
                        {inq.emailStatus === 'sent'
                          ? `메일 전송 완료${inq.emailSentAt ? ` (${inq.emailSentAt})` : ''}`
                          : inq.emailStatus === 'failed'
                          ? '메일 전송 실패'
                          : '메일 상태 미확인'}
                      </span>
                    </span>

                    {inq.emailNote && (
                      <span className="text-neutral-400 break-words">{inq.emailNote}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <a
                      href={buildKakaoChatUrl(homepageConfig.contactSection.kakaoUrl)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => void handleCopyInquiryForKakao(inq)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FEE500] hover:bg-[#f5dc00] text-[#191919] font-bold transition-colors"
                    >
                      <svg className="w-3 h-3 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 3c-5.523 0-10 3.582-10 8 0 2.852 1.848 5.357 4.636 6.713-.205.772-.743 2.793-.852 3.228-.135.54.197.533.414.389.17-.113 2.702-1.835 3.799-2.585.65.094 1.32.145 2.003.145 5.523 0 10-3.582 10-8s-4.477-8-10-8z" />
                      </svg>
                      <span>카카오톡 채팅 열기</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleResendInquiryEmail(inq)}
                      disabled={resendingEmailId === inq.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-neutral-100 border border-white/10 font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      <span>{resendingEmailId === inq.id ? '전송 중...' : '메일 재전송'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-6xl h-[92vh] flex flex-col rounded-2xl border border-white/20 bg-neutral-950 text-neutral-200 shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-neutral-900/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white overflow-hidden p-0.5 shrink-0 shadow-sm">
              <OptimizedImage
                src="/assets/aistudio/JG_MUSIC_STUDIO_2dd5aa15.png"
                alt="JG MUSIC STUDIO 로고"
                sizes="32px"
                maxWidth={320}
                priority
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>제이지뮤직스튜디오 통합 관리자 대시보드</span>
                <span className="text-[10px] text-neutral-400 font-mono px-2 py-0.5 rounded bg-white/10">
                  ADMIN v3.1
                </span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated && (
              <button
                type="button"
                disabled={isSyncingAll}
                onClick={() => void handleSyncAllNow()}
                title="발매 작품과 모든 설정을 서버에 즉시 저장하여 다른 기기에 반영합니다"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors shrink-0 cursor-pointer border disabled:opacity-60 ${
                  cloudSyncStatus === 'error'
                    ? 'bg-red-950/60 border-red-500/40 text-red-200 hover:bg-red-900/60'
                    : cloudSyncStatus === 'saved'
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/50'
                    : 'bg-white text-black border-white hover:bg-neutral-200'
                }`}
              >
                <Cloud className={`h-3.5 w-3.5 ${cloudSyncStatus === 'saving' || isSyncingAll ? 'animate-pulse' : ''}`} />
                <span className="hidden sm:inline">
                  {cloudSyncStatus === 'saving' || isSyncingAll
                    ? '서버 저장 중...'
                    : cloudSyncStatus === 'error'
                    ? '재시도 (저장 실패)'
                    : cloudSyncStatus === 'saved'
                    ? '전체 동기화됨'
                    : '전체 서버 저장'}
                </span>
                <span className="sm:hidden">
                  {cloudSyncStatus === 'saving' || isSyncingAll ? '저장중' : '서버저장'}
                </span>
              </button>
            )}
            {isAuthenticated && visitorStats && (
              <button
                type="button"
                onClick={() => setActiveTab('visitors')}
                title="방문자 통계 상세 보기"
                className="hidden lg:inline-flex items-center gap-2.5 px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1 text-emerald-300 font-bold">
                  <Users className="h-3.5 w-3.5" />
                  TODAY {visitorStats.today.toLocaleString()}
                </span>
                <span className="text-neutral-600">|</span>
                <span className="text-neutral-200 font-semibold">
                  TOTAL {visitorStats.total.toLocaleString()}
                </span>
              </button>
            )}
            {isAuthenticated && (
              <button
                onClick={handleLogout}
                className="text-xs text-neutral-400 hover:text-white px-2.5 py-1 border border-white/10 rounded transition-colors"
              >
                로그아웃
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-white/10 rounded-md transition-colors"
              aria-label="닫기"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Saved Toast Notice */}
        {savedNotice && (
          <div className="absolute top-16 right-6 z-30 flex items-center gap-2 bg-white text-black text-xs font-semibold px-4 py-2.5 rounded-md shadow-lg animate-in slide-in-from-top duration-200">
            <CheckCircle className="h-4 w-4" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Content Body */}
        {!isAuthenticated ? (
          /* Password Authentication Gate */
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-md p-8 rounded-xl border border-white/10 bg-neutral-900 text-center space-y-6">
              <div className="h-12 w-12 rounded-full bg-white/10 flex items-center justify-center mx-auto text-white">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">스튜디오 관리자 로그인</h3>
                <p className="text-xs text-neutral-400 mt-2">
                  접근 권한이 필요합니다. 관리자 비밀번호를 입력해주세요.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <input
                    type="password"
                    placeholder="비밀번호 입력"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full px-4 py-3 text-sm bg-neutral-950 border border-white/15 rounded-md text-white placeholder-neutral-500 focus:outline-none focus:border-white"
                  />
                  {authError && (
                    <div className="mt-2 text-xs text-red-400 flex items-center justify-center gap-1">
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>{authError}</span>
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  className="w-full py-3 text-xs font-semibold text-black bg-white hover:bg-neutral-200 rounded-md transition-colors"
                >
                  대시보드 접속
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Authenticated Dashboard View */
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
            {/* Sidebar Navigation */}
            <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-white/10 bg-neutral-900/50 p-4 shrink-0 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  관리 메뉴
                </span>
                <div className="flex items-center gap-1">
                  {isEditingMenuOrder && (
                    <button
                      type="button"
                      onClick={handleResetAdminMenuOrder}
                      className="px-2 py-1 rounded text-[10px] font-medium bg-white/5 hover:bg-white/15 text-neutral-300 transition-colors cursor-pointer"
                    >
                      초기화
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsEditingMenuOrder((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                      isEditingMenuOrder
                        ? 'bg-white text-black'
                        : 'bg-white/10 hover:bg-white/20 text-neutral-200'
                    }`}
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    <span>{isEditingMenuOrder ? '완료' : '순서 편집'}</span>
                  </button>
                </div>
              </div>

              <div className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto md:flex-1">
                {adminMenuOrder.map((tabKey, menuIndex) => {
                  const isActive = activeTab === tabKey;
                  const isDragOver =
                    dragOverInfo?.scope === 'adminMenu' && dragOverInfo.index === menuIndex;

                  let icon: React.ReactNode = null;
                  let label = '';
                  let badge: React.ReactNode = null;
                  let onSelect = () => setActiveTab(tabKey);

                  if (tabKey === 'releases') {
                    icon = <Disc className="h-4 w-4 shrink-0" />;
                    label = '발매 작품 관리';
                    badge = (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold ${
                          isActive ? 'bg-black/15 text-black' : 'bg-white/10 text-neutral-400'
                        }`}
                      >
                        {releases.length}
                      </span>
                    );
                  } else if (tabKey === 'visitors') {
                    icon = <BarChart3 className="h-4 w-4 shrink-0" />;
                    label = '방문자 통계';
                    badge = (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold ${
                          isActive
                            ? 'bg-black/15 text-black'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {visitorStats ? visitorStats.today.toLocaleString() : '...'}
                      </span>
                    );
                    onSelect = () => {
                      setActiveTab('visitors');
                      void loadVisitorStats();
                    };
                  } else if (tabKey === 'lessonInquiries') {
                    icon = <GraduationCap className="h-4 w-4 shrink-0" />;
                    label = '레슨 상담 신청';
                    badge = (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold ${
                          isActive
                            ? 'bg-black/15 text-black'
                            : pendingLessonCount > 0
                            ? 'bg-white text-black'
                            : 'bg-white/10 text-neutral-400'
                        }`}
                      >
                        {lessonInquiries.length}
                      </span>
                    );
                    onSelect = () => {
                      setActiveTab('lessonInquiries');
                      void loadInquiries();
                    };
                  } else if (tabKey === 'workInquiries') {
                    icon = <Briefcase className="h-4 w-4 shrink-0" />;
                    label = '작업 상담 신청';
                    badge = (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold ${
                          isActive
                            ? 'bg-black/15 text-black'
                            : pendingWorkCount > 0
                            ? 'bg-white text-black'
                            : 'bg-white/10 text-neutral-400'
                        }`}
                      >
                        {workInquiries.length}
                      </span>
                    );
                    onSelect = () => {
                      setActiveTab('workInquiries');
                      void loadInquiries();
                    };
                  } else if (tabKey === 'categories') {
                    icon = <FolderPlus className="h-4 w-4 shrink-0" />;
                    label = '전체 카테고리 생성/제거';
                    badge = (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold ${
                          isActive ? 'bg-black/15 text-black' : 'bg-white/10 text-neutral-400'
                        }`}
                      >
                        {sectionOrder.length}
                      </span>
                    );
                  } else if (tabKey === 'homepage') {
                    icon = <LayoutGrid className="h-4 w-4 shrink-0" />;
                    label = '홈페이지 세부 설정';
                  } else if (tabKey === 'typography') {
                    icon = <Type className="h-4 w-4 shrink-0" />;
                    label = '글씨체 & 글씨 크기';
                  } else if (tabKey === 'content') {
                    icon = <Edit3 className="h-4 w-4 shrink-0" />;
                    label = '프로듀서 & 크레딧';
                  } else if (tabKey === 'seo') {
                    icon = <Globe className="h-4 w-4 shrink-0" />;
                    label = 'SEO & 검색 최적화';
                  } else if (tabKey === 'password') {
                    icon = <KeyRound className="h-4 w-4 shrink-0" />;
                    label = '비밀번호 변경';
                    onSelect = () => {
                      setActiveTab('password');
                      setPasswordChangeError('');
                      setPasswordChangeSuccess('');
                    };
                  } else if (tabKey.startsWith('custom:')) {
                    const customCat = customCategories.find((c) => `custom:${c.id}` === tabKey);
                    if (!customCat) return null;
                    icon = <Layers className="h-4 w-4 shrink-0" />;
                    label = customCat.navLabel || customCat.title;
                    if (!customCat.visible) {
                      badge = <span className="text-[10px] opacity-60 shrink-0">숨김</span>;
                    }
                  } else {
                    return null;
                  }

                  return (
                    <div
                      key={tabKey}
                      draggable={isEditingMenuOrder}
                      onDragStart={() =>
                        setDragInfo({ scope: 'adminMenu', index: menuIndex })
                      }
                      onDragOver={(e) => {
                        if (!isEditingMenuOrder || dragInfo?.scope !== 'adminMenu') return;
                        e.preventDefault();
                        setDragOverInfo({ scope: 'adminMenu', index: menuIndex });
                      }}
                      onDrop={(e) => {
                        if (!isEditingMenuOrder || dragInfo?.scope !== 'adminMenu') return;
                        e.preventDefault();
                        handleReorderAdminMenu(dragInfo.index, menuIndex);
                        setDragInfo(null);
                        setDragOverInfo(null);
                      }}
                      onDragEnd={() => {
                        setDragInfo(null);
                        setDragOverInfo(null);
                      }}
                      className={`flex items-center gap-1 rounded-lg transition-all shrink-0 ${
                        isDragOver ? 'ring-1 ring-white bg-white/10' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={onSelect}
                        className={`flex-1 flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap min-w-0 cursor-pointer ${
                          isActive
                            ? 'bg-white text-black font-semibold'
                            : 'text-neutral-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isEditingMenuOrder && (
                            <GripVertical className="h-3.5 w-3.5 opacity-60 shrink-0 cursor-grab" />
                          )}
                          {icon}
                          <span className="truncate">{label}</span>
                        </div>
                        {badge}
                      </button>

                      {isEditingMenuOrder && (
                        <div className="flex items-center gap-0.5 pr-1 shrink-0">
                          <button
                            type="button"
                            disabled={menuIndex === 0}
                            onClick={() => handleReorderAdminMenu(menuIndex, menuIndex - 1)}
                            title="메뉴 위로 이동"
                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={menuIndex === adminMenuOrder.length - 1}
                            onClick={() => handleReorderAdminMenu(menuIndex, menuIndex + 1)}
                            title="메뉴 아래로 이동"
                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block mt-auto pt-4 border-t border-white/10">
                {confirmResetAll ? (
                  <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-950/30 space-y-2">
                    <p className="text-[11px] text-red-200 text-center leading-snug">
                      모든 변경사항을 초기값으로 복원할까요?
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onResetAllData();
                          setConfirmResetAll(false);
                          setActiveTab('releases');
                          showSavedMessage('기본값으로 복원되었습니다.');
                        }}
                        className="flex-1 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold"
                      >
                        복원 실행
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetAll(false)}
                        className="flex-1 py-1.5 rounded bg-white/10 hover:bg-white/20 text-neutral-300 text-[11px]"
                      >
                        취소
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(true)}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs text-neutral-400 hover:text-red-400 border border-white/10 hover:border-red-400/30 rounded-lg transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>초기 데이터 복원</span>
                  </button>
                )}
              </div>
            </div>

            {/* Main Tab Panel Area */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8">
              {/* ================================================================= */}
              {/* TAB: RELEASES MANAGER                                             */}
              {/* ================================================================= */}
              {activeTab === 'releases' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">발매 작품 관리</h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        추가·수정·삭제·순서 변경 시 서버에 자동 저장되어 모바일/다른 기기 접속 시에도 동일하게 표시됩니다.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isSyncingAll}
                        onClick={() => void handleSyncAllNow()}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/10 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isSyncingAll ? 'animate-spin' : ''}`} />
                        <span>{isSyncingAll ? '동기화 중...' : '현재 목록 서버 동기화'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenNewReleaseForm}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-black bg-white hover:bg-neutral-200 rounded-lg transition-colors shadow-sm cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>새 발매 작품 추가</span>
                      </button>
                    </div>
                  </div>

                  {/* Add / Edit Release Form */}
                  {isReleaseFormOpen && (
                    <form
                      onSubmit={handleSaveRelease}
                      className="p-5 sm:p-6 rounded-xl border border-white/20 bg-neutral-900/90 space-y-4 shadow-xl"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <h4 className="text-sm font-bold text-white">
                          {editingReleaseId ? '발매 작품 수정' : '새 발매 작품 등록'}
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setIsReleaseFormOpen(false);
                            setEditingReleaseId(null);
                          }}
                          className="text-xs text-neutral-400 hover:text-white"
                        >
                          닫기
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
                        <div className="sm:col-span-4 space-y-2.5">
                          <label className="block text-xs font-semibold text-neutral-300">
                            앨범 / 포스터 커버 미리보기
                          </label>
                          <div
                            className={`w-full max-w-[200px] rounded-xl overflow-hidden border border-white/15 bg-black flex items-center justify-center ${
                              portfolioCategories.find((c) => c.id === releaseForm.category)
                                ?.aspectRatio === 'poster'
                                ? 'aspect-[3/4]'
                                : 'aspect-square'
                            }`}
                          >
                            <OptimizedImage
                              src={releaseForm.coverUrl}
                              alt="커버 미리보기"
                              sizes="200px"
                              maxWidth={640}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-medium text-white cursor-pointer transition-colors">
                            <Upload className="h-3.5 w-3.5" />
                            <span>이미지 파일 업로드</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleReleaseImageUpload}
                              className="hidden"
                            />
                          </label>
                        </div>

                        <div className="sm:col-span-8 space-y-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                작품명 / 곡 제목 <span className="text-red-400">*</span>
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="예) 밤하늘의 멜로디"
                                value={releaseForm.title}
                                onChange={(e) =>
                                  setReleaseForm({ ...releaseForm, title: e.target.value })
                                }
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white focus:outline-none focus:border-white/40"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                아티스트 / 프로그램 구분
                              </label>
                              <input
                                type="text"
                                placeholder="예) 홍길동 또는 KBS 드라마"
                                value={releaseForm.artist}
                                onChange={(e) =>
                                  setReleaseForm({ ...releaseForm, artist: e.target.value })
                                }
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white focus:outline-none focus:border-white/40"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                카테고리
                              </label>
                              <select
                                value={releaseForm.category}
                                onChange={(e) =>
                                  setReleaseForm({
                                    ...releaseForm,
                                    category: e.target.value,
                                  })
                                }
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white focus:outline-none focus:border-white/40"
                              >
                                {portfolioCategories.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                최신순 정렬 번호 (높을수록 먼저 노출)
                              </label>
                              <input
                                type="number"
                                value={releaseForm.releaseOrder}
                                onChange={(e) =>
                                  setReleaseForm({
                                    ...releaseForm,
                                    releaseOrder: Number(e.target.value),
                                  })
                                }
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono focus:outline-none focus:border-white/40"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              커버 이미지 URL (또는 위 버튼으로 파일 직접 업로드)
                            </label>
                            <input
                              type="text"
                              value={releaseForm.coverUrl}
                              onChange={(e) =>
                                setReleaseForm({ ...releaseForm, coverUrl: e.target.value })
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono focus:outline-none focus:border-white/40"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              유튜브 링크 (선택 — 입력 시 클릭하면 유튜브로 연결)
                            </label>
                            <input
                              type="url"
                              placeholder="https://www.youtube.com/watch?v=..."
                              value={releaseForm.youtubeUrl}
                              onChange={(e) =>
                                setReleaseForm({ ...releaseForm, youtubeUrl: e.target.value })
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono focus:outline-none focus:border-white/40"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setIsReleaseFormOpen(false);
                            setEditingReleaseId(null);
                          }}
                          className="px-4 py-2 text-xs text-neutral-400 hover:text-white"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-black bg-white hover:bg-neutral-200 rounded-md transition-colors"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>{editingReleaseId ? '수정 저장' : '작품 등록'}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Dynamic Filter Tabs + Search Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-900 rounded-xl border border-white/10 text-xs">
                      <button
                        type="button"
                        onClick={() => setReleaseFilter('ALL')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          releaseFilter === 'ALL'
                            ? 'bg-white text-black'
                            : 'text-neutral-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <span>전체</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                            releaseFilter === 'ALL'
                              ? 'bg-black/15 text-black'
                              : 'bg-white/10 text-neutral-400'
                          }`}
                        >
                          {releases.length}
                        </span>
                      </button>
                      {portfolioCategories.map((cat) => {
                        const count = releases.filter(
                          (r) => (r.category || 'MUSIC') === cat.id
                        ).length;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setReleaseFilter(cat.id)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                              releaseFilter === cat.id
                                ? 'bg-white text-black'
                                : 'text-neutral-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            {cat.id === 'PROGRAM' ? (
                              <Film className="w-3.5 h-3.5" />
                            ) : cat.id === 'BGM' ? (
                              <Disc className="w-3.5 h-3.5" />
                            ) : (
                              <Music className="w-3.5 h-3.5" />
                            )}
                            <span>{cat.label}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                                releaseFilter === cat.id
                                  ? 'bg-black/15 text-black'
                                  : 'bg-white/10 text-neutral-400'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="h-3.5 w-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="제목 또는 아티스트 검색..."
                        value={releaseSearch}
                        onChange={(e) => setReleaseSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-xs bg-neutral-900 border border-white/10 rounded-lg text-white placeholder-neutral-500 focus:outline-none focus:border-white/30"
                      />
                    </div>
                  </div>

                  {/* Releases List */}
                  {filteredAdminReleases.length === 0 ? (
                    <div className="p-12 text-center border border-dashed border-white/10 rounded-xl text-xs text-neutral-400">
                      검색 조건에 맞는 발매 작품이 없습니다.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/5 border border-white/10 rounded-xl overflow-hidden bg-neutral-900/30">
                      {filteredAdminReleases.map((item) => {
                        const cat = item.category || 'MUSIC';
                        const catDef = portfolioCategories.find((c) => c.id === cat);
                        const sameCategoryList = sortedReleases.filter(
                          (r) => (r.category || 'MUSIC') === cat
                        );
                        const idxInCat = sameCategoryList.findIndex((r) => r.id === item.id);
                        const isFirstInCat = idxInCat === 0;
                        const isLastInCat = idxInCat === sameCategoryList.length - 1;

                        const isDragTarget =
                          dragOverInfo?.scope === 'releases' && dragOverInfo.index === idxInCat && dragInfo?.extra === cat;

                        return (
                          <div
                            key={item.id}
                            draggable
                            onDragStart={() =>
                              setDragInfo({ scope: 'releases', index: idxInCat, extra: cat })
                            }
                            onDragOver={(e) => {
                              if (dragInfo?.scope !== 'releases') return;
                              e.preventDefault();
                              setDragOverInfo({ scope: 'releases', index: idxInCat });
                            }}
                            onDrop={(e) => {
                              if (dragInfo?.scope !== 'releases') return;
                              e.preventDefault();
                              if (dragInfo.extra !== cat) {
                                showSavedMessage(
                                  '같은 카테고리 내 작품끼리만 드래그로 순서를 변경할 수 있습니다.'
                                );
                              } else {
                                handleMoveReleasePosition(cat, dragInfo.index, idxInCat);
                              }
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            onDragEnd={() => {
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isDragTarget ? 'bg-white/10 ring-1 ring-inset ring-white/40' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                title="드래그하여 순서 변경"
                                className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0"
                              >
                                <GripVertical className="h-4 w-4" />
                              </div>
                              <div className="h-14 w-14 rounded-lg overflow-hidden border border-white/10 bg-black shrink-0">
                                <OptimizedImage
                                  src={item.coverUrl}
                                  alt={item.title}
                                  sizes="56px"
                                  maxWidth={320}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                      cat === 'MUSIC'
                                        ? 'bg-white/10 text-neutral-200 border-white/15'
                                        : cat === 'PROGRAM'
                                        ? 'bg-amber-950/70 text-amber-300 border-amber-500/30'
                                        : cat === 'BGM'
                                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/30'
                                        : 'bg-sky-950/70 text-sky-300 border-sky-500/30'
                                    }`}
                                  >
                                    {catDef?.shortTag || cat}
                                  </span>
                                  <span className="text-[10px] font-mono text-neutral-500">
                                    #{item.releaseOrder}
                                  </span>
                                  {item.youtubeUrl && (
                                    <span className="text-[10px] font-mono text-red-300 bg-red-950/50 border border-red-500/20 px-1.5 py-0.5 rounded">
                                      YouTube
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-sm font-bold text-white truncate">
                                  {item.title}
                                </h4>
                                {item.artist && (
                                  <p className="text-xs text-neutral-400 truncate">{item.artist}</p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 justify-end flex-wrap">
                              <button
                                type="button"
                                disabled={isFirstInCat}
                                onClick={() => handleMoveReleaseEdge(item, 'top')}
                                title="맨 위로"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 disabled:cursor-not-allowed"
                              >
                                <ChevronsUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isFirstInCat}
                                onClick={() => handleSwapReleaseOrder(item, 'up')}
                                title="위로 (최신순)"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 disabled:cursor-not-allowed"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isLastInCat}
                                onClick={() => handleSwapReleaseOrder(item, 'down')}
                                title="아래로"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 disabled:cursor-not-allowed"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isLastInCat}
                                onClick={() => handleMoveReleaseEdge(item, 'bottom')}
                                title="맨 아래로"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 disabled:cursor-not-allowed"
                              >
                                <ChevronsDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditRelease(item)}
                                className="px-2.5 py-1.5 text-xs font-medium rounded bg-white/10 hover:bg-white/20 text-white"
                              >
                                수정
                              </button>
                              {confirmDeleteReleaseId === item.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRelease(item.id)}
                                    className="px-2.5 py-1.5 text-xs font-semibold rounded bg-red-600 hover:bg-red-500 text-white"
                                  >
                                    삭제 확인
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReleaseId(null)}
                                    className="px-2 py-1.5 text-xs rounded bg-white/10 text-neutral-300"
                                  >
                                    취소
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReleaseId(item.id)}
                                  className="px-2.5 py-1.5 text-xs font-medium rounded bg-red-950/40 hover:bg-red-950/80 text-red-400"
                                >
                                  삭제
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB: VISITOR ANALYTICS (투데이 / 전체 / 시간별 / 유입경로 / 검색어)    */}
              {/* ================================================================= */}
              {activeTab === 'visitors' && (
                <div className="space-y-6 max-w-5xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">홈페이지 방문자 상세 통계</h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        일별·누적 방문자 수, 시간대별 접속 분포(KST), 유입 사이트, 검색어 및 최근 접속 로그를 확인합니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadVisitorStats()}
                      disabled={visitorStatsLoading}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/10 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${visitorStatsLoading ? 'animate-spin' : ''}`}
                      />
                      <span>{visitorStatsLoading ? '불러오는 중...' : '새로고침'}</span>
                    </button>
                  </div>

                  {visitorStatsError && (
                    <div className="p-4 rounded-xl border border-red-500/40 bg-red-950/30 text-xs text-red-300 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{visitorStatsError}</span>
                    </div>
                  )}

                  {/* Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* TODAY */}
                    <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 to-neutral-900/80 p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-bold">
                          TODAY · 오늘 방문자
                        </span>
                        <Users className="h-4 w-4 text-emerald-300" />
                      </div>
                      <div className="text-3xl font-extrabold font-mono text-white tracking-tight">
                        {visitorStats ? `${visitorStats.today.toLocaleString()}명` : '—'}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-400 pt-1">
                        <span>{visitorStats?.todayDateKey || '-'} (KST)</span>
                        {visitorStats && (
                          <span
                            className={`font-mono font-semibold ${
                              visitorStats.today - visitorStats.yesterday >= 0
                                ? 'text-emerald-300'
                                : 'text-neutral-400'
                            }`}
                          >
                            {visitorStats.today - visitorStats.yesterday >= 0
                              ? `+${visitorStats.today - visitorStats.yesterday}`
                              : visitorStats.today - visitorStats.yesterday}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* TOTAL */}
                    <div className="rounded-xl border border-white/15 bg-neutral-900/70 p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-300 font-bold">
                          TOTAL · 전체 누적
                        </span>
                        <TrendingUp className="h-4 w-4 text-white" />
                      </div>
                      <div className="text-3xl font-extrabold font-mono text-white tracking-tight">
                        {visitorStats ? `${visitorStats.total.toLocaleString()}명` : '—'}
                      </div>
                      <div className="text-[11px] text-neutral-400 pt-1">
                        전체 누적 방문자 수
                      </div>
                    </div>

                    {/* YESTERDAY */}
                    <div className="rounded-xl border border-white/10 bg-neutral-900/40 p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                          YESTERDAY · 어제
                        </span>
                        <Calendar className="h-4 w-4 text-neutral-400" />
                      </div>
                      <div className="text-3xl font-extrabold font-mono text-neutral-200 tracking-tight">
                        {visitorStats ? `${visitorStats.yesterday.toLocaleString()}명` : '—'}
                      </div>
                      <div className="text-[11px] text-neutral-500 pt-1">
                        한국 시간(KST) 기준
                      </div>
                    </div>

                    {/* TOP REFERRER */}
                    <div className="rounded-xl border border-white/10 bg-neutral-900/40 p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                          TOP · 최다 유입
                        </span>
                        <Link2 className="h-4 w-4 text-neutral-400" />
                      </div>
                      <div className="text-xl font-bold text-white tracking-tight truncate pt-1">
                        {visitorStats?.referrers?.[0]?.source || '집계 대기 중'}
                      </div>
                      <div className="text-[11px] text-neutral-400 pt-1 font-mono">
                        {visitorStats?.referrers?.[0]
                          ? `${visitorStats.referrers[0].count.toLocaleString()}회 유입`
                          : '신규 접속 시 자동 집계'}
                      </div>
                    </div>
                  </div>

                  {/* Hourly Visitors Chart (KST 00~23시) */}
                  {visitorStats && (
                    <div className="rounded-xl border border-white/10 bg-neutral-900/50 p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Clock className="h-4 w-4 text-emerald-300" />
                          <h4 className="text-sm font-bold text-white">시간별 방문자 분포 (KST 00~23시)</h4>
                        </div>
                        <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-950 border border-white/10 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setHourlyViewMode('today')}
                            className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                              hourlyViewMode === 'today'
                                ? 'bg-white text-black'
                                : 'text-neutral-400 hover:text-white'
                            }`}
                          >
                            오늘 ({visitorStats.todayDateKey})
                          </button>
                          <button
                            type="button"
                            onClick={() => setHourlyViewMode('total')}
                            className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                              hourlyViewMode === 'total'
                                ? 'bg-white text-black'
                                : 'text-neutral-400 hover:text-white'
                            }`}
                          >
                            전체 누적
                          </button>
                        </div>
                      </div>

                      {(() => {
                        const series =
                          hourlyViewMode === 'today'
                            ? visitorStats.todayHourly
                            : visitorStats.totalHourly;
                        const totalInSeries = series.reduce((sum, item) => sum + item.count, 0);
                        const maxHourly = Math.max(1, ...series.map((item) => item.count));
                        const peak = series.reduce(
                          (best, item) => (item.count > best.count ? item : best),
                          series[0] || { hour: 0, label: '00시', count: 0 }
                        );

                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400 font-mono">
                              <span>
                                세션 합계: <strong className="text-white">{totalInSeries.toLocaleString()}회</strong>
                              </span>
                              <span>
                                최다 접속 시간:{' '}
                                <strong className="text-emerald-300">
                                  {peak && peak.count > 0 ? `${peak.label} (${peak.count}회)` : '데이터 없음'}
                                </strong>
                              </span>
                            </div>

                            <div className="overflow-x-auto pb-2">
                              <div className="min-w-[560px] grid grid-cols-24 gap-1 items-end h-36 pt-4">
                                {series.map((slot) => {
                                  const heightPct =
                                    slot.count > 0
                                      ? Math.max(8, Math.round((slot.count / maxHourly) * 100))
                                      : 3;
                                  const isPeak = peak && peak.count > 0 && slot.hour === peak.hour;
                                  return (
                                    <div
                                      key={slot.hour}
                                      title={`${slot.label}: ${slot.count}회`}
                                      className="flex flex-col items-center justify-end h-full gap-1 group"
                                    >
                                      <span
                                        className={`text-[9px] font-mono leading-none ${
                                          slot.count > 0
                                            ? isPeak
                                              ? 'text-emerald-300 font-bold'
                                              : 'text-neutral-300'
                                            : 'text-transparent group-hover:text-neutral-500'
                                        }`}
                                      >
                                        {slot.count}
                                      </span>
                                      <div className="w-full flex-1 flex items-end">
                                        <div
                                          style={{ height: `${heightPct}%` }}
                                          className={`w-full rounded-t transition-all ${
                                            slot.count === 0
                                              ? 'bg-white/5'
                                              : isPeak
                                              ? 'bg-emerald-400'
                                              : hourlyViewMode === 'today'
                                              ? 'bg-emerald-400/55 hover:bg-emerald-300'
                                              : 'bg-white/35 hover:bg-white/60'
                                          }`}
                                        />
                                      </div>
                                      <span className="text-[9px] font-mono text-neutral-500">
                                        {String(slot.hour).padStart(2, '0')}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Referrer Sites & Search Keywords Grid */}
                  {visitorStats && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Referrer Sources */}
                      <div className="rounded-xl border border-white/10 bg-neutral-900/50 p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            <Link2 className="h-4 w-4 text-neutral-300" />
                            <span>유입 사이트 / 경로별 현황</span>
                          </h4>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {visitorStats.referrers.length}개 경로
                          </span>
                        </div>

                        {visitorStats.referrers.length === 0 ? (
                          <p className="text-xs text-neutral-500 py-8 text-center">
                            아직 수집된 유입 경로 데이터가 없습니다. 신규 접속 시 자동으로 기록됩니다.
                          </p>
                        ) : (
                          (() => {
                            const totalRefCount = Math.max(
                              1,
                              visitorStats.referrers.reduce((sum, r) => sum + r.count, 0)
                            );
                            return (
                              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                                {visitorStats.referrers.map((ref) => {
                                  const pct = Math.round((ref.count / totalRefCount) * 100);
                                  return (
                                    <div key={ref.refId} className="space-y-1">
                                      <div className="flex items-center justify-between text-xs gap-2">
                                        <div className="min-w-0">
                                          <span className="font-semibold text-white">{ref.source}</span>
                                          {ref.host && ref.host !== 'direct' && (
                                            <span className="ml-2 text-[10px] font-mono text-neutral-500 truncate">
                                              {ref.host}
                                            </span>
                                          )}
                                        </div>
                                        <span className="font-mono text-neutral-300 shrink-0">
                                          {ref.count.toLocaleString()}회 ({pct}%)
                                        </span>
                                      </div>
                                      <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                                        <div
                                          className="h-full bg-white/70 rounded-full"
                                          style={{ width: `${Math.max(4, pct)}%` }}
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })()
                        )}
                      </div>

                      {/* Search Keywords */}
                      <div className="rounded-xl border border-white/10 bg-neutral-900/50 p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            <Search className="h-4 w-4 text-neutral-300" />
                            <span>유입 검색어 / 키워드 현황</span>
                          </h4>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {visitorStats.keywords.length}개 키워드
                          </span>
                        </div>

                        {visitorStats.keywords.length === 0 ? (
                          <div className="py-6 text-center space-y-2">
                            <p className="text-xs text-neutral-400">
                              아직 수집된 검색어가 없습니다.
                            </p>
                            <p className="text-[11px] text-neutral-500 leading-relaxed">
                              네이버·구글 등 HTTPS 보안 검색은 브라우저 개인정보 정책상 검색어를 숨기고 도메인(예: search.naver.com)만 전달하는 경우가 많습니다.
                              전달된 검색어 또는 광고/링크의 <code className="text-neutral-300">utm_term</code> 파라미터는 즉시 이곳에 표시됩니다.
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-white/5 border border-white/5 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                            {visitorStats.keywords.map((kw) => (
                              <div
                                key={kw.kwId}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-neutral-950/50"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-white truncate">{kw.keyword}</div>
                                  <div className="text-[10px] text-neutral-500">
                                    {kw.source} · 최근 {kw.lastDateKey}
                                  </div>
                                </div>
                                <span className="font-mono font-bold text-emerald-300 shrink-0">
                                  {kw.count.toLocaleString()}회
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Last 7 Days Chart */}
                  {visitorStats && (
                    <div className="rounded-xl border border-white/10 bg-neutral-900/50 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-white">최근 7일 일별 방문자 추이</h4>
                        <span className="text-[11px] font-mono text-neutral-400">
                          최근 7일 합계:{' '}
                          {visitorStats.dailyHistory
                            .reduce((sum, item) => sum + item.count, 0)
                            .toLocaleString()}
                          명
                        </span>
                      </div>

                      {(() => {
                        const maxVal = Math.max(
                          1,
                          ...visitorStats.dailyHistory.map((item) => item.count)
                        );
                        return (
                          <div className="grid grid-cols-7 gap-2 sm:gap-3 pt-2 items-end h-40">
                            {visitorStats.dailyHistory.map((day, idx) => {
                              const isToday = idx === visitorStats.dailyHistory.length - 1;
                              const heightPct = Math.max(6, Math.round((day.count / maxVal) * 100));
                              return (
                                <div
                                  key={day.dateKey}
                                  className="flex flex-col items-center justify-end h-full gap-1.5"
                                >
                                  <span
                                    className={`text-[11px] font-mono font-bold ${
                                      isToday ? 'text-emerald-300' : 'text-neutral-300'
                                    }`}
                                  >
                                    {day.count}
                                  </span>
                                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                                    <div
                                      style={{ height: `${heightPct}%` }}
                                      className={`w-full rounded-t-md transition-all ${
                                        isToday
                                          ? 'bg-emerald-400'
                                          : 'bg-white/25 hover:bg-white/40'
                                      }`}
                                    />
                                  </div>
                                  <span
                                    className={`text-[10px] font-mono ${
                                      isToday ? 'text-emerald-300 font-bold' : 'text-neutral-400'
                                    }`}
                                  >
                                    {isToday ? '오늘' : day.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Recent Visit Logs */}
                  {visitorStats && (
                    <div className="rounded-xl border border-white/10 bg-neutral-900/50 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-white">최근 접속 상세 로그</h4>
                        <span className="text-[11px] font-mono text-neutral-400">
                          최근 {visitorStats.recentLogs.length}건
                        </span>
                      </div>

                      {visitorStats.recentLogs.length === 0 ? (
                        <p className="text-xs text-neutral-500 py-6 text-center">
                          아직 기록된 상세 접속 로그가 없습니다.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs min-w-[600px]">
                            <thead className="text-[11px] text-neutral-400 border-b border-white/10">
                              <tr>
                                <th className="py-2 pr-3 font-medium">접속 시각 (KST)</th>
                                <th className="py-2 px-3 font-medium">기기</th>
                                <th className="py-2 px-3 font-medium">유입 경로</th>
                                <th className="py-2 px-3 font-medium">검색어</th>
                                <th className="py-2 pl-3 font-medium">접속 페이지</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {visitorStats.recentLogs.map((log) => (
                                <tr key={log.logId} className="hover:bg-white/[0.02]">
                                  <td className="py-2.5 pr-3 font-mono text-neutral-300 whitespace-nowrap">
                                    {log.dateKey} {log.timeLabel}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1 text-neutral-300">
                                      {log.deviceType === 'mobile' ? (
                                        <Smartphone className="h-3.5 w-3.5 text-neutral-400" />
                                      ) : log.deviceType === 'tablet' ? (
                                        <Tablet className="h-3.5 w-3.5 text-neutral-400" />
                                      ) : (
                                        <Monitor className="h-3.5 w-3.5 text-neutral-400" />
                                      )}
                                      {log.deviceType === 'mobile'
                                        ? '모바일'
                                        : log.deviceType === 'tablet'
                                        ? '태블릿'
                                        : 'PC'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-medium text-white">{log.source}</div>
                                    {log.referrerHost && log.referrerHost !== 'direct' && (
                                      <div className="text-[10px] font-mono text-neutral-500 truncate max-w-[180px]">
                                        {log.referrerHost}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    {log.keyword ? (
                                      <span className="text-emerald-300 font-medium">{log.keyword}</span>
                                    ) : (
                                      <span className="text-neutral-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 pl-3 font-mono text-neutral-400 truncate max-w-[160px]">
                                    {log.landingPath || '/'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-white/10 bg-neutral-900/40 p-4 text-[11px] text-neutral-400 space-y-1 leading-relaxed">
                    <p className="text-neutral-200 font-semibold">방문자 통계 수집 안내</p>
                    <p>
                      • 오늘 방문자(TODAY)와 전체 누적(TOTAL)은 동일 브라우저 기준 1일 1회 카운트되며, 시간별·유입 경로·접속 로그는 브라우저 세션 단위로 집계됩니다.
                    </p>
                    <p>
                      • 검색 엔진의 보안 정책(HTTPS Referrer Policy)에 따라 실제 검색어가 숨겨지는 경우가 있으며, 이때도 네이버 검색/구글 검색 등 유입 사이트 정보는 정확히 기록됩니다.
                    </p>
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB: LESSON INQUIRIES (레슨 상담 신청 전용)                         */}
              {/* ================================================================= */}
              {activeTab === 'lessonInquiries' &&
                renderInquiryList(
                  lessonInquiries,
                  '레슨 상담 신청 관리',
                  '1:1 미디·작곡·피아노 레슨 방문 상담으로 접수된 내역입니다.',
                  false
                )}

              {/* ================================================================= */}
              {/* TAB: WORK INQUIRIES (작업 상담 신청 전용)                           */}
              {/* ================================================================= */}
              {activeTab === 'workInquiries' &&
                renderInquiryList(
                  workInquiries,
                  '작업 상담 신청 관리',
                  '음원 제작, 작/편곡, MIDI 스트링·피아노 편곡 등 작업 의뢰로 접수된 내역입니다.',
                  true
                )}

              {/* ================================================================= */}
              {/* TAB: FULL CATEGORY CREATOR / REMOVER (전체 카테고리 생성 및 제거)     */}
              {/* ================================================================= */}
              {activeTab === 'categories' && (
                <div className="space-y-8 max-w-4xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">전체 카테고리 생성 및 제거</h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        홈페이지 상단 메뉴·섹션 카테고리와 발매 작품 카테고리를 자유롭게 추가, 순서 변경, 삭제할 수 있습니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsNewCatFormOpen(!isNewCatFormOpen)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-black bg-white hover:bg-neutral-200 rounded-lg transition-colors shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                      <span>새 홈페이지 카테고리 만들기</span>
                    </button>
                  </div>

                  {/* Create New Custom Homepage Category Form */}
                  {isNewCatFormOpen && (
                    <form
                      onSubmit={handleCreateCustomCategory}
                      className="p-5 sm:p-6 rounded-xl border border-white/20 bg-neutral-900/90 space-y-4 shadow-xl"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <h4 className="text-sm font-bold text-white">
                          새 홈페이지 카테고리 생성 (상단 메뉴 & 섹션 자동 추가)
                        </h4>
                        <button
                          type="button"
                          onClick={() => setIsNewCatFormOpen(false)}
                          className="text-xs text-neutral-400 hover:text-white"
                        >
                          닫기
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            상단 메뉴 / 카테고리 이름 <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="예) 스튜디오 장비, 수강생 후기, Q&A"
                            value={newCustomCatForm.navLabel}
                            onChange={(e) =>
                              setNewCustomCatForm({
                                ...newCustomCatForm,
                                navLabel: e.target.value,
                              })
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            섹션 큰 제목 (미입력 시 메뉴명과 동일)
                          </label>
                          <input
                            type="text"
                            placeholder="예) STUDIO EQUIPMENT"
                            value={newCustomCatForm.title}
                            onChange={(e) =>
                              setNewCustomCatForm({ ...newCustomCatForm, title: e.target.value })
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            영문 배지 태그
                          </label>
                          <input
                            type="text"
                            placeholder="예) EQUIPMENT"
                            value={newCustomCatForm.badge}
                            onChange={(e) =>
                              setNewCustomCatForm({ ...newCustomCatForm, badge: e.target.value })
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            표시 레이아웃 스타일
                          </label>
                          <select
                            value={newCustomCatForm.layout}
                            onChange={(e) =>
                              setNewCustomCatForm({
                                ...newCustomCatForm,
                                layout: e.target.value as 'cards' | 'list' | 'banner',
                              })
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          >
                            <option value="cards">카드 그리드형 (3열 카드)</option>
                            <option value="list">리스트형 (목록/표 형태)</option>
                            <option value="banner">와이드 배너형</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          섹션 소개 설명
                        </label>
                        <input
                          type="text"
                          placeholder="카테고리에 대한 간단한 안내 문구"
                          value={newCustomCatForm.subtitle}
                          onChange={(e) =>
                            setNewCustomCatForm({ ...newCustomCatForm, subtitle: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsNewCatFormOpen(false)}
                          className="px-4 py-2 text-xs text-neutral-400 hover:text-white"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-black bg-white hover:bg-neutral-200 rounded-md"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>카테고리 생성 및 배치</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* 1. Active Homepage Categories & Sections Order */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-white">
                      현재 홈페이지 섹션 & 카테고리 ({sectionOrder.length}개)
                    </h4>
                    <div className="divide-y divide-white/5 border border-white/10 rounded-xl bg-neutral-900/50 overflow-hidden">
                      {sectionOrder.map((secId, index) => {
                        const builtIn = BUILTIN_SECTION_META[secId];
                        const custom = customCategories.find((c) => c.id === secId);
                        if (!builtIn && !custom) return null;

                        const title = builtIn
                          ? builtIn.title
                          : `${custom!.navLabel} (${custom!.title})`;
                        const desc = builtIn
                          ? builtIn.desc
                          : custom!.subtitle || '사용자 추가 커스텀 카테고리';
                        const visible = builtIn
                          ? homepageConfig.sections[builtIn.visKey]
                          : custom!.visible;

                        const isDragTarget =
                          dragOverInfo?.scope === 'sectionOrder' && dragOverInfo.index === index;

                        return (
                          <div
                            key={secId}
                            draggable
                            onDragStart={() => setDragInfo({ scope: 'sectionOrder', index })}
                            onDragOver={(e) => {
                              if (dragInfo?.scope !== 'sectionOrder') return;
                              e.preventDefault();
                              setDragOverInfo({ scope: 'sectionOrder', index });
                            }}
                            onDrop={(e) => {
                              if (dragInfo?.scope !== 'sectionOrder') return;
                              e.preventDefault();
                              handleReorderSectionOrder(dragInfo.index, index);
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            onDragEnd={() => {
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isDragTarget ? 'bg-white/10 ring-1 ring-inset ring-white/40' : 'hover:bg-white/[0.02]'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div
                                title="드래그하여 섹션 순서 변경"
                                className="p-1 mt-0.5 text-neutral-500 hover:text-white cursor-grab shrink-0"
                              >
                                <GripVertical className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[10px] font-mono text-neutral-500">
                                    #{index + 1}
                                  </span>
                                  <span className="text-sm font-bold text-white">{title}</span>
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                      builtIn
                                        ? 'bg-white/10 text-neutral-300'
                                        : 'bg-sky-950/80 text-sky-300 border border-sky-500/30'
                                    }`}
                                  >
                                    {builtIn ? '기본 카테고리' : '추가된 카테고리'}
                                  </span>
                                </div>
                                <p className="text-xs text-neutral-400 truncate">{desc}</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => handleMoveSectionOrder(index, 'up')}
                                title="위로 이동"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === sectionOrder.length - 1}
                                onClick={() => handleMoveSectionOrder(index, 'down')}
                                title="아래로 이동"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (builtIn) {
                                    setHomepageConfig((prev) => ({
                                      ...prev,
                                      sections: {
                                        ...prev.sections,
                                        [builtIn.visKey]: !visible,
                                      },
                                    }));
                                  } else if (custom) {
                                    handleUpdateCustomCategory(custom.id, { visible: !visible });
                                  }
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold border ${
                                  visible
                                    ? 'bg-white text-black border-white'
                                    : 'bg-neutral-950 text-neutral-400 border-white/15'
                                }`}
                              >
                                {visible ? (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    <span>노출</span>
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3 w-3" />
                                    <span>숨김</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (builtIn) {
                                    setHomepageSubTab(builtIn.subTab);
                                    setActiveTab('homepage');
                                  } else if (custom) {
                                    setActiveTab(`custom:${custom.id}`);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded text-xs font-medium bg-white/10 hover:bg-white/20 text-white"
                              >
                                세부 편집
                              </button>

                              {confirmRemoveSectionId === secId ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSection(secId)}
                                    className="px-2.5 py-1.5 rounded text-xs font-bold bg-red-600 hover:bg-red-500 text-white"
                                  >
                                    제거 확인
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveSectionId(null)}
                                    className="px-2 py-1.5 rounded text-xs bg-white/10 text-neutral-300"
                                  >
                                    취소
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveSectionId(secId)}
                                  className="px-2.5 py-1.5 rounded text-xs font-medium bg-red-950/40 hover:bg-red-950/80 text-red-400"
                                >
                                  제거
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Removed Built-in Sections Recovery */}
                    {removedBuiltInSectionIds.length > 0 && (
                      <div className="p-4 rounded-xl border border-dashed border-white/15 bg-neutral-900/30 space-y-2">
                        <div className="text-xs font-semibold text-neutral-300">
                          제거된 기본 카테고리 (원할 때 다시 추가 가능)
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {removedBuiltInSectionIds.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleRestoreBuiltInSection(id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{BUILTIN_SECTION_META[id].title} 다시 추가</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. Portfolio (발매 작품) Sub-Categories Create / Edit / Remove */}
                  <div className="space-y-4 p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        발매 작품 세부 카테고리 관리 (자유 생성 / 수정 / 제거)
                      </h4>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        발매 작품 상단 탭과 내비게이션 드롭다운에 표시되는 카테고리를 추가하거나 제거할 수 있습니다.
                      </p>
                    </div>

                    {/* Add Portfolio Category Form */}
                    <form
                      onSubmit={handleAddPortfolioCategory}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3.5 rounded-lg border border-white/10 bg-neutral-950/70"
                    >
                      <input
                        type="text"
                        required
                        placeholder="탭 표시명 (예: 4. OST)"
                        value={newPortfolioCatForm.label}
                        onChange={(e) =>
                          setNewPortfolioCatForm({
                            ...newPortfolioCatForm,
                            label: e.target.value,
                          })
                        }
                        className="sm:col-span-4 px-3 py-2 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                      />
                      <input
                        type="text"
                        placeholder="배지 태그 (예: OST)"
                        value={newPortfolioCatForm.shortTag}
                        onChange={(e) =>
                          setNewPortfolioCatForm({
                            ...newPortfolioCatForm,
                            shortTag: e.target.value,
                          })
                        }
                        className="sm:col-span-3 px-3 py-2 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                      />
                      <select
                        value={newPortfolioCatForm.aspectRatio}
                        onChange={(e) =>
                          setNewPortfolioCatForm({
                            ...newPortfolioCatForm,
                            aspectRatio: e.target.value as 'square' | 'poster',
                          })
                        }
                        className="sm:col-span-3 px-3 py-2 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                      >
                        <option value="square">1:1 정사각형 (앨범)</option>
                        <option value="poster">3:4 포스터형 (방송)</option>
                      </select>
                      <button
                        type="submit"
                        className="sm:col-span-2 py-2 px-3 rounded bg-white text-black text-xs font-bold hover:bg-neutral-200 flex items-center justify-center gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>추가</span>
                      </button>
                    </form>

                    {/* List of Portfolio Categories */}
                    <div className="space-y-2.5">
                      {portfolioCategories.map((cat, idx) => {
                        const count = releases.filter(
                          (r) => (r.category || 'MUSIC') === cat.id
                        ).length;
                        const rowKey = `pcat:${cat.id}`;
                        const isDragTarget =
                          dragOverInfo?.scope === 'portfolioCat' && dragOverInfo.index === idx;

                        return (
                          <div
                            key={cat.id}
                            draggable={dragEnabledKey === rowKey}
                            onDragStart={() => setDragInfo({ scope: 'portfolioCat', index: idx })}
                            onDragOver={(e) => {
                              if (dragInfo?.scope !== 'portfolioCat') return;
                              e.preventDefault();
                              setDragOverInfo({ scope: 'portfolioCat', index: idx });
                            }}
                            onDrop={(e) => {
                              if (dragInfo?.scope !== 'portfolioCat') return;
                              e.preventDefault();
                              handleReorderPortfolioCategory(dragInfo.index, idx);
                              setDragInfo(null);
                              setDragOverInfo(null);
                              setDragEnabledKey(null);
                            }}
                            onDragEnd={() => {
                              setDragInfo(null);
                              setDragOverInfo(null);
                              setDragEnabledKey(null);
                            }}
                            className={`p-3 rounded-lg border bg-neutral-950/60 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center transition-colors ${
                              isDragTarget ? 'border-white ring-1 ring-white/40' : 'border-white/10'
                            }`}
                          >
                            <div className="sm:col-span-4 flex items-center gap-2">
                              <button
                                type="button"
                                title="드래그하여 카테고리 순서 변경"
                                onMouseEnter={() => setDragEnabledKey(rowKey)}
                                onMouseLeave={() => setDragEnabledKey(null)}
                                onPointerDown={() => setDragEnabledKey(rowKey)}
                                className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0 mt-3"
                              >
                                <GripVertical className="h-4 w-4" />
                              </button>
                              <div className="flex-1 min-w-0">
                                <label className="block text-[10px] text-neutral-500 mb-0.5">
                                  #{idx + 1} 탭 이름 ({count}개 작품)
                                </label>
                                <input
                                  type="text"
                                  value={cat.label}
                                  onChange={(e) =>
                                    handleUpdatePortfolioCategory(cat.id, { label: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                                />
                              </div>
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                카드 상단 배지
                              </label>
                              <input
                                type="text"
                                value={cat.shortTag}
                                onChange={(e) =>
                                  handleUpdatePortfolioCategory(cat.id, {
                                    shortTag: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                카드 비율
                              </label>
                              <select
                                value={cat.aspectRatio}
                                onChange={(e) =>
                                  handleUpdatePortfolioCategory(cat.id, {
                                    aspectRatio: e.target.value as 'square' | 'poster',
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                              >
                                <option value="square">1:1 정사각형</option>
                                <option value="poster">3:4 포스터형</option>
                              </select>
                            </div>
                            <div className="sm:col-span-3 flex items-center justify-end gap-1 pt-2 sm:pt-4">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMovePortfolioCategory(idx, 'up')}
                                title="위로 이동"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === portfolioCategories.length - 1}
                                onClick={() => handleMovePortfolioCategory(idx, 'down')}
                                title="아래로 이동"
                                className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              {confirmRemovePortfolioCatId === cat.id ? (
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePortfolioCategory(cat.id)}
                                    className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                                  >
                                    확인
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemovePortfolioCatId(null)}
                                    className="px-2 py-1 rounded bg-white/10 text-neutral-300 text-[11px]"
                                  >
                                    취소
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={portfolioCategories.length <= 1}
                                  onClick={() => setConfirmRemovePortfolioCatId(cat.id)}
                                  className="px-2.5 py-1.5 rounded bg-red-950/40 hover:bg-red-950/80 text-red-400 text-xs font-medium disabled:opacity-25"
                                >
                                  제거
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB: CUSTOM CATEGORY EDITOR (사용자 추가 카테고리 세부 편집)         */}
              {/* ================================================================= */}
              {activeCustomCategory && (
                <div className="space-y-6 max-w-4xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <div className="text-[11px] font-mono text-sky-400 mb-1">
                        USER CUSTOM CATEGORY
                      </div>
                      <h3 className="text-xl font-bold text-white">
                        {activeCustomCategory.navLabel || activeCustomCategory.title} 관리
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateCustomCategory(activeCustomCategory.id, {
                            visible: !activeCustomCategory.visible,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border ${
                          activeCustomCategory.visible
                            ? 'bg-white text-black border-white'
                            : 'bg-neutral-900 text-neutral-400 border-white/15'
                        }`}
                      >
                        {activeCustomCategory.visible ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>홈페이지 노출 중</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>숨김 상태</span>
                          </>
                        )}
                      </button>

                      {confirmRemoveSectionId === activeCustomCategory.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleRemoveSection(activeCustomCategory.id)}
                            className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold"
                          >
                            카테고리 완전 삭제
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveSectionId(null)}
                            className="px-2.5 py-2 rounded-lg bg-white/10 text-neutral-300 text-xs"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveSectionId(activeCustomCategory.id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-red-950/50 hover:bg-red-950/80 text-red-400 text-xs font-semibold"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>카테고리 삭제</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Header & Layout Settings */}
                  <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          상단 메뉴(GNB) & 사이드바 이름
                        </label>
                        <input
                          type="text"
                          value={activeCustomCategory.navLabel}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              navLabel: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-xs text-neutral-200 cursor-pointer pb-2">
                          <input
                            type="checkbox"
                            checked={activeCustomCategory.showInNav}
                            onChange={(e) =>
                              handleUpdateCustomCategory(activeCustomCategory.id, {
                                showInNav: e.target.checked,
                              })
                            }
                            className="rounded border-white/20"
                          />
                          <span>상단 네비게이션 메뉴바에 표시</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          영문 배지
                        </label>
                        <input
                          type="text"
                          value={activeCustomCategory.badge}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              badge: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          섹션 제목
                        </label>
                        <input
                          type="text"
                          value={activeCustomCategory.title}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              title: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          레이아웃
                        </label>
                        <select
                          value={activeCustomCategory.layout}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              layout: e.target.value as 'cards' | 'list' | 'banner',
                            })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        >
                          <option value="cards">카드 그리드형 (3열)</option>
                          <option value="list">리스트형 (목록)</option>
                          <option value="banner">와이드 배너형</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1">
                        섹션 부제목 (줄바꿈 지원)
                      </label>
                      <textarea
                        rows={2}
                        value={activeCustomCategory.subtitle}
                        onChange={(e) =>
                          handleUpdateCustomCategory(activeCustomCategory.id, {
                            subtitle: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                      />
                    </div>
                  </div>

                  {/* Items inside this custom category */}
                  <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-white">
                        카테고리 내 항목 ({activeCustomCategory.items.length}개)
                      </h4>
                      <button
                        type="button"
                        onClick={() => handleAddCustomCard(activeCustomCategory.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>새 항목 추가</span>
                      </button>
                    </div>

                    <div className="space-y-4">
                      {activeCustomCategory.items.map((item, idx) => {
                        const rowKey = `ccard:${item.id}`;
                        const isDragTarget =
                          dragOverInfo?.scope === 'customCard' && dragOverInfo.index === idx;
                        return (
                          <div
                            key={item.id}
                            draggable={dragEnabledKey === rowKey}
                            onDragStart={() =>
                              setDragInfo({
                                scope: 'customCard',
                                index: idx,
                                extra: activeCustomCategory.id,
                              })
                            }
                            onDragOver={(e) => {
                              if (dragInfo?.scope !== 'customCard') return;
                              e.preventDefault();
                              setDragOverInfo({ scope: 'customCard', index: idx });
                            }}
                            onDrop={(e) => {
                              if (dragInfo?.scope !== 'customCard') return;
                              e.preventDefault();
                              handleReorderCustomCard(activeCustomCategory.id, dragInfo.index, idx);
                              setDragInfo(null);
                              setDragOverInfo(null);
                              setDragEnabledKey(null);
                            }}
                            onDragEnd={() => {
                              setDragInfo(null);
                              setDragOverInfo(null);
                              setDragEnabledKey(null);
                            }}
                            className={`p-4 rounded-xl border bg-neutral-950/70 space-y-3 transition-colors ${
                              isDragTarget ? 'border-white ring-1 ring-white/40' : 'border-white/10'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  title="드래그하여 항목 순서 변경"
                                  onMouseEnter={() => setDragEnabledKey(rowKey)}
                                  onMouseLeave={() => setDragEnabledKey(null)}
                                  onPointerDown={() => setDragEnabledKey(rowKey)}
                                  className="p-1 text-neutral-500 hover:text-white cursor-grab"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </button>
                                <span className="text-xs font-mono text-neutral-400">
                                  ITEM #{idx + 1}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    handleMoveCustomCard(activeCustomCategory.id, idx, 'up')
                                  }
                                  title="위로 이동"
                                  className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activeCustomCategory.items.length - 1}
                                  onClick={() =>
                                    handleMoveCustomCard(activeCustomCategory.id, idx, 'down')
                                  }
                                  title="아래로 이동"
                                  className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteCustomCard(activeCustomCategory.id, item.id)
                                  }
                                  className="p-1.5 rounded bg-red-950/40 hover:bg-red-950/80 text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                항목 제목
                              </label>
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) =>
                                  handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                    title: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                배지 (선택)
                              </label>
                              <input
                                type="text"
                                value={item.badge || ''}
                                onChange={(e) =>
                                  handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                    badge: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                부제목 / 가격 / 스펙 (선택)
                              </label>
                              <input
                                type="text"
                                value={item.subtitle || ''}
                                onChange={(e) =>
                                  handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                    subtitle: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] text-neutral-500 mb-0.5">
                              상세 설명 (줄바꿈 지원)
                            </label>
                            <textarea
                              rows={2}
                              value={item.description}
                              onChange={(e) =>
                                handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                  description: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                이미지 URL (선택) 또는 파일 업로드
                              </label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="https://..."
                                  value={item.imageUrl || ''}
                                  onChange={(e) =>
                                    handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                      imageUrl: e.target.value,
                                    })
                                  }
                                  className="flex-1 px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white font-mono"
                                />
                                <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer shrink-0">
                                  <Upload className="h-3 w-3" />
                                  <span>업로드</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) =>
                                      handleCustomCardImageUpload(
                                        activeCustomCategory.id,
                                        item.id,
                                        e
                                      )
                                    }
                                    className="hidden"
                                  />
                                </label>
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] text-neutral-500 mb-0.5">
                                외부 연결 링크 URL (선택)
                              </label>
                              <input
                                type="url"
                                placeholder="https://..."
                                value={item.linkUrl || ''}
                                onChange={(e) =>
                                  handleUpdateCustomCard(activeCustomCategory.id, item.id, {
                                    linkUrl: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white font-mono"
                              />
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Bottom CTA */}
                  <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-3">
                    <h4 className="text-sm font-bold text-white">하단 버튼 설정 (선택)</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          버튼 텍스트 (비워두면 표시 안 함)
                        </label>
                        <input
                          type="text"
                          placeholder="예) 방문 체험 예약하기"
                          value={activeCustomCategory.ctaText || ''}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              ctaText: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          버튼 클릭 시 이동 대상
                        </label>
                        <select
                          value={activeCustomCategory.ctaAction || 'lesson'}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              ctaAction: e.target.value as 'lesson' | 'production' | 'link',
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        >
                          <option value="lesson">레슨 상담 신청 폼으로 이동</option>
                          <option value="production">작업 상담 신청 폼으로 이동</option>
                          <option value="link">외부 링크로 이동</option>
                        </select>
                      </div>
                    </div>
                    {activeCustomCategory.ctaAction === 'link' && (
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          이동 URL
                        </label>
                        <input
                          type="url"
                          placeholder="https://..."
                          value={activeCustomCategory.ctaUrl || ''}
                          onChange={(e) =>
                            handleUpdateCustomCategory(activeCustomCategory.id, {
                              ctaUrl: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB: HOMEPAGE DETAIL SETTINGS                                     */}
              {/* ================================================================= */}
              {activeTab === 'homepage' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">홈페이지 세부 콘텐츠 설정</h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        각 섹션의 세부 문구, 금액표, 안내 카드, 상담 폼 선택지 및 푸터를 수정합니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('categories')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-white shrink-0"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>카테고리 추가/제거하기</span>
                    </button>
                  </div>

                  {/* Sub-tabs */}
                  <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-neutral-900 border border-white/10">
                    {homepageSubTabs.map((sub) => (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => setHomepageSubTab(sub.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          homepageSubTab === sub.key
                            ? 'bg-white text-black shadow-sm'
                            : 'text-neutral-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {/* SUB-TAB: OVERVIEW */}
                  {homepageSubTab === 'overview' && (
                    <div className="space-y-6 max-w-3xl">
                      <div className="space-y-4 p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                        <h4 className="text-sm font-bold text-white">상단 메뉴(GNB) 이름 편집</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {[
                            { key: 'portfolio' as const, label: '메뉴 1 (발매 작품)' },
                            { key: 'pricing' as const, label: '메뉴 2 (레슨 금액)' },
                            { key: 'productionPricing' as const, label: '메뉴 3 (음원 제작 견적)' },
                            { key: 'lesson' as const, label: '메뉴 4 (레슨 문의)' },
                            { key: 'workContact' as const, label: '메뉴 5 (작업 문의)' },
                            { key: 'location' as const, label: '메뉴 6 (오시는 길)' },
                            { key: 'topCta' as const, label: '상단 우측 버튼 텍스트' },
                          ].map((field) => (
                            <div key={field.key}>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                {field.label}
                              </label>
                              <input
                                type="text"
                                value={homepageConfig.navLabels[field.key]}
                                onChange={(e) =>
                                  setHomepageConfig((prev) => ({
                                    ...prev,
                                    navLabels: {
                                      ...prev.navLabels,
                                      [field.key]: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white focus:outline-none focus:border-white/30"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: HERO */}
                  {homepageSubTab === 'hero' && (
                    <div className="space-y-5 max-w-3xl p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            스튜디오명 (국문)
                          </label>
                          <input
                            type="text"
                            value={content.studioName}
                            onChange={(e) => setContent({ ...content, studioName: e.target.value })}
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            서브 브랜드명 (영문)
                          </label>
                          <input
                            type="text"
                            value={content.studioSubName}
                            onChange={(e) =>
                              setContent({ ...content, studioSubName: e.target.value })
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          메인 헤드라인
                        </label>
                        <input
                          type="text"
                          value={content.heroHeadline}
                          onChange={(e) =>
                            setContent({ ...content, heroHeadline: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          서브 소개 문구 (줄바꿈 지원)
                        </label>
                        <textarea
                          rows={3}
                          value={content.heroSubheadline}
                          onChange={(e) =>
                            setContent({ ...content, heroSubheadline: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          메인 버튼 텍스트
                        </label>
                        <input
                          type="text"
                          value={homepageConfig.hero.ctaText}
                          onChange={(e) =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              hero: { ...prev.hero, ctaText: e.target.value },
                            }))
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div className="pt-3 border-t border-white/10 space-y-3">
                        <label className="block text-xs font-semibold text-neutral-300">
                          우측 대표 로고 이미지 URL / 업로드
                        </label>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                          <div className="h-24 w-24 rounded-xl border border-white/15 bg-black p-2 shrink-0 flex items-center justify-center">
                            <OptimizedImage
                              src={homepageConfig.hero.logoUrl}
                              alt="로고 미리보기"
                              sizes="96px"
                              maxWidth={320}
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="flex-1 w-full space-y-2">
                            <input
                              type="text"
                              value={homepageConfig.hero.logoUrl}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  hero: { ...prev.hero, logoUrl: e.target.value },
                                }))
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-medium text-white cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              <span>새 로고 이미지 업로드</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleHeroLogoUpload}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: PORTFOLIO HEADER */}
                  {homepageSubTab === 'portfolio' && (
                    <div className="space-y-5 max-w-3xl">
                      <div className="p-4 rounded-xl border border-white/15 bg-white/[0.03] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-white">
                            발매 작품 추가/삭제 또는 작품 카테고리 추가/제거
                          </div>
                          <p className="text-xs text-neutral-400">
                            현재 {releases.length}개 작품 / {portfolioCategories.length}개 카테고리
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveTab('releases')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200 shrink-0"
                          >
                            <span>작품 관리</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('categories')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-white/10 text-white hover:bg-white/20 shrink-0"
                          >
                            <span>카테고리 관리</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-4 p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                        <h4 className="text-sm font-bold text-white">섹션 타이틀 & 전체 탭 이름</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              상단 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.portfolio.badge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  portfolio: { ...prev.portfolio, badge: e.target.value },
                                }))
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              섹션 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.portfolio.title}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  portfolio: { ...prev.portfolio, title: e.target.value },
                                }))
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              전체 탭 이름
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.portfolio.allTabLabel}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  portfolio: { ...prev.portfolio, allTabLabel: e.target.value },
                                }))
                              }
                              className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            부제목 설명
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.portfolio.subtitle}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                portfolio: { ...prev.portfolio, subtitle: e.target.value },
                              }))
                            }
                            className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: LESSON PRICING */}
                  {homepageSubTab === 'lessonPricing' && (
                    <div className="space-y-6 max-w-4xl">
                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <h4 className="text-sm font-bold text-white">섹션 및 카드 헤더 설정</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              상단 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.badge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: { ...prev.lessonPricing, badge: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              섹션 타이틀
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.title}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: { ...prev.lessonPricing, title: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              우측 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.cardBadge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: {
                                    ...prev.lessonPricing,
                                    cardBadge: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            섹션 설명 문구
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.lessonPricing.subtitle}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                lessonPricing: {
                                  ...prev.lessonPricing,
                                  subtitle: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 상단 키커
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.cardKicker}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: {
                                    ...prev.lessonPricing,
                                    cardKicker: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.cardTitle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: {
                                    ...prev.lessonPricing,
                                    cardTitle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 부제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonPricing.cardSubtitle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonPricing: {
                                    ...prev.lessonPricing,
                                    cardSubtitle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white">수업 클래스 및 금액 목록</h4>
                          <button
                            type="button"
                            onClick={handleAddLessonPlan}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>클래스 추가</span>
                          </button>
                        </div>

                        <div className="space-y-3">
                          {homepageConfig.lessonPricing.plans.map((plan, index) => {
                            const rowKey = `lplan:${plan.id}`;
                            const isDragTarget =
                              dragOverInfo?.scope === 'lessonPlan' && dragOverInfo.index === index;

                            return (
                              <div
                                key={plan.id}
                                draggable={dragEnabledKey === rowKey}
                                onDragStart={() => setDragInfo({ scope: 'lessonPlan', index })}
                                onDragOver={(e) => {
                                  if (dragInfo?.scope !== 'lessonPlan') return;
                                  e.preventDefault();
                                  setDragOverInfo({ scope: 'lessonPlan', index });
                                }}
                                onDrop={(e) => {
                                  if (dragInfo?.scope !== 'lessonPlan') return;
                                  e.preventDefault();
                                  handleReorderLessonPlan(dragInfo.index, index);
                                  setDragInfo(null);
                                  setDragOverInfo(null);
                                  setDragEnabledKey(null);
                                }}
                                onDragEnd={() => {
                                  setDragInfo(null);
                                  setDragOverInfo(null);
                                  setDragEnabledKey(null);
                                }}
                                className={`p-3.5 rounded-lg border bg-neutral-950/70 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center transition-colors ${
                                  isDragTarget ? 'border-white ring-1 ring-white/40' : 'border-white/10'
                                }`}
                              >
                                <div className="sm:col-span-4 flex items-center gap-2">
                                  <button
                                    type="button"
                                    title="드래그하여 순서 변경"
                                    onMouseEnter={() => setDragEnabledKey(rowKey)}
                                    onMouseLeave={() => setDragEnabledKey(null)}
                                    onPointerDown={() => setDragEnabledKey(rowKey)}
                                    className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0 mt-3"
                                  >
                                    <GripVertical className="h-4 w-4" />
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                                      CLASS 이름
                                    </label>
                                    <input
                                      type="text"
                                      value={plan.name}
                                      onChange={(e) =>
                                        handleUpdateLessonPlan(plan.id, { name: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                                    />
                                  </div>
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="block text-[10px] text-neutral-500 mb-0.5">
                                    TIME
                                  </label>
                                  <input
                                    type="text"
                                    value={plan.time}
                                    onChange={(e) =>
                                      handleUpdateLessonPlan(plan.id, { time: e.target.value })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] text-neutral-500 mb-0.5">
                                    MONTHLY 가격
                                  </label>
                                  <input
                                    type="text"
                                    value={plan.price}
                                    onChange={(e) =>
                                      handleUpdateLessonPlan(plan.id, { price: e.target.value })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white font-mono"
                                  />
                                </div>
                                <div className="sm:col-span-3 flex items-center justify-end gap-1.5 pt-3 sm:pt-4">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateLessonPlan(plan.id, { popular: !plan.popular })
                                    }
                                    className={`px-2 py-1.5 rounded text-[11px] font-bold border transition-colors ${
                                      plan.popular
                                        ? 'bg-white text-black border-white'
                                        : 'bg-white/5 text-neutral-400 border-white/10 hover:text-white'
                                    }`}
                                  >
                                    추천
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === 0}
                                    onClick={() => handleMoveLessonPlan(index, 'up')}
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === homepageConfig.lessonPricing.plans.length - 1}
                                    onClick={() => handleMoveLessonPlan(index, 'down')}
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLessonPlan(plan.id)}
                                    className="p-1.5 rounded bg-red-950/40 hover:bg-red-950/80 text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-3">
                        <h4 className="text-sm font-bold text-white">하단 안내 문구 및 버튼</h4>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            안내 문구 1
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.lessonPricing.footnotePrimary}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                lessonPricing: {
                                  ...prev.lessonPricing,
                                  footnotePrimary: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            안내 문구 2
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.lessonPricing.footnoteSecondary}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                lessonPricing: {
                                  ...prev.lessonPricing,
                                  footnoteSecondary: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            하단 예약 버튼 텍스트
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.lessonPricing.ctaText}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                lessonPricing: {
                                  ...prev.lessonPricing,
                                  ctaText: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: PRODUCTION PRICING */}
                  {homepageSubTab === 'productionPricing' && (
                    <div className="space-y-6 max-w-4xl">
                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <h4 className="text-sm font-bold text-white">섹션 및 카드 헤더 설정</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              상단 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.badge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    badge: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              섹션 타이틀
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.title}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    title: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              우측 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.cardBadge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    cardBadge: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            섹션 설명 문구
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.productionPricing.subtitle}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                productionPricing: {
                                  ...prev.productionPricing,
                                  subtitle: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 상단 키커
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.cardKicker}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    cardKicker: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.cardTitle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    cardTitle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카드 부제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.productionPricing.cardSubtitle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  productionPricing: {
                                    ...prev.productionPricing,
                                    cardSubtitle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white">음원 제작 견적 항목 목록</h4>
                          <button
                            type="button"
                            onClick={handleAddProductionService}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>항목 추가</span>
                          </button>
                        </div>

                        <div className="space-y-3">
                          {homepageConfig.productionPricing.services.map((svc, index) => {
                            const rowKey = `psvc:${svc.id}`;
                            const isDragTarget =
                              dragOverInfo?.scope === 'prodSvc' && dragOverInfo.index === index;

                            return (
                              <div
                                key={svc.id}
                                draggable={dragEnabledKey === rowKey}
                                onDragStart={() => setDragInfo({ scope: 'prodSvc', index })}
                                onDragOver={(e) => {
                                  if (dragInfo?.scope !== 'prodSvc') return;
                                  e.preventDefault();
                                  setDragOverInfo({ scope: 'prodSvc', index });
                                }}
                                onDrop={(e) => {
                                  if (dragInfo?.scope !== 'prodSvc') return;
                                  e.preventDefault();
                                  handleReorderProductionService(dragInfo.index, index);
                                  setDragInfo(null);
                                  setDragOverInfo(null);
                                  setDragEnabledKey(null);
                                }}
                                onDragEnd={() => {
                                  setDragInfo(null);
                                  setDragOverInfo(null);
                                  setDragEnabledKey(null);
                                }}
                                className={`p-3.5 rounded-lg border bg-neutral-950/70 space-y-2.5 transition-colors ${
                                  isDragTarget ? 'border-white ring-1 ring-white/40' : 'border-white/10'
                                }`}
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                                  <div className="sm:col-span-4 flex items-center gap-2">
                                    <button
                                      type="button"
                                      title="드래그하여 순서 변경"
                                      onMouseEnter={() => setDragEnabledKey(rowKey)}
                                      onMouseLeave={() => setDragEnabledKey(null)}
                                      onPointerDown={() => setDragEnabledKey(rowKey)}
                                      className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0 mt-3"
                                    >
                                      <GripVertical className="h-4 w-4" />
                                    </button>
                                    <div className="flex-1 min-w-0">
                                      <label className="block text-[10px] text-neutral-500 mb-0.5">
                                        SERVICE 항목명
                                      </label>
                                      <input
                                        type="text"
                                        value={svc.service}
                                        onChange={(e) =>
                                          handleUpdateProductionService(svc.id, {
                                            service: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                                      />
                                    </div>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                                      PRICE (예: 상담 문의 / 250,000원)
                                    </label>
                                    <input
                                      type="text"
                                      value={svc.price}
                                      onChange={(e) =>
                                        handleUpdateProductionService(svc.id, {
                                          price: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white font-mono"
                                    />
                                  </div>
                                  <div className="sm:col-span-3">
                                    <label className="block text-[10px] text-neutral-500 mb-0.5">
                                      가격 보조 표기 (예: (가요 4분 기준))
                                    </label>
                                    <input
                                      type="text"
                                      value={svc.priceNote || ''}
                                      onChange={(e) =>
                                        handleUpdateProductionService(svc.id, {
                                          priceNote: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-white"
                                    />
                                  </div>
                                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5 pt-3 sm:pt-4">
                                    <button
                                      type="button"
                                      disabled={index === 0}
                                      onClick={() => handleMoveProductionService(index, 'up')}
                                      className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        index ===
                                        homepageConfig.productionPricing.services.length - 1
                                      }
                                      onClick={() => handleMoveProductionService(index, 'down')}
                                      className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteProductionService(svc.id)}
                                      className="p-1.5 rounded bg-red-950/40 hover:bg-red-950/80 text-red-400"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-[10px] text-neutral-500 mb-0.5">
                                    항목 하단 설명
                                  </label>
                                  <input
                                    type="text"
                                    value={svc.note}
                                    onChange={(e) =>
                                      handleUpdateProductionService(svc.id, { note: e.target.value })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-white/10 rounded text-neutral-200"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-3">
                        <h4 className="text-sm font-bold text-white">하단 안내 문구 및 버튼</h4>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            안내 문구 1
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.productionPricing.footnotePrimary}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                productionPricing: {
                                  ...prev.productionPricing,
                                  footnotePrimary: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            안내 문구 2
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.productionPricing.footnoteSecondary}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                productionPricing: {
                                  ...prev.productionPricing,
                                  footnoteSecondary: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            하단 작업 의뢰 버튼 텍스트
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.productionPricing.ctaText}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                productionPricing: {
                                  ...prev.productionPricing,
                                  ctaText: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: LESSON SECTION */}
                  {homepageSubTab === 'lessonSection' && (
                    <div className="space-y-6 max-w-3xl">
                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <h4 className="text-sm font-bold text-white">섹션 헤더</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              상단 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonSection.badge}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonSection: { ...prev.lessonSection, badge: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              섹션 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonSection.title}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonSection: { ...prev.lessonSection, title: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h4 className="text-sm font-bold text-white">3개 안내 카드 내용</h4>
                        {homepageConfig.lessonSection.cards.map((card, idx) => {
                          const rowKey = `lcard:${card.id}`;
                          const isDragTarget =
                            dragOverInfo?.scope === 'lessonCard' && dragOverInfo.index === idx;
                          return (
                            <div
                              key={card.id}
                              draggable={dragEnabledKey === rowKey}
                              onDragStart={() => setDragInfo({ scope: 'lessonCard', index: idx })}
                              onDragOver={(e) => {
                                if (dragInfo?.scope !== 'lessonCard') return;
                                e.preventDefault();
                                setDragOverInfo({ scope: 'lessonCard', index: idx });
                              }}
                              onDrop={(e) => {
                                if (dragInfo?.scope !== 'lessonCard') return;
                                e.preventDefault();
                                handleReorderLessonCard(dragInfo.index, idx);
                                setDragInfo(null);
                                setDragOverInfo(null);
                                setDragEnabledKey(null);
                              }}
                              onDragEnd={() => {
                                setDragInfo(null);
                                setDragOverInfo(null);
                                setDragEnabledKey(null);
                              }}
                              className={`p-4 rounded-xl border bg-neutral-900/50 space-y-3 transition-colors ${
                                isDragTarget ? 'border-white ring-1 ring-white/40' : 'border-white/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    title="드래그하여 카드 순서 변경"
                                    onMouseEnter={() => setDragEnabledKey(rowKey)}
                                    onMouseLeave={() => setDragEnabledKey(null)}
                                    onPointerDown={() => setDragEnabledKey(rowKey)}
                                    className="p-1 text-neutral-500 hover:text-white cursor-grab"
                                  >
                                    <GripVertical className="h-4 w-4" />
                                  </button>
                                  <div className="text-xs font-mono text-neutral-400">
                                    CARD {idx + 1}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveLessonCard(idx, 'up')}
                                    title="위로 이동"
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === homepageConfig.lessonSection.cards.length - 1}
                                    onClick={() => handleMoveLessonCard(idx, 'down')}
                                    title="아래로 이동"
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  카드 제목 (줄바꿈 지원)
                                </label>
                                <textarea
                                  rows={2}
                                  value={card.title}
                                  onChange={(e) =>
                                    setHomepageConfig((prev) => ({
                                      ...prev,
                                      lessonSection: {
                                        ...prev.lessonSection,
                                        cards: prev.lessonSection.cards.map((c) =>
                                          c.id === card.id ? { ...c, title: e.target.value } : c
                                        ),
                                      },
                                    }))
                                  }
                                  className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  카드 본문 (줄바꿈 지원)
                                </label>
                                <textarea
                                  rows={2}
                                  value={card.description}
                                  onChange={(e) =>
                                    setHomepageConfig((prev) => ({
                                      ...prev,
                                      lessonSection: {
                                        ...prev.lessonSection,
                                        cards: prev.lessonSection.cards.map((c) =>
                                          c.id === card.id
                                            ? { ...c, description: e.target.value }
                                            : c
                                        ),
                                      },
                                    }))
                                  }
                                  className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-3">
                        <h4 className="text-sm font-bold text-white">하단 상담 유도 배너</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              키커 문구
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonSection.ctaKicker}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonSection: {
                                    ...prev.lessonSection,
                                    ctaKicker: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              버튼 텍스트
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.lessonSection.ctaButtonText}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  lessonSection: {
                                    ...prev.lessonSection,
                                    ctaButtonText: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            배너 메인 제목
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.lessonSection.ctaTitle}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                lessonSection: {
                                  ...prev.lessonSection,
                                  ctaTitle: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: CONTACT SECTION */}
                  {homepageSubTab === 'contactSection' && (
                    <div className="space-y-6 max-w-4xl">
                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <h4 className="text-sm font-bold text-white">섹션 헤더 & 위치 카드 정보</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              상단 영문 키커
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.kicker}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    kicker: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              섹션 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.title}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    title: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            섹션 부제목
                          </label>
                          <input
                            type="text"
                            value={homepageConfig.contactSection.subtitle}
                            onChange={(e) =>
                              setHomepageConfig((prev) => ({
                                ...prev,
                                contactSection: {
                                  ...prev.contactSection,
                                  subtitle: e.target.value,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              스튜디오 도로명 / 지번 주소
                            </label>
                            <input
                              type="text"
                              value={content.studioAddress}
                              onChange={(e) =>
                                setContent({ ...content, studioAddress: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              지도 앱 길찾기 링크
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.mapLinkUrl}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    mapLinkUrl: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              위치 카드 제목
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.locationCardTitle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    locationCardTitle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              지역 영문 태그
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.regionTag}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    regionTag: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              지역 배지
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.landmarkTag}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    landmarkTag: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              호수 / 예약 태그
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.roomTag}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    roomTag: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-4">
                        <h4 className="text-sm font-bold text-white">연락처 · SNS · 운영 시간</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              전화/문자 번호
                            </label>
                            <input
                              type="text"
                              value={content.contactPhone}
                              onChange={(e) =>
                                setContent({ ...content, contactPhone: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              이메일 주소
                            </label>
                            <input
                              type="email"
                              value={content.contactEmail}
                              onChange={(e) =>
                                setContent({ ...content, contactEmail: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카카오톡 채널 표기명
                            </label>
                            <input
                              type="text"
                              value={content.kakaoId}
                              onChange={(e) => setContent({ ...content, kakaoId: e.target.value })}
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              카카오톡 채널 URL
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.kakaoUrl}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    kakaoUrl: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              인스타그램 아이디
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.instagramHandle}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    instagramHandle: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              인스타그램 URL
                            </label>
                            <input
                              type="text"
                              value={content.instagramUrl}
                              onChange={(e) =>
                                setContent({ ...content, instagramUrl: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              평일 운영 시간
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.weekdayHours}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    weekdayHours: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              주말 운영 시간
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.weekendHours}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    weekendHours: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/50 space-y-5">
                        <h4 className="text-sm font-bold text-white">상담 신청 폼 선택 항목 관리</h4>

                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-neutral-300">
                            레슨 상담 — 희망 수강 과정 목록
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="새 과정명 입력 (예: [입시반] 작곡 전공)"
                              value={newLessonCourseOption}
                              onChange={(e) => setNewLessonCourseOption(e.target.value)}
                              className="flex-1 px-3 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newLessonCourseOption.trim()) return;
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    lessonCourses: [
                                      ...prev.contactSection.lessonCourses,
                                      newLessonCourseOption.trim(),
                                    ],
                                  },
                                }));
                                setNewLessonCourseOption('');
                                showSavedMessage('수강 과정 옵션이 추가되었습니다.');
                              }}
                              className="px-3 py-1.5 rounded bg-white text-black text-xs font-bold hover:bg-neutral-200"
                            >
                              추가
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {homepageConfig.contactSection.lessonCourses.map((opt, idx) => {
                              const rowKey = `lc:${idx}`;
                              const isDragTarget =
                                dragOverInfo?.scope === 'lessonCourses' && dragOverInfo.index === idx;
                              return (
                                <div
                                  key={idx}
                                  draggable={dragEnabledKey === rowKey}
                                  onDragStart={() =>
                                    setDragInfo({ scope: 'lessonCourses', index: idx })
                                  }
                                  onDragOver={(e) => {
                                    if (dragInfo?.scope !== 'lessonCourses') return;
                                    e.preventDefault();
                                    setDragOverInfo({ scope: 'lessonCourses', index: idx });
                                  }}
                                  onDrop={(e) => {
                                    if (dragInfo?.scope !== 'lessonCourses') return;
                                    e.preventDefault();
                                    handleReorderContactOption('lessonCourses', dragInfo.index, idx);
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  className={`flex items-center gap-1.5 rounded p-0.5 transition-colors ${
                                    isDragTarget ? 'ring-1 ring-white/40 bg-white/5' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title="드래그하여 순서 변경"
                                    onMouseEnter={() => setDragEnabledKey(rowKey)}
                                    onMouseLeave={() => setDragEnabledKey(null)}
                                    onPointerDown={() => setDragEnabledKey(rowKey)}
                                    className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0"
                                  >
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          lessonCourses: prev.contactSection.lessonCourses.map(
                                            (item, i) => (i === idx ? e.target.value : item)
                                          ),
                                        },
                                      }))
                                    }
                                    className="flex-1 px-2.5 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveContactOption('lessonCourses', idx, 'up')}
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      idx === homepageConfig.contactSection.lessonCourses.length - 1
                                    }
                                    onClick={() =>
                                      handleMoveContactOption('lessonCourses', idx, 'down')
                                    }
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={homepageConfig.contactSection.lessonCourses.length <= 1}
                                    onClick={() =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          lessonCourses: prev.contactSection.lessonCourses.filter(
                                            (_, i) => i !== idx
                                          ),
                                        },
                                      }))
                                    }
                                    className="p-1.5 rounded bg-red-950/40 text-red-400 hover:bg-red-950/80 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-2 pt-3 border-t border-white/10">
                          <label className="block text-xs font-semibold text-neutral-300">
                            작업 의뢰 — 작업 의뢰 분야 목록
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="새 작업 의뢰 분야 입력"
                              value={newProductionTypeOption}
                              onChange={(e) => setNewProductionTypeOption(e.target.value)}
                              className="flex-1 px-3 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newProductionTypeOption.trim()) return;
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    productionTypes: [
                                      ...prev.contactSection.productionTypes,
                                      newProductionTypeOption.trim(),
                                    ],
                                  },
                                }));
                                setNewProductionTypeOption('');
                                showSavedMessage('작업 의뢰 분야 옵션이 추가되었습니다.');
                              }}
                              className="px-3 py-1.5 rounded bg-white text-black text-xs font-bold hover:bg-neutral-200"
                            >
                              추가
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {homepageConfig.contactSection.productionTypes.map((opt, idx) => {
                              const rowKey = `pt:${idx}`;
                              const isDragTarget =
                                dragOverInfo?.scope === 'productionTypes' &&
                                dragOverInfo.index === idx;
                              return (
                                <div
                                  key={idx}
                                  draggable={dragEnabledKey === rowKey}
                                  onDragStart={() =>
                                    setDragInfo({ scope: 'productionTypes', index: idx })
                                  }
                                  onDragOver={(e) => {
                                    if (dragInfo?.scope !== 'productionTypes') return;
                                    e.preventDefault();
                                    setDragOverInfo({ scope: 'productionTypes', index: idx });
                                  }}
                                  onDrop={(e) => {
                                    if (dragInfo?.scope !== 'productionTypes') return;
                                    e.preventDefault();
                                    handleReorderContactOption(
                                      'productionTypes',
                                      dragInfo.index,
                                      idx
                                    );
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  className={`flex items-center gap-1.5 rounded p-0.5 transition-colors ${
                                    isDragTarget ? 'ring-1 ring-white/40 bg-white/5' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title="드래그하여 순서 변경"
                                    onMouseEnter={() => setDragEnabledKey(rowKey)}
                                    onMouseLeave={() => setDragEnabledKey(null)}
                                    onPointerDown={() => setDragEnabledKey(rowKey)}
                                    className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0"
                                  >
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          productionTypes: prev.contactSection.productionTypes.map(
                                            (item, i) => (i === idx ? e.target.value : item)
                                          ),
                                        },
                                      }))
                                    }
                                    className="flex-1 px-2.5 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      handleMoveContactOption('productionTypes', idx, 'up')
                                    }
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      idx ===
                                      homepageConfig.contactSection.productionTypes.length - 1
                                    }
                                    onClick={() =>
                                      handleMoveContactOption('productionTypes', idx, 'down')
                                    }
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      homepageConfig.contactSection.productionTypes.length <= 1
                                    }
                                    onClick={() =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          productionTypes:
                                            prev.contactSection.productionTypes.filter(
                                              (_, i) => i !== idx
                                            ),
                                        },
                                      }))
                                    }
                                    className="p-1.5 rounded bg-red-950/40 text-red-400 hover:bg-red-950/80 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-2 pt-3 border-t border-white/10">
                          <label className="block text-xs font-semibold text-neutral-300">
                            공통 — 현재 음악 경험 목록
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="새 경험 단계 입력"
                              value={newExperienceLevelOption}
                              onChange={(e) => setNewExperienceLevelOption(e.target.value)}
                              className="flex-1 px-3 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newExperienceLevelOption.trim()) return;
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    experienceLevels: [
                                      ...prev.contactSection.experienceLevels,
                                      newExperienceLevelOption.trim(),
                                    ],
                                  },
                                }));
                                setNewExperienceLevelOption('');
                                showSavedMessage('음악 경험 옵션이 추가되었습니다.');
                              }}
                              className="px-3 py-1.5 rounded bg-white text-black text-xs font-bold hover:bg-neutral-200"
                            >
                              추가
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {homepageConfig.contactSection.experienceLevels.map((opt, idx) => {
                              const rowKey = `el:${idx}`;
                              const isDragTarget =
                                dragOverInfo?.scope === 'experienceLevels' &&
                                dragOverInfo.index === idx;
                              return (
                                <div
                                  key={idx}
                                  draggable={dragEnabledKey === rowKey}
                                  onDragStart={() =>
                                    setDragInfo({ scope: 'experienceLevels', index: idx })
                                  }
                                  onDragOver={(e) => {
                                    if (dragInfo?.scope !== 'experienceLevels') return;
                                    e.preventDefault();
                                    setDragOverInfo({ scope: 'experienceLevels', index: idx });
                                  }}
                                  onDrop={(e) => {
                                    if (dragInfo?.scope !== 'experienceLevels') return;
                                    e.preventDefault();
                                    handleReorderContactOption(
                                      'experienceLevels',
                                      dragInfo.index,
                                      idx
                                    );
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragInfo(null);
                                    setDragOverInfo(null);
                                    setDragEnabledKey(null);
                                  }}
                                  className={`flex items-center gap-1.5 rounded p-0.5 transition-colors ${
                                    isDragTarget ? 'ring-1 ring-white/40 bg-white/5' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title="드래그하여 순서 변경"
                                    onMouseEnter={() => setDragEnabledKey(rowKey)}
                                    onMouseLeave={() => setDragEnabledKey(null)}
                                    onPointerDown={() => setDragEnabledKey(rowKey)}
                                    className="p-1 text-neutral-500 hover:text-white cursor-grab shrink-0"
                                  >
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          experienceLevels:
                                            prev.contactSection.experienceLevels.map((item, i) =>
                                              i === idx ? e.target.value : item
                                            ),
                                        },
                                      }))
                                    }
                                    className="flex-1 px-2.5 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      handleMoveContactOption('experienceLevels', idx, 'up')
                                    }
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      idx ===
                                      homepageConfig.contactSection.experienceLevels.length - 1
                                    }
                                    onClick={() =>
                                      handleMoveContactOption('experienceLevels', idx, 'down')
                                    }
                                    className="p-1.5 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      homepageConfig.contactSection.experienceLevels.length <= 1
                                    }
                                    onClick={() =>
                                      setHomepageConfig((prev) => ({
                                        ...prev,
                                        contactSection: {
                                          ...prev.contactSection,
                                          experienceLevels:
                                            prev.contactSection.experienceLevels.filter(
                                              (_, i) => i !== idx
                                            ),
                                        },
                                      }))
                                    }
                                    className="p-1.5 rounded bg-red-950/40 text-red-400 hover:bg-red-950/80 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-white/10 space-y-3">
                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              신청 버튼 하단 안내 문구
                            </label>
                            <input
                              type="text"
                              value={homepageConfig.contactSection.submitNotice}
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    submitNotice: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              1차 알림 수신 이메일
                            </label>
                            <input
                              type="text"
                              value={
                                homepageConfig.contactSection.notificationEmail ??
                                DEFAULT_PRIMARY_EMAIL
                              }
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    notificationEmail: e.target.value,
                                  },
                                }))
                              }
                              placeholder="sm93425@naver.com (또는 FormSubmit 해시 토큰)"
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-neutral-300 mb-1">
                              2차 알림 수신 이메일 (동시 발송)
                            </label>
                            <input
                              type="text"
                              value={
                                homepageConfig.contactSection.secondaryNotificationEmail ??
                                DEFAULT_SECONDARY_EMAIL
                              }
                              onChange={(e) =>
                                setHomepageConfig((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    secondaryNotificationEmail: e.target.value,
                                  },
                                }))
                              }
                              placeholder="jgmusicstudio1026@gmail.com"
                              className="w-full px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: FOOTER */}
                  {homepageSubTab === 'footerSection' && (
                    <div className="space-y-4 max-w-3xl p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                      <div className="flex items-center justify-between pb-2 border-b border-white/10">
                        <h4 className="text-sm font-bold text-white">하단 푸터(Footer) 설정</h4>
                        <button
                          type="button"
                          onClick={() =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                footerVisible: !prev.sections.footerVisible,
                              },
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold border ${
                            homepageConfig.sections.footerVisible
                              ? 'bg-white text-black border-white'
                              : 'bg-neutral-950 text-neutral-400 border-white/15'
                          }`}
                        >
                          {homepageConfig.sections.footerVisible ? '노출 중' : '숨김'}
                        </button>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          슬로건 / 핵심 서비스 라인
                        </label>
                        <input
                          type="text"
                          value={homepageConfig.footerSection.tagline}
                          onChange={(e) =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              footerSection: { ...prev.footerSection, tagline: e.target.value },
                            }))
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          사업자 / 대표 정보 라인
                        </label>
                        <input
                          type="text"
                          value={homepageConfig.footerSection.businessInfo}
                          onChange={(e) =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              footerSection: {
                                ...prev.footerSection,
                                businessInfo: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          네이버 플레이스 PC URL
                        </label>
                        <input
                          type="text"
                          value={homepageConfig.footerSection.naverPcUrl}
                          onChange={(e) =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              footerSection: {
                                ...prev.footerSection,
                                naverPcUrl: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          네이버 플레이스 모바일 URL
                        </label>
                        <input
                          type="text"
                          value={homepageConfig.footerSection.naverMobileUrl}
                          onChange={(e) =>
                            setHomepageConfig((prev) => ({
                              ...prev,
                              footerSection: {
                                ...prev.footerSection,
                                naverMobileUrl: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB: EVENT POPUP */}
                  {homepageSubTab === 'eventPopup' && (
                    <div className="space-y-4 max-w-3xl p-5 rounded-xl border border-white/10 bg-neutral-900/50">
                      {(() => {
                        const popup =
                          homepageConfig.eventPopup || INITIAL_HOMEPAGE_CONFIG.eventPopup!;
                        const updatePopup = (patch: Partial<typeof popup>) =>
                          setHomepageConfig((prev) => ({
                            ...prev,
                            eventPopup: {
                              ...(prev.eventPopup || INITIAL_HOMEPAGE_CONFIG.eventPopup!),
                              ...patch,
                            },
                          }));
                        return (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                              <div>
                                <h4 className="text-sm font-bold text-white">
                                  이벤트 팝업창 설정
                                </h4>
                                <p className="text-[11px] text-neutral-400 mt-0.5">
                                  홈페이지 첫 진입 시 노출되는 프로모션 팝업의 노출 여부와 문구를 관리합니다.
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    localStorage.removeItem('jz_event_popup_hide_date');
                                    showSavedMessage(
                                      '오늘 하루 보지 않기 기록이 초기화되었습니다.'
                                    );
                                  }}
                                  className="px-3 py-1 rounded text-xs font-medium bg-neutral-950 text-neutral-300 hover:text-white border border-white/15"
                                >
                                  오늘 숨김 초기화
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updatePopup({ enabled: !popup.enabled })}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold border ${
                                    popup.enabled
                                      ? 'bg-white text-black border-white'
                                      : 'bg-neutral-950 text-neutral-400 border-white/15'
                                  }`}
                                >
                                  {popup.enabled ? '노출 중' : '숨김'}
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  상단 배지
                                </label>
                                <input
                                  type="text"
                                  value={popup.badge}
                                  onChange={(e) => updatePopup({ badge: e.target.value })}
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  행사 제목
                                </label>
                                <input
                                  type="text"
                                  value={popup.title}
                                  onChange={(e) => updatePopup({ title: e.target.value })}
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                메인 혜택 상품명 1
                              </label>
                              <input
                                type="text"
                                value={popup.headline}
                                onChange={(e) => updatePopup({ headline: e.target.value })}
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  기존 금액 1 (취소선)
                                </label>
                                <input
                                  type="text"
                                  value={popup.originalPrice}
                                  onChange={(e) => updatePopup({ originalPrice: e.target.value })}
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  특가 금액 1
                                </label>
                                <input
                                  type="text"
                                  value={popup.salePrice}
                                  onChange={(e) => updatePopup({ salePrice: e.target.value })}
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  행사 기간 안내 1
                                </label>
                                <input
                                  type="text"
                                  value={popup.periodText}
                                  onChange={(e) => updatePopup({ periodText: e.target.value })}
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                />
                              </div>
                            </div>

                            <div className="pt-3 border-t border-white/10 space-y-4">
                              <div>
                                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                  추가 혜택 상품명 2 (미디 스트링 등 · 비우면 숨김)
                                </label>
                                <input
                                  type="text"
                                  value={popup.secondaryHeadline || ''}
                                  onChange={(e) =>
                                    updatePopup({ secondaryHeadline: e.target.value })
                                  }
                                  className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                    기존 금액 2 (취소선)
                                  </label>
                                  <input
                                    type="text"
                                    value={popup.secondaryOriginalPrice || ''}
                                    onChange={(e) =>
                                      updatePopup({ secondaryOriginalPrice: e.target.value })
                                    }
                                    className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                    특가 금액 2
                                  </label>
                                  <input
                                    type="text"
                                    value={popup.secondarySalePrice || ''}
                                    onChange={(e) =>
                                      updatePopup({ secondarySalePrice: e.target.value })
                                    }
                                    className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                    행사 기간 안내 2
                                  </label>
                                  <input
                                    type="text"
                                    value={popup.secondaryPeriodText || ''}
                                    onChange={(e) =>
                                      updatePopup({ secondaryPeriodText: e.target.value })
                                    }
                                    className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                                  />
                                </div>
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                보조 설명 문구
                              </label>
                              <textarea
                                rows={2}
                                value={popup.description}
                                onChange={(e) => updatePopup({ description: e.target.value })}
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-neutral-300 mb-1">
                                버튼 문구 (클릭 시 작업 문의 폼으로 이동)
                              </label>
                              <input
                                type="text"
                                value={popup.ctaText}
                                onChange={(e) => updatePopup({ ctaText: e.target.value })}
                                className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                              />
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}

                  <div className="flex items-center gap-2 text-xs text-neutral-400 pt-2">
                    <Sparkles className="h-3.5 w-3.5 text-white" />
                    <span>모든 수정 사항은 홈페이지에 실시간으로 반영되며 브라우저에 자동 저장됩니다.</span>
                  </div>
                </div>
              )}

              {/* TAB: TYPOGRAPHY & FONT SIZE THEME */}
              {activeTab === 'typography' && (
                <div className="space-y-8 max-w-2xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">
                        글씨체 & 글씨 크기 테마 설정
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        홈페이지 전체에 적용되는 서체와 PC·모바일 화면별 글씨 크기를 실시간으로 조절합니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTheme((prev) => ({
                          ...prev,
                          fontFamily: 'sans',
                          fontSizeScale: 100,
                          mobileFontSizeScale: 100,
                        }));
                        showSavedMessage('글씨체 및 글씨 크기가 기본값(100%)으로 복원되었습니다.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:text-white border border-white/15 hover:bg-white/5 transition-colors shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>기본값 초기화</span>
                    </button>
                  </div>

                  {/* Font Family Picker */}
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-neutral-300">
                      홈페이지 서체 (글씨체)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          {
                            id: 'sans',
                            name: '모던 산스 (기본)',
                            desc: 'Plus Jakarta Sans + Noto Sans KR',
                            previewClass: "font-['Plus_Jakarta_Sans','Noto_Sans_KR',sans-serif]",
                          },
                          {
                            id: 'ibm',
                            name: 'IBM 플렉스 고딕',
                            desc: 'IBM Plex Sans KR — 깔끔한 스튜디오 고딕',
                            previewClass: "font-['IBM_Plex_Sans_KR',sans-serif]",
                          },
                          {
                            id: 'serif',
                            name: '에디토리얼 명조',
                            desc: 'Noto Serif KR — 클래식 & 감성 세리프',
                            previewClass: "font-['Noto_Serif_KR',Georgia,serif]",
                          },
                          {
                            id: 'mono',
                            name: '스튜디오 모노스페이스',
                            desc: 'JetBrains Mono — 정밀한 프로덕션 서체',
                            previewClass: "font-['JetBrains_Mono','Noto_Sans_KR',monospace]",
                          },
                        ] as const
                      ).map((font) => {
                        const isSelected = theme.fontFamily === font.id;
                        return (
                          <button
                            key={font.id}
                            type="button"
                            onClick={() => {
                              setTheme((prev) => ({ ...prev, fontFamily: font.id }));
                              showSavedMessage(`서체가 [${font.name}]으로 변경되었습니다.`);
                            }}
                            className={`p-4 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'bg-white text-black border-white shadow-lg'
                                : 'bg-neutral-900/80 text-neutral-300 border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className={`text-sm font-bold ${font.previewClass}`}>
                                {font.name}
                              </span>
                              {isSelected && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black text-white">
                                  적용중
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-[11px] mb-2 ${
                                isSelected ? 'text-neutral-600' : 'text-neutral-500'
                              }`}
                            >
                              {font.desc}
                            </p>
                            <div
                              className={`text-xs pt-2 border-t ${
                                isSelected ? 'border-black/10 text-neutral-800' : 'border-white/5 text-neutral-300'
                              } ${font.previewClass}`}
                            >
                              JG MUSIC STUDIO · 작곡·편곡·미디 레슨
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Desktop Font Size Scale */}
                  <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/60 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-white">PC 버전 전체 글씨 크기</h4>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          태블릿·데스크톱 화면(640px 이상)에 적용되는 글자 비율입니다.
                        </p>
                      </div>
                      <span className="text-sm font-mono font-bold text-white px-2.5 py-1 rounded bg-white/10">
                        {theme.fontSizeScale ?? 100}%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={85}
                      max={125}
                      step={5}
                      value={theme.fontSizeScale ?? 100}
                      onChange={(e) =>
                        setTheme((prev) => ({ ...prev, fontSizeScale: Number(e.target.value) }))
                      }
                      className="w-full accent-white cursor-pointer"
                    />

                    <div className="grid grid-cols-5 gap-2">
                      {[90, 95, 100, 110, 120].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setTheme((prev) => ({ ...prev, fontSizeScale: val }));
                            showSavedMessage(`PC 글씨 크기가 ${val}%로 설정되었습니다.`);
                          }}
                          className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                            (theme.fontSizeScale ?? 100) === val
                              ? 'bg-white text-black border-white'
                              : 'bg-neutral-950 text-neutral-300 border-white/10 hover:border-white/25'
                          }`}
                        >
                          {val === 100 ? '100% (기본)' : `${val}%`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Mobile Font Size Scale */}
                  <div className="p-5 rounded-xl border border-white/10 bg-neutral-900/60 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-white">모바일 버전 전체 글씨 크기</h4>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          스마트폰 세로 화면(640px 미만)에 별도로 적용되는 글자 비율입니다.
                        </p>
                      </div>
                      <span className="text-sm font-mono font-bold text-white px-2.5 py-1 rounded bg-white/10">
                        {theme.mobileFontSizeScale ?? 100}%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={85}
                      max={125}
                      step={5}
                      value={theme.mobileFontSizeScale ?? 100}
                      onChange={(e) =>
                        setTheme((prev) => ({
                          ...prev,
                          mobileFontSizeScale: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-white cursor-pointer"
                    />

                    <div className="grid grid-cols-5 gap-2">
                      {[90, 95, 100, 110, 120].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setTheme((prev) => ({ ...prev, mobileFontSizeScale: val }));
                            showSavedMessage(`모바일 글씨 크기가 ${val}%로 설정되었습니다.`);
                          }}
                          className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                            (theme.mobileFontSizeScale ?? 100) === val
                              ? 'bg-white text-black border-white'
                              : 'bg-neutral-950 text-neutral-300 border-white/10 hover:border-white/25'
                          }`}
                        >
                          {val === 100 ? '100% (기본)' : `${val}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: PASSWORD CHANGE */}
              {activeTab === 'password' && (
                <div className="space-y-6 max-w-lg">
                  <div className="pb-4 border-b border-white/10">
                    <h3 className="text-xl font-bold text-white">관리자 비밀번호 변경</h3>
                    <p className="text-xs text-neutral-400 mt-1">
                      기존 비밀번호를 확인한 뒤 새로운 비밀번호를 2번 입력해 안전하게 변경합니다.
                    </p>
                  </div>

                  <form
                    onSubmit={handleChangePassword}
                    className="p-6 rounded-xl border border-white/10 bg-neutral-900/60 space-y-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                        기존 비밀번호 <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showCurrentPw ? 'text' : 'password'}
                          required
                          placeholder="현재 사용 중인 비밀번호를 입력하세요"
                          value={currentPasswordInput}
                          onChange={(e) => {
                            setCurrentPasswordInput(e.target.value);
                            setPasswordChangeError('');
                            setPasswordChangeSuccess('');
                          }}
                          className="w-full px-3.5 py-2.5 pr-10 text-xs bg-neutral-950 border border-white/10 rounded-md text-white placeholder-neutral-500 focus:outline-none focus:border-white/30"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPw((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-white"
                          aria-label={showCurrentPw ? '비밀번호 숨기기' : '비밀번호 보기'}
                        >
                          {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                          변경할 비밀번호 <span className="text-red-400">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showNewPw ? 'text' : 'password'}
                            required
                            placeholder="새 비밀번호 (4자 이상)"
                            value={newPasswordInput}
                            onChange={(e) => {
                              setNewPasswordInput(e.target.value);
                              setPasswordChangeError('');
                              setPasswordChangeSuccess('');
                            }}
                            className="w-full px-3.5 py-2.5 pr-10 text-xs bg-neutral-950 border border-white/10 rounded-md text-white placeholder-neutral-500 focus:outline-none focus:border-white/30"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPw((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-white"
                            aria-label={showNewPw ? '비밀번호 숨기기' : '비밀번호 보기'}
                          >
                            {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                          변경할 비밀번호 재확인 <span className="text-red-400">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showConfirmPw ? 'text' : 'password'}
                            required
                            placeholder="새 비밀번호를 한 번 더 입력하세요"
                            value={confirmPasswordInput}
                            onChange={(e) => {
                              setConfirmPasswordInput(e.target.value);
                              setPasswordChangeError('');
                              setPasswordChangeSuccess('');
                            }}
                            className="w-full px-3.5 py-2.5 pr-10 text-xs bg-neutral-950 border border-white/10 rounded-md text-white placeholder-neutral-500 focus:outline-none focus:border-white/30"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPw((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-white"
                            aria-label={showConfirmPw ? '비밀번호 숨기기' : '비밀번호 보기'}
                          >
                            {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {confirmPasswordInput.length > 0 && (
                          <p
                            className={`mt-1.5 text-[11px] font-medium ${
                              newPasswordInput === confirmPasswordInput
                                ? 'text-emerald-400'
                                : 'text-red-400'
                            }`}
                          >
                            {newPasswordInput === confirmPasswordInput
                              ? '새 비밀번호가 일치합니다.'
                              : '새 비밀번호가 일치하지 않습니다.'}
                          </p>
                        )}
                      </div>
                    </div>

                    {passwordChangeError && (
                      <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-300 flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{passwordChangeError}</span>
                      </div>
                    )}

                    {passwordChangeSuccess && (
                      <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 shrink-0" />
                        <span>{passwordChangeSuccess}</span>
                      </div>
                    )}

                    <div className="pt-2">
                      <button
                        type="submit"
                        className="w-full py-3 px-4 rounded-lg text-xs font-bold text-black bg-white hover:bg-neutral-200 transition-colors flex items-center justify-center gap-2"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>비밀번호 변경 저장</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB: CONTENT & CREDITS */}
              {activeTab === 'content' && (
                <div className="space-y-8 max-w-4xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                    <div>
                      <h3 className="text-xl font-bold text-white">
                        프로듀서 & 크레딧 관리
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1">
                        프로듀서 프로필, 디스코그래피 크레딧, 스튜디오 장비 및 연락처/SNS 링크를 편집하고 서버에 저장합니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={contentSaving}
                      onClick={() => void persistContentAndCredits(content, credits, aboutVisible)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{contentSaving ? '저장 중...' : '전체 내용 서버 저장'}</span>
                    </button>
                  </div>

                  {/* Homepage Visibility Toggle */}
                  <div className="p-4 rounded-xl border border-white/15 bg-neutral-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-white flex items-center gap-2">
                        {aboutVisible ? (
                          <Eye className="h-4 w-4 text-emerald-300" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-neutral-400" />
                        )}
                        <span>홈페이지에 &quot;프로듀서 & 크레딧&quot; 섹션 표시</span>
                      </div>
                      <p className="text-[11px] text-neutral-400">
                        켜면 아래에서 수정한 프로듀서 프로필·크레딧·장비 정보가 메인 홈페이지에 바로 노출됩니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !aboutVisible;
                        setAboutVisible(next);
                        void persistContentAndCredits(
                          content,
                          credits,
                          next,
                          next
                            ? '홈페이지에 프로듀서 & 크레딧 섹션이 표시됩니다.'
                            : '홈페이지에서 프로듀서 & 크레딧 섹션이 숨겨졌습니다.'
                        );
                      }}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                        aboutVisible
                          ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                          : 'bg-white/10 text-neutral-200 hover:bg-white/20 border border-white/10'
                      }`}
                    >
                      {aboutVisible ? '현재 표시 중 (숨기기)' : '현재 숨김 (표시하기)'}
                    </button>
                  </div>

                  <div className="space-y-4 p-5 rounded-xl border border-white/10 bg-neutral-900/60">
                    <h4 className="text-sm font-bold text-white">디렉터 / 프로듀서 정보</h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          프로듀서 이름
                        </label>
                        <input
                          type="text"
                          value={content.producerName}
                          onChange={(e) => setContent({ ...content, producerName: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          직책 / 역할
                        </label>
                        <input
                          type="text"
                          value={content.producerRole}
                          onChange={(e) => setContent({ ...content, producerRole: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1">
                        프로듀서 소개글 (Bio)
                      </label>
                      <textarea
                        rows={3}
                        value={content.producerBio}
                        onChange={(e) => setContent({ ...content, producerBio: e.target.value })}
                        className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white leading-relaxed"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1">
                        한마디 / 인용구 (Quote)
                      </label>
                      <textarea
                        rows={2}
                        value={content.producerQuote}
                        onChange={(e) => setContent({ ...content, producerQuote: e.target.value })}
                        className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white leading-relaxed"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1">
                        스튜디오 철학 / 상세 소개
                      </label>
                      <textarea
                        rows={2}
                        value={content.studioPhilosophy}
                        onChange={(e) => setContent({ ...content, studioPhilosophy: e.target.value })}
                        className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded-md text-white leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Studio Equipment Editor */}
                  <div className="space-y-3 p-5 rounded-xl border border-white/10 bg-neutral-900/60">
                    <h4 className="text-sm font-bold text-white">스튜디오 모니터링 & 장비 목록</h4>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="예: Genelec 8341A, Apollo Twin X, Cubase Pro 14"
                        value={newEquipmentInput}
                        onChange={(e) => setNewEquipmentInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddEquipment();
                          }
                        }}
                        className="flex-1 px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                      <button
                        type="button"
                        onClick={handleAddEquipment}
                        className="px-3.5 py-2 text-xs font-semibold bg-white text-black hover:bg-neutral-200 rounded flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>장비 추가</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(content.studioEquipment || []).map((eq, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={eq}
                            onChange={(e) => {
                              const nextEq = [...(content.studioEquipment || [])];
                              nextEq[idx] = e.target.value;
                              setContent({ ...content, studioEquipment: nextEq });
                            }}
                            className="flex-1 px-3 py-1.5 text-xs bg-neutral-950 border border-white/10 rounded text-neutral-200"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveEquipment(idx)}
                            className="p-1.5 text-neutral-500 hover:text-red-400 transition-colors cursor-pointer"
                            aria-label="장비 삭제"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Credits CRUD */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-white">디스코그래피 / 크레딧 항목</h4>
                      <span className="text-xs font-mono text-neutral-400">총 {credits.length}건</span>
                    </div>

                    <form
                      onSubmit={handleAddCredit}
                      className="p-4 rounded-xl border border-white/10 bg-neutral-900/40 grid grid-cols-1 sm:grid-cols-12 gap-2"
                    >
                      <input
                        type="text"
                        placeholder="연도 (2026)"
                        value={newCredit.year}
                        onChange={(e) => setNewCredit({ ...newCredit, year: e.target.value })}
                        className="sm:col-span-2 px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                      <input
                        type="text"
                        placeholder="곡/프로젝트명 *"
                        required
                        value={newCredit.title}
                        onChange={(e) => setNewCredit({ ...newCredit, title: e.target.value })}
                        className="sm:col-span-4 px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                      <input
                        type="text"
                        placeholder="역할 (Arranger 등)"
                        value={newCredit.role}
                        onChange={(e) => setNewCredit({ ...newCredit, role: e.target.value })}
                        className="sm:col-span-2 px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                      <input
                        type="text"
                        placeholder="아티스트/설명"
                        value={newCredit.artistOrProject}
                        onChange={(e) =>
                          setNewCredit({ ...newCredit, artistOrProject: e.target.value })
                        }
                        className="sm:col-span-2 px-3 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 py-2 text-xs font-semibold bg-white text-black hover:bg-neutral-200 rounded flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>추가</span>
                      </button>
                    </form>

                    <div className="divide-y divide-white/5 border border-white/10 rounded-xl overflow-hidden bg-neutral-900/20">
                      {credits.length === 0 ? (
                        <div className="p-8 text-center text-xs text-neutral-500">
                          등록된 크레딧이 없습니다. 위 양식에서 추가해 주세요.
                        </div>
                      ) : (
                        credits.map((cr, idx) => {
                          const isDragTarget =
                            dragOverInfo?.scope === 'credits' && dragOverInfo.index === idx;
                          const isEditing = editingCreditIdx === idx;
                          return (
                            <div
                              key={idx}
                              draggable={!isEditing}
                              onDragStart={() => setDragInfo({ scope: 'credits', index: idx })}
                              onDragOver={(e) => {
                                if (dragInfo?.scope !== 'credits') return;
                                e.preventDefault();
                                setDragOverInfo({ scope: 'credits', index: idx });
                              }}
                              onDrop={(e) => {
                                if (dragInfo?.scope !== 'credits') return;
                                e.preventDefault();
                                handleReorderCredit(dragInfo.index, idx);
                                setDragInfo(null);
                                setDragOverInfo(null);
                              }}
                              onDragEnd={() => {
                                setDragInfo(null);
                                setDragOverInfo(null);
                              }}
                              className={`p-3 text-xs transition-colors ${
                                isDragTarget ? 'bg-white/10 ring-1 ring-inset ring-white/40' : ''
                              }`}
                            >
                              {isEditing ? (
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                  <input
                                    type="text"
                                    value={editingCreditDraft.year}
                                    onChange={(e) =>
                                      setEditingCreditDraft({ ...editingCreditDraft, year: e.target.value })
                                    }
                                    placeholder="연도"
                                    className="sm:col-span-2 px-2.5 py-1.5 bg-neutral-950 border border-white/20 rounded text-white"
                                  />
                                  <input
                                    type="text"
                                    value={editingCreditDraft.title}
                                    onChange={(e) =>
                                      setEditingCreditDraft({ ...editingCreditDraft, title: e.target.value })
                                    }
                                    placeholder="곡/프로젝트명"
                                    className="sm:col-span-4 px-2.5 py-1.5 bg-neutral-950 border border-white/20 rounded text-white"
                                  />
                                  <input
                                    type="text"
                                    value={editingCreditDraft.role}
                                    onChange={(e) =>
                                      setEditingCreditDraft({ ...editingCreditDraft, role: e.target.value })
                                    }
                                    placeholder="역할"
                                    className="sm:col-span-2 px-2.5 py-1.5 bg-neutral-950 border border-white/20 rounded text-white"
                                  />
                                  <input
                                    type="text"
                                    value={editingCreditDraft.artistOrProject}
                                    onChange={(e) =>
                                      setEditingCreditDraft({
                                        ...editingCreditDraft,
                                        artistOrProject: e.target.value,
                                      })
                                    }
                                    placeholder="아티스트/설명"
                                    className="sm:col-span-2 px-2.5 py-1.5 bg-neutral-950 border border-white/20 rounded text-white"
                                  />
                                  <div className="sm:col-span-2 flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={handleSaveEditCredit}
                                      className="flex-1 py-1.5 rounded bg-white text-black font-semibold cursor-pointer"
                                    >
                                      저장
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingCreditIdx(null)}
                                      className="px-2 py-1.5 rounded bg-white/10 text-neutral-300 cursor-pointer"
                                    >
                                      취소
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <GripVertical className="h-3.5 w-3.5 text-neutral-500 cursor-grab shrink-0" />
                                    <span className="font-mono text-neutral-500 shrink-0">{cr.year}</span>
                                    <span className="font-semibold text-white truncate">{cr.title}</span>
                                    {cr.role && (
                                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-neutral-200">
                                        {cr.role}
                                      </span>
                                    )}
                                    {cr.artistOrProject && (
                                      <span className="text-neutral-400 truncate">
                                        ({cr.artistOrProject})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditCredit(idx)}
                                      className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 cursor-pointer"
                                      aria-label="크레딧 수정"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMoveCredit(idx, 'up')}
                                      className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 cursor-pointer"
                                      aria-label="크레딧 위로"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === credits.length - 1}
                                      onClick={() => handleMoveCredit(idx, 'down')}
                                      className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 disabled:opacity-25 cursor-pointer"
                                      aria-label="크레딧 아래로"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCredit(idx)}
                                      className="p-1 text-neutral-500 hover:text-red-400 transition-colors cursor-pointer"
                                      aria-label="크레딧 삭제"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Contact & Social Links */}
                  <div className="space-y-4 p-5 rounded-xl border border-white/10 bg-neutral-900/60">
                    <h4 className="text-sm font-bold text-white">연락처 및 소셜 미디어 링크</h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          전화번호
                        </label>
                        <input
                          type="text"
                          value={content.contactPhone}
                          onChange={(e) =>
                            setContent({ ...content, contactPhone: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          대표 이메일
                        </label>
                        <input
                          type="email"
                          value={content.contactEmail}
                          onChange={(e) =>
                            setContent({ ...content, contactEmail: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          카카오톡 ID / 채널명
                        </label>
                        <input
                          type="text"
                          value={content.kakaoId}
                          onChange={(e) => setContent({ ...content, kakaoId: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          예약/방문 안내 문구
                        </label>
                        <input
                          type="text"
                          value={content.transitInfo}
                          onChange={(e) => setContent({ ...content, transitInfo: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-300 mb-1">
                        작업실 주소
                      </label>
                      <input
                        type="text"
                        value={content.studioAddress}
                        onChange={(e) =>
                          setContent({ ...content, studioAddress: e.target.value })
                        }
                        className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          Instagram URL
                        </label>
                        <input
                          type="url"
                          value={content.instagramUrl}
                          onChange={(e) => setContent({ ...content, instagramUrl: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          YouTube URL
                        </label>
                        <input
                          type="url"
                          value={content.youtubeUrl}
                          onChange={(e) => setContent({ ...content, youtubeUrl: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          SoundCloud URL
                        </label>
                        <input
                          type="url"
                          value={content.soundcloudUrl}
                          onChange={(e) => setContent({ ...content, soundcloudUrl: e.target.value })}
                          className="w-full px-3.5 py-2 text-xs bg-neutral-950 border border-white/10 rounded text-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        disabled={contentSaving}
                        onClick={() => void persistContentAndCredits(content, credits, aboutVisible)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>{contentSaving ? '저장 중...' : '전체 내용 서버 저장'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: SEO & SOCIAL PREVIEW */}
              {activeTab === 'seo' && (() => {
                const defaultOgImage =
                  'https://jgmusicstudio.netlify.app/assets/opt/src_images/hero_music_studio_1794239965350__w1024.webp';
                const effectiveSiteName = seo.siteName?.trim() || '제이지뮤직스튜디오';
                const effectiveUrl = seo.canonicalUrl?.trim() || 'https://jgmusicstudio.netlify.app/';
                const effectiveImageAlt = seo.ogImageAlt?.trim() || effectiveSiteName;
                const rawImg = seo.ogImageUrl?.trim() || '';
                const isBase64Img = /^data:image\//i.test(rawImg);
                const isLikelyWebPage =
                  /^https?:\/\//i.test(rawImg) &&
                  /(map\.naver\.com|place\.naver\.com|blog\.naver\.com|instagram\.com\/p\/|youtube\.com\/watch)/i.test(rawImg);
                let previewHost = 'jgmusicstudio.netlify.app';
                try {
                  previewHost = new URL(effectiveUrl).hostname;
                } catch {
                  previewHost = 'jgmusicstudio.netlify.app';
                }
                const safeCrawlerImg =
                  rawImg && !isBase64Img && !isLikelyWebPage ? rawImg : defaultOgImage;

                const escapeHtml = (value: string) =>
                  value
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');

                const handleCopyHeadMeta = async () => {
                  const snippet = [
                    `<title>${escapeHtml(seo.metaTitle || effectiveSiteName)}</title>`,
                    `<meta name="description" content="${escapeHtml(seo.metaDescription)}" />`,
                    `<meta name="keywords" content="${escapeHtml(seo.keywords)}" />`,
                    `<meta property="og:site_name" content="${escapeHtml(effectiveSiteName)}" />`,
                    `<meta property="og:title" content="${escapeHtml(seo.metaTitle || effectiveSiteName)}" />`,
                    `<meta property="og:description" content="${escapeHtml(seo.metaDescription)}" />`,
                    `<meta property="og:url" content="${escapeHtml(effectiveUrl)}" />`,
                    `<meta property="og:image" content="${escapeHtml(safeCrawlerImg)}" />`,
                    `<meta property="og:image:alt" content="${escapeHtml(effectiveImageAlt)}" />`,
                    `<meta name="twitter:title" content="${escapeHtml(seo.metaTitle || effectiveSiteName)}" />`,
                    `<meta name="twitter:description" content="${escapeHtml(seo.metaDescription)}" />`,
                    `<meta name="twitter:image" content="${escapeHtml(safeCrawlerImg)}" />`,
                    `<link rel="canonical" href="${escapeHtml(effectiveUrl)}" />`,
                  ].join('\n');
                  try {
                    await navigator.clipboard.writeText(snippet);
                    setSeoCopied(true);
                    showSavedMessage('네이버/외부 링크용 메타태그 HTML이 복사되었습니다.');
                    window.setTimeout(() => setSeoCopied(false), 2500);
                  } catch {
                    showSavedMessage('클립보드 복사에 실패했습니다. 브라우저 권한을 확인해 주세요.');
                  }
                };

                return (
                  <div className="space-y-8 max-w-3xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                      <div>
                        <h3 className="text-xl font-bold text-white">
                          네이버 검색 · 외부 링크 공유 설정
                        </h3>
                        <p className="text-xs text-neutral-400 mt-1">
                          네이버·구글 검색 결과 및 카카오톡·SNS 등 외부 링크 공유 시 표시되는 제목, 설명, 대표 사진을 직접 수정합니다.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyHeadMeta()}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-white/10 text-neutral-100 hover:bg-white/20 border border-white/10 transition-colors cursor-pointer"
                        >
                          {seoCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
                          <span>{seoCopied ? '복사됨' : '메타태그 복사'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={seoSaving}
                          onClick={() => void handleSaveSeo()}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-neutral-200 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>{seoSaving ? '저장 중...' : 'SEO 설정 서버 저장'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            사이트 이름 (네이버 상단 표기명)
                          </label>
                          <input
                            type="text"
                            value={seo.siteName ?? ''}
                            onChange={(e) => setSeo({ ...seo, siteName: e.target.value })}
                            placeholder="제이지뮤직스튜디오"
                            className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-300 mb-1">
                            대표 홈페이지 주소 (Canonical / OG URL)
                          </label>
                          <input
                            type="url"
                            value={seo.canonicalUrl ?? ''}
                            onChange={(e) => setSeo({ ...seo, canonicalUrl: e.target.value })}
                            placeholder="https://jgmusicstudio.netlify.app/"
                            className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-neutral-300">
                            검색 · 공유 제목 (Meta Title / OG Title)
                          </label>
                          <span className="text-[11px] font-mono text-neutral-500">
                            {seo.metaTitle.length}자 (권장 40~60자 이내)
                          </span>
                        </div>
                        <input
                          type="text"
                          value={seo.metaTitle}
                          onChange={(e) => setSeo({ ...seo, metaTitle: e.target.value })}
                          placeholder="제이지뮤직스튜디오 | JG MUSIC STUDIO"
                          className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-neutral-300">
                            상세 설명 (네이버 검색 결과 · 링크 미리보기 문구)
                          </label>
                          <span className="text-[11px] font-mono text-neutral-500">
                            {seo.metaDescription.length}자 (네이버 권장 80자, 최대 160자 이내)
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          value={seo.metaDescription}
                          onChange={(e) => setSeo({ ...seo, metaDescription: e.target.value })}
                          placeholder="작곡·편곡, 음원 제작. 현업 프로듀서의 1:1 맞춤형 큐베이스 미디 레슨."
                          className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white leading-relaxed"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          검색 키워드 (Keywords, 쉼표로 구분)
                        </label>
                        <input
                          type="text"
                          value={seo.keywords}
                          onChange={(e) => setSeo({ ...seo, keywords: e.target.value })}
                          placeholder="예: 제이지뮤직스튜디오, 수원 미디 레슨, 호매실동 작곡, 큐베이스 레슨, 작곡, 편곡"
                          className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-neutral-300">
                            대표 사진 (외부 링크 공유 썸네일 / OG Image)
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSeoImgBroken(false);
                                setSeo({ ...seo, ogImageUrl: defaultOgImage });
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>기본 스튜디오 사진 사용</span>
                            </button>
                            {seo.ogImageUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSeoImgBroken(false);
                                  setSeo({ ...seo, ogImageUrl: '' });
                                }}
                                className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                지우기
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={seo.ogImageUrl}
                            onChange={(e) => {
                              setSeoImgBroken(false);
                              setSeo({ ...seo, ogImageUrl: e.target.value });
                            }}
                            placeholder="https://... 이미지 주소(.jpg, .png, .webp) 또는 파일 업로드"
                            className="flex-1 px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white font-mono"
                          />
                          <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/10 cursor-pointer shrink-0 transition-colors">
                            <Upload className="h-3.5 w-3.5" />
                            <span>이미지 업로드</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                setSeoImgBroken(false);
                                void handleUploadOgImage(e);
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {isLikelyWebPage && (
                          <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-[11px] text-amber-200 flex items-start gap-2 leading-relaxed">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>
                              현재 입력된 주소는 이미지 파일이 아닌 <strong>웹페이지(네이버 지도 등) 링크</strong>입니다. 외부 링크 공유 시 사진이 표시되지 않으므로, 직접 이미지 URL(`.jpg/.png/.webp`)을 넣거나 <strong>기본 스튜디오 사진 사용</strong> 또는 <strong>이미지 업로드</strong>를 이용해 주세요.
                            </span>
                          </div>
                        )}

                        {isBase64Img && (
                          <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-[11px] text-amber-200 flex items-start gap-2 leading-relaxed">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>
                              업로드된 파일(base64)은 관리자 미리보기에는 표시되지만, <strong>네이버·카카오톡 검색 로봇은 `https://` 이미지 주소만 읽을 수 있습니다.</strong> 외부 공유 썸네일까지 바꾸려면 `https://` 이미지 주소를 입력해 주세요. (미입력 시 기본 스튜디오 사진이 자동 적용됩니다.)
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          대표 사진 설명 (OG Image Alt)
                        </label>
                        <input
                          type="text"
                          value={seo.ogImageAlt ?? ''}
                          onChange={(e) => setSeo({ ...seo, ogImageAlt: e.target.value })}
                          placeholder="제이지뮤직스튜디오 작업실"
                          className="w-full px-3.5 py-2.5 text-xs bg-neutral-950 border border-white/10 rounded-md text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-white/10">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                        네이버 검색 결과 라이브 미리보기
                      </h4>
                      <div className="p-4 rounded-xl border border-white/10 bg-[#1c1c1c] text-left space-y-1">
                        <div className="text-[11px] text-neutral-300 flex items-center gap-1.5">
                          <span className="font-semibold text-white">{effectiveSiteName}</span>
                          <span className="text-neutral-500">·</span>
                          <span className="text-neutral-400 truncate">{effectiveUrl}</span>
                        </div>
                        <div className="text-base text-[#69c282] font-medium line-clamp-1">
                          {seo.metaTitle || '타이틀을 입력하세요'}
                        </div>
                        <div className="text-xs text-neutral-300 line-clamp-2 leading-relaxed whitespace-pre-line">
                          {seo.metaDescription || '상세 설명을 입력하세요'}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-white/10">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                        카카오톡 / 외부 링크 공유 라이브 미리보기
                      </h4>
                      <div className="max-w-md rounded-xl border border-white/15 bg-neutral-900 overflow-hidden shadow-lg">
                        <div className="aspect-[1.91/1] w-full bg-neutral-800 overflow-hidden flex items-center justify-center">
                          {rawImg && !isLikelyWebPage && !seoImgBroken ? (
                            <img
                              src={rawImg}
                              alt={effectiveImageAlt}
                              referrerPolicy="no-referrer"
                              onError={() => setSeoImgBroken(true)}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs text-neutral-400 px-4 text-center">
                              {isLikelyWebPage
                                ? '유효한 이미지 주소가 아닙니다 (웹페이지 링크)'
                                : seoImgBroken
                                ? '이미지를 불러올 수 없습니다 (URL 확인 필요)'
                                : '대표 이미지가 없습니다'}
                            </span>
                          )}
                        </div>
                        <div className="p-4 bg-neutral-950">
                          <div className="text-[10px] font-mono text-neutral-500 mb-1 truncate">
                            {previewHost}
                          </div>
                          <div className="text-sm font-bold text-white line-clamp-1 mb-1">
                            {seo.metaTitle || '타이틀을 입력하세요'}
                          </div>
                          <div className="text-xs text-neutral-400 line-clamp-2 whitespace-pre-line">
                            {seo.metaDescription || '상세 설명을 입력하세요'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-white/10 bg-neutral-900/40 text-[11px] text-neutral-400 space-y-1.5 leading-relaxed">
                      <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                        <Check className="h-3.5 w-3.5" />
                        <span>저장 시 서버 DB와 홈페이지 메타태그(title, description, keywords, OG, Twitter, canonical)에 즉시 반영됩니다.</span>
                      </div>
                      <p>
                        • <strong>네이버 검색 · 카카오톡 즉시 반영 방법:</strong> 네이버 검색 로봇(Yeti)과 카카오톡 스크랩은 자바스크립트 실행 전 HTML을 읽습니다. 이 앱은 빌드·배포 시 서버에 저장된 최신 SEO 설정을 메인 HTML에 자동으로 삽입하므로, 수정·저장 후 사이트를 다시 배포하고 네이버 서치어드바이저의 <strong>[수집 요청]</strong> 및 카카오 디버거 <strong>[캐시 초기화]</strong>를 눌러 주시면 빠르게 반영됩니다.
                      </p>
                      <p>
                        • 네이버 소유확인 메타태그는 안전하게 유지되며 절대 덮어쓰지 않습니다.
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
