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
export const DEFAULT_SECONDARY_EMAIL = 'jgmusicstudio1026@gmail.com';
export const DEFAULT_KAKAO_CHANNEL_URL = 'https://pf.kakao.com/_sQkxeX';
export const DEFAULT_KAKAO_CHANNEL_ID = 'jgmusicstudio';

const RETRY_DELAYS_MS = [0, 1500, 3000];
const STAGGER_BETWEEN_RECIPIENTS_MS = 700;
const REQUEST_TIMEOUT_MS = 20000;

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

function normalizeRecipients(rawRecipients?: string | string[]): string[] {
  const list = Array.isArray(rawRecipients)
    ? rawRecipients
    : typeof rawRecipients === 'string'
    ? rawRecipients.split(/[,;\s]+/)
    : [];

  const cleaned = list
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of cleaned) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  return unique.length > 0
    ? unique
    : [DEFAULT_PRIMARY_EMAIL, DEFAULT_SECONDARY_EMAIL];
}

async function sendFormSubmitAttempt(
  endpoint: string,
  fields: Record<string, string>,
  mode: 'json' | 'formdata'
): Promise<{ ok: boolean; note: string; retryable: boolean; needsActivation?: boolean }> {
  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let response: Response;
    if (mode === 'json') {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(fields),
        signal: controller.signal,
        keepalive: true,
      });
    } else {
      const formData = new FormData();
      Object.entries(fields).forEach(([k, v]) => formData.append(k, v));
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: formData,
        signal: controller.signal,
      });
    }

    let data: { success?: boolean | string; message?: string } | null = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    const serverMsg = typeof data?.message === 'string' ? data.message : '';
    const isSuccessFlag =
      data?.success === true || String(data?.success).toLowerCase() === 'true';

    if (response.ok && (isSuccessFlag || (data === null && response.status === 200))) {
      return { ok: true, note: '전송 완료', retryable: false };
    }

    if (isActivationRequired(serverMsg)) {
      return {
        ok: false,
        note: 'FormSubmit 인증 필요 (메일함·스팸함에서 Activate Form 클릭)',
        retryable: false,
        needsActivation: true,
      };
    }

    if (isWebServerRequired(serverMsg)) {
      return {
        ok: false,
        note: '실제 사이트 도메인에서 재전송 필요',
        retryable: false,
      };
    }

    return {
      ok: false,
      note: serverMsg ? serverMsg.slice(0, 80) : `HTTP ${response.status}`,
      retryable: true,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      note: isAbort ? '응답 지연(시간 초과)' : '네트워크 오류',
      retryable: true,
    };
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timeoutId as number);
    } else {
      clearTimeout(timeoutId as ReturnType<typeof setTimeout>);
    }
  }
}

async function sendToSingleRecipient(
  recipient: string,
  fields: Record<string, string>
): Promise<SingleEmailResult> {
  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`;
  let lastNote = '전송 실패';

  for (let i = 0; i < RETRY_DELAYS_MS.length; i += 1) {
    if (RETRY_DELAYS_MS[i] > 0) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[i]));
    }
    // Attempt 0: JSON (smallest, keepalive-safe); retries fallback to FormData
    const mode: 'json' | 'formdata' = i === 0 ? 'json' : 'formdata';
    const res = await sendFormSubmitAttempt(endpoint, fields, mode);
    lastNote = res.note;
    if (res.ok) {
      return { recipient, ok: true, note: '전송 완료' };
    }
    if (!res.retryable) {
      return {
        recipient,
        ok: false,
        note: res.note,
        needsActivation: res.needsActivation,
      };
    }
  }

  return { recipient, ok: false, note: lastNote };
}

export async function sendInquiryEmailNotification(
  inquiry: ConsultationInquiry,
  recipients?: string | string[]
): Promise<EmailSendResult> {
  const targets = normalizeRecipients(recipients);
  const categoryLabel =
    inquiry.inquiryType === 'production' ? '작업 의뢰 / 문의' : '레슨 상담 신청';
  const fields = buildPayloadFields(inquiry, categoryLabel);

  // Stagger recipient requests slightly to avoid FormSubmit concurrent rate limits
  const results: SingleEmailResult[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    if (i > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, STAGGER_BETWEEN_RECIPIENTS_MS)
      );
    }
    const res = await sendToSingleRecipient(targets[i], fields);
    results.push(res);
  }

  const succeeded = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const sentAt = succeeded.length > 0 ? formatSentAt() : undefined;

  if (succeeded.length === results.length) {
    return {
      ok: true,
      status: 'sent',
      note: `${results.length}곳 모두 전송 완료 (${results.map((r) => r.recipient).join(', ')})`.slice(0, 240),
      sentAt,
      results,
    };
  }

  const summary = results
    .map((r) => `${r.recipient}: ${r.ok ? '완료' : r.note}`)
    .join(' / ')
    .slice(0, 240);

  return {
    ok: succeeded.length > 0,
    status: succeeded.length > 0 ? 'sent' : 'failed',
    note: failed.length === results.length ? summary : `부분 전송 — ${summary}`.slice(0, 240),
    sentAt,
    results,
  };
}

export async function sendTestEmailToRecipient(
  recipient: string
): Promise<SingleEmailResult> {
  const cleanRecipient = recipient.trim();
  if (!cleanRecipient) {
    return { recipient: '', ok: false, note: '이메일 주소를 입력해 주세요.' };
  }
  const fields: Record<string, string> = {
    _subject: `[제이지뮤직스튜디오] 이메일 수신 테스트 (${cleanRecipient})`,
    _template: 'table',
    _captcha: 'false',
    Type: '관리자 수신 테스트',
    Target: cleanRecipient,
    Message: '이 메일이 정상적으로 수신되면 상담 신청 알림 연동이 완료된 것입니다.',
    Submitted_At: formatSentAt(),
    Source_Page: getOriginUrl(),
  };
  return sendToSingleRecipient(cleanRecipient, fields);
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
