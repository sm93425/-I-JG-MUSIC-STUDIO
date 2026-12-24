import { ConsultationInquiry } from '../types';

export interface SingleEmailResult {
  recipient: string;
  ok: boolean;
  note: string;
  needsActivation?: boolean;
}

export interface EmailSendResult {
  ok: boolean;
  status: 'sent' | 'failed';
  note: string;
  sentAt?: string;
  results?: SingleEmailResult[];
}

export const DEFAULT_PRIMARY_EMAIL = 'sm93425@naver.com';
export const DEFAULT_KAKAO_CHANNEL_URL = 'https://pf.kakao.com/_sQkxeX';
export const DEFAULT_KAKAO_CHANNEL_ID = 'jgmusicstudio';

// Generous single-request timeout so we never abort a queued FormSubmit send
// prematurely and never trigger duplicate emails via retries.
const REQUEST_TIMEOUT_MS = 45000;
const SENT_IDS_STORAGE_KEY = 'jg_sent_email_inquiry_ids';

const inFlightOrSentIds = new Set<string>();

function loadSentInquiryIds(): Set<string> {
  const merged = new Set<string>(inFlightOrSentIds);
  if (typeof window === 'undefined') return merged;
  try {
    const raw = sessionStorage.getItem(SENT_IDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => {
          if (typeof id === 'string' && id) merged.add(id);
        });
      }
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

function markInquiryEmailStarted(id: string): void {
  if (!id) return;
  inFlightOrSentIds.add(id);
  if (typeof window === 'undefined') return;
  try {
    const ids = Array.from(loadSentInquiryIds()).slice(-100);
    sessionStorage.setItem(SENT_IDS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function formatSentAt(): string {
  return new Date().toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getOriginUrl(): string {
  return typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://jgmusicstudio.netlify.app';
}

function buildPayloadFields(
  inquiry: ConsultationInquiry,
  categoryLabel: string
): Record<string, string> {
  const fields: Record<string, string> = {
    _subject: `[제이지뮤직스튜디오] ${categoryLabel} - ${inquiry.name}`,
    _template: 'table',
    _captcha: 'false',
    Category: categoryLabel,
    Name: inquiry.name.trim(),
    Phone: inquiry.phone.trim(),
    Email: inquiry.email?.trim() || '미입력',
    Selection: inquiry.courseId?.trim() || '미선택',
    Experience: inquiry.experienceLevel?.trim() || '미입력',
    Message: inquiry.message?.trim() || '미입력',
    Submitted_At: inquiry.createdAt || formatSentAt(),
    Source_Page: getOriginUrl(),
    Inquiry_ID: inquiry.id,
  };
  if (inquiry.daw?.trim()) fields.DAW = inquiry.daw.trim();
  if (inquiry.genre?.trim()) fields.Genre = inquiry.genre.trim();
  return fields;
}

function isActivationRequired(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('activat') || lower.includes('confirm your email');
}

function isWebServerRequired(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('web server') || lower.includes('make sure you open');
}

function resolvePrimaryRecipient(rawRecipient?: string): string {
  const candidate = (rawRecipient || '').trim();
  if (!candidate) return DEFAULT_PRIMARY_EMAIL;
  // Defensively ignore any removed legacy secondary address from stale caches
  const firstValid = candidate
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0 && !/jgmusicst(ud|du)io1026@gmail\.com/i.test(entry));
  return firstValid || DEFAULT_PRIMARY_EMAIL;
}

/**
 * Fires exactly ONE simple CORS POST (application/x-www-form-urlencoded) without
 * preflight OPTIONS, keepalive quirks, or automatic retries so FormSubmit never
 * queues 2-3 duplicate emails for the same submission.
 */
async function sendOnceViaFormSubmit(
  recipient: string,
  fields: Record<string, string>
): Promise<SingleEmailResult> {
  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`;
  const body = new URLSearchParams(fields);
  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
      },
      body,
      signal: controller.signal,
    });

    const rawText = await response.text().catch(() => '');
    let data: { success?: boolean | string; message?: string } | null = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    const serverMsg =
      typeof data?.message === 'string'
        ? data.message
        : !response.ok && rawText
        ? rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        : '';
    const isSuccessFlag =
      data?.success === true || String(data?.success).toLowerCase() === 'true';

    if (response.ok && (isSuccessFlag || (data === null && response.status === 200))) {
      return { recipient, ok: true, note: '전송 완료' };
    }

    if (isActivationRequired(serverMsg)) {
      return {
        recipient,
        ok: false,
        note: 'FormSubmit 인증 필요 (메일함·스팸함에서 Activate Form 클릭)',
        needsActivation: true,
      };
    }

    if (isWebServerRequired(serverMsg)) {
      return {
        recipient,
        ok: false,
        note: '실제 사이트 도메인에서 전송해 주세요',
      };
    }

    return {
      recipient,
      ok: false,
      note: serverMsg ? serverMsg.slice(0, 100) : `HTTP ${response.status}`,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      recipient,
      ok: false,
      note: isAbort
        ? '응답 대기 시간 초과 (중복 발송 방지를 위해 자동 재전송하지 않음)'
        : '네트워크 응답 오류 (중복 발송 방지를 위해 자동 재전송하지 않음)',
    };
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timeoutId as number);
    } else {
      clearTimeout(timeoutId as ReturnType<typeof setTimeout>);
    }
  }
}

export async function sendInquiryEmailNotification(
  inquiry: ConsultationInquiry,
  recipient?: string,
  options?: { force?: boolean }
): Promise<EmailSendResult> {
  const target = resolvePrimaryRecipient(recipient);

  // Prevent accidental duplicate sends for the same inquiry ID (unless admin explicitly resends)
  if (!options?.force && inquiry.id && loadSentInquiryIds().has(inquiry.id)) {
    return {
      ok: true,
      status: 'sent',
      note: `이미 발송 요청됨 (${target})`,
      sentAt: inquiry.emailSentAt || formatSentAt(),
    };
  }

  if (inquiry.id) {
    markInquiryEmailStarted(inquiry.id);
  }

  const categoryLabel =
    inquiry.inquiryType === 'production' ? '작업 의뢰 / 문의' : '레슨 상담 신청';
  const fields = buildPayloadFields(inquiry, categoryLabel);
  const res = await sendOnceViaFormSubmit(target, fields);

  if (res.ok) {
    const sentAt = formatSentAt();
    return {
      ok: true,
      status: 'sent',
      note: `전송 완료 (${target})`,
      sentAt,
      results: [res],
    };
  }

  return {
    ok: false,
    status: 'failed',
    note: `${target}: ${res.note}`.slice(0, 240),
    results: [res],
  };
}

export async function sendTestEmailToRecipient(
  recipient: string
): Promise<SingleEmailResult> {
  const target = resolvePrimaryRecipient(recipient);
  const fields: Record<string, string> = {
    _subject: `[제이지뮤직스튜디오] 이메일 수신 테스트 (${target})`,
    _template: 'table',
    _captcha: 'false',
    Type: '관리자 수신 테스트',
    Target: target,
    Message: '이 메일이 정상적으로 수신되면 상담 신청 알림 연동이 완료된 것입니다.',
    Submitted_At: formatSentAt(),
    Source_Page: getOriginUrl(),
  };
  return sendOnceViaFormSubmit(target, fields);
}

// --- KakaoTalk Channel Handoff Helpers ---

export function buildKakaoChatUrl(kakaoUrl?: string): string {
  const raw = (kakaoUrl || DEFAULT_KAKAO_CHANNEL_URL).trim();
  const clean = raw.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    return `${DEFAULT_KAKAO_CHANNEL_URL}/chat`;
  }
  if (/\/chat$/i.test(clean)) return clean;
  if (/pf\.kakao\.com\/[^/]+$/i.test(clean)) return `${clean}/chat`;
  return clean;
}

export function buildInquiryCopyText(inquiry: {
  inquiryType?: 'lesson' | 'production';
  name: string;
  phone: string;
  email?: string;
  courseId?: string;
  experienceLevel?: string;
  message?: string;
  createdAt?: string;
}): string {
  const categoryLabel =
    inquiry.inquiryType === 'production' ? '작업 의뢰 / 문의' : '레슨 상담 신청';
  const lines = [
    `[제이지뮤직스튜디오 ${categoryLabel}]`,
    `이름: ${inquiry.name.trim()}`,
    `연락처: ${inquiry.phone.trim()}`,
  ];
  if (inquiry.email?.trim()) lines.push(`이메일: ${inquiry.email.trim()}`);
  if (inquiry.courseId?.trim()) lines.push(`선택 항목: ${inquiry.courseId.trim()}`);
  if (inquiry.experienceLevel?.trim()) lines.push(`음악 경험: ${inquiry.experienceLevel.trim()}`);
  if (inquiry.message?.trim()) lines.push(`문의 내용: ${inquiry.message.trim()}`);
  if (inquiry.createdAt?.trim()) lines.push(`접수 일시: ${inquiry.createdAt.trim()}`);
  return lines.join('\n');
}
