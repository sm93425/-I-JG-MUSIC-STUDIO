import { ConsultationInquiry } from '../types';

export interface EmailSendResult {
  ok: boolean;
  status: 'sent' | 'failed';
  note: string;
  sentAt?: string;
}

const DEFAULT_NOTIFICATION_EMAIL = 'sm93425@naver.com';
const RETRY_DELAYS_MS = [0, 1500, 3500];
const REQUEST_TIMEOUT_MS = 25000;

function formatSentAt(): string {
  return new Date().toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildInquiryFormData(
  inquiry: ConsultationInquiry,
  categoryLabel: string
): FormData {
  const formData = new FormData();
  const originUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://jgmusicstudio.netlify.app';

  // Use ASCII keys with FormData for maximum FormSubmit parser reliability
  formData.append(
    '_subject',
    `[제이지뮤직스튜디오] ${categoryLabel} - ${inquiry.name}`
  );
  formData.append('_template', 'table');
  formData.append('_captcha', 'false');
  formData.append('Category', categoryLabel);
  formData.append('Name', inquiry.name.trim());
  formData.append('Phone', inquiry.phone.trim());
  formData.append('Email', inquiry.email?.trim() || '미입력');
  formData.append('Selection', inquiry.courseId?.trim() || '미선택');
  formData.append('Experience', inquiry.experienceLevel?.trim() || '미입력');
  if (inquiry.daw?.trim()) {
    formData.append('DAW', inquiry.daw.trim());
  }
  if (inquiry.genre?.trim()) {
    formData.append('Genre', inquiry.genre.trim());
  }
  formData.append('Message', inquiry.message?.trim() || '미입력');
  formData.append('Submitted_At', inquiry.createdAt || formatSentAt());
  formData.append('Source_Page', originUrl);
  formData.append('Inquiry_ID', inquiry.id);

  return formData;
}

function isActivationRequired(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('activat') || lower.includes('confirm your email');
}

function isWebServerRequired(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('web server') || lower.includes('make sure you open');
}

async function attemptSendOnce(
  endpoint: string,
  inquiry: ConsultationInquiry,
  categoryLabel: string
): Promise<{ result: EmailSendResult; retryable: boolean }> {
  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const body = buildInquiryFormData(inquiry, categoryLabel);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
        body,
        signal: controller.signal,
        keepalive: true,
      });
    } catch (keepaliveErr) {
      // Fallback without keepalive if the browser rejects FormData + keepalive
      if (keepaliveErr instanceof TypeError) {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
          },
          body: buildInquiryFormData(inquiry, categoryLabel),
          signal: controller.signal,
        });
      } else {
        throw keepaliveErr;
      }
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
      return {
        result: {
          ok: true,
          status: 'sent',
          note: '메일 서버 전송 완료 (스팸함도 확인해 주세요)',
          sentAt: formatSentAt(),
        },
        retryable: false,
      };
    }

    if (isActivationRequired(serverMsg)) {
      return {
        result: {
          ok: false,
          status: 'failed',
          note: 'FormSubmit 이메일 인증 필요 (메일함·스팸함에서 Activate 클릭)',
        },
        retryable: false,
      };
    }

    if (isWebServerRequired(serverMsg)) {
      return {
        result: {
          ok: false,
          status: 'failed',
          note: '도메인 인증 오류 (실제 사이트에서 재전송 필요)',
        },
        retryable: false,
      };
    }

    const retryable = response.status >= 500 || response.status === 429 || response.status === 408;
    const note = serverMsg
      ? `전송 실패: ${serverMsg.slice(0, 120)}`
      : `전송 실패 (HTTP ${response.status})`;

    return {
      result: {
        ok: false,
        status: 'failed',
        note,
      },
      retryable,
    };
  } catch (err) {
    const isAbort =
      err instanceof DOMException && err.name === 'AbortError';
    return {
      result: {
        ok: false,
        status: 'failed',
        note: isAbort
          ? '메일 서버 응답 지연(시간 초과)'
          : '네트워크 오류로 메일 전송 실패',
      },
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

export async function sendInquiryEmailNotification(
  inquiry: ConsultationInquiry,
  notificationEmail?: string
): Promise<EmailSendResult> {
  const targetEmail = notificationEmail?.trim() || DEFAULT_NOTIFICATION_EMAIL;
  const categoryLabel =
    inquiry.inquiryType === 'production' ? '작업 의뢰 / 문의' : '레슨 상담 신청';
  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(targetEmail)}`;

  let lastResult: EmailSendResult = {
    ok: false,
    status: 'failed',
    note: '메일 전송 실패',
  };

  for (let i = 0; i < RETRY_DELAYS_MS.length; i += 1) {
    const delay = RETRY_DELAYS_MS[i];
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const { result, retryable } = await attemptSendOnce(
      endpoint,
      inquiry,
      categoryLabel
    );
    lastResult = result;
    if (result.ok || !retryable) {
      return result;
    }
  }

  return lastResult;
}
