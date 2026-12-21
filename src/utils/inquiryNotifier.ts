import { ConsultationInquiry } from '../types';

export interface SingleEmailResult {
  recipient: string;
  ok: boolean;
  note: string;
}

export interface EmailSendResult {
  ok: boolean;
  status: 'sent' | 'failed';
  note: string;
  sentAt?: string;
  results?: SingleEmailResult[];
}

export interface SmsSendResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'not_configured';
  note: string;
}

export const DEFAULT_PRIMARY_EMAIL = 'sm93425@naver.com';
export const DEFAULT_SECONDARY_EMAIL = 'jgmusicstudio1026@gmail.com';
export const DEFAULT_SMS_PHONE = '01096314361';

const RETRY_DELAYS_MS = [0, 1500, 3000];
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

function normalizeRecipients(
  rawRecipients?: string | string[]
): string[] {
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
): Promise<{ ok: boolean; note: string; retryable: boolean }> {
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
        note: '인증 필요(메일함·스팸함 Activate 클릭)',
        retryable: false,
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
      note: serverMsg ? serverMsg.slice(0, 60) : `HTTP ${response.status}`,
      retryable: response.status >= 500 || response.status === 429 || response.status === 408 || response.status === 400,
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
    // Attempt 0: JSON (smallest, keepalive-safe); subsequent attempts fallback to FormData
    const mode: 'json' | 'formdata' = i === 0 ? 'json' : 'formdata';
    const res = await sendFormSubmitAttempt(endpoint, fields, mode);
    lastNote = res.note;
    if (res.ok) {
      return { recipient, ok: true, note: '전송 완료' };
    }
    if (!res.retryable) {
      return { recipient, ok: false, note: res.note };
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

  // Send independently to each email so one failure (e.g. Naver spam/activation) never blocks Gmail
  const results = await Promise.all(
    targets.map((recipient) => sendToSingleRecipient(recipient, fields))
  );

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

export function buildSmsText(inquiry: ConsultationInquiry): string {
  const categoryLabel =
    inquiry.inquiryType === 'production' ? '작업 의뢰' : '레슨 상담';
  const parts = [
    `[제이지뮤직스튜디오 ${categoryLabel}]`,
    `이름: ${inquiry.name}`,
    `연락처: ${inquiry.phone}`,
    `항목: ${inquiry.courseId || '미선택'}`,
  ];
  if (inquiry.message?.trim()) {
    const shortMsg = inquiry.message.trim().replace(/\s+/g, ' ').slice(0, 120);
    parts.push(`내용: ${shortMsg}`);
  }
  return parts.join('\n');
}

export function buildSmsHref(
  inquiry: ConsultationInquiry,
  receiverPhone?: string
): string {
  const digits = (receiverPhone || DEFAULT_SMS_PHONE).replace(/[^0-9]/g, '') || DEFAULT_SMS_PHONE;
  return `sms:${digits}?body=${encodeURIComponent(buildSmsText(inquiry))}`;
}

export async function sendInquirySmsNotification(
  inquiry: ConsultationInquiry,
  receiverPhone?: string
): Promise<SmsSendResult> {
  const targetDigits =
    (receiverPhone || DEFAULT_SMS_PHONE).replace(/[^0-9]/g, '') || DEFAULT_SMS_PHONE;

  try {
    const res = await fetch('/.netlify/functions/send-inquiry-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inquiryType: inquiry.inquiryType || 'lesson',
        name: inquiry.name,
        phone: inquiry.phone,
        courseId: inquiry.courseId,
        experienceLevel: inquiry.experienceLevel,
        message: inquiry.message,
        createdAt: inquiry.createdAt,
        receiverPhone: targetDigits,
      }),
      keepalive: true,
    });

    if (res.status === 404) {
      return {
        ok: false,
        status: 'not_configured',
        note: '배포된 사이트(Netlify)에서만 자동 문자 함수가 실행됩니다.',
      };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      configured?: boolean;
      message?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        status: 'sent',
        note: `${targetDigits} 문자 발송 완료`,
      };
    }

    if (res.status === 503 || data?.configured === false) {
      return {
        ok: false,
        status: 'not_configured',
        note: data?.message || 'Netlify 환경변수에 솔라피 또는 알리고 API 키 설정이 필요합니다.',
      };
    }

    return {
      ok: false,
      status: 'failed',
      note: data?.message || `문자 발송 실패 (HTTP ${res.status})`,
    };
  } catch {
    return {
      ok: false,
      status: 'not_configured',
      note: '문자 자동 발송 연동 대기 중입니다.',
    };
  }
}
