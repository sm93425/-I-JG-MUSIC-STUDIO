import crypto from 'crypto';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

interface InquirySmsBody {
  inquiryType?: string;
  name?: string;
  phone?: string;
  courseId?: string;
  experienceLevel?: string;
  message?: string;
  createdAt?: string;
  receiverPhone?: string;
}

function jsonResponse(statusCode: number, payload: Record<string, unknown>) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  };
}

function cleanPhone(value: unknown, fallback: string): string {
  const digits = String(value || '').replace(/[^0-9]/g, '');
  if (digits.length >= 8 && digits.length <= 12) return digits;
  return fallback;
}

function buildSmsMessage(data: InquirySmsBody): string {
  const category = data.inquiryType === 'production' ? '작업 의뢰/문의' : '레슨 상담 신청';
  const name = String(data.name || '').trim().slice(0, 40) || '미입력';
  const phone = String(data.phone || '').trim().slice(0, 30) || '미입력';
  const selection = String(data.courseId || '').trim().slice(0, 80) || '미선택';
  const msg = String(data.message || '').trim().replace(/\s+/g, ' ').slice(0, 300);
  const when = String(data.createdAt || '').trim().slice(0, 40);

  const lines = [
    `[제이지뮤직스튜디오] ${category}`,
    `신청자: ${name}`,
    `연락처: ${phone}`,
    `항목: ${selection}`,
  ];
  if (msg) lines.push(`내용: ${msg}`);
  if (when) lines.push(`일시: ${when}`);
  return lines.join('\n');
}

async function sendViaSolapi(params: {
  apiKey: string;
  apiSecret: string;
  from: string;
  to: string;
  text: string;
}): Promise<{ ok: boolean; message: string }> {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString('hex');
  const signature = crypto
    .createHmac('sha256', params.apiSecret)
    .update(date + salt)
    .digest('hex');

  const isLms = new TextEncoder().encode(params.text).length > 88;
  const response = await fetch('https://api.solapi.com/messages/v4/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `HMAC-SHA256 apiKey=${params.apiKey}, date=${date}, salt=${salt}, signature=${signature}`,
    },
    body: JSON.stringify({
      message: {
        to: params.to,
        from: params.from,
        text: params.text,
        type: isLms ? 'LMS' : 'SMS',
        ...(isLms ? { subject: '제이지뮤직스튜디오 상담신청' } : {}),
      },
    }),
  });

  const data = (await response.json().catch(() => null)) as {
    statusCode?: string;
    statusMessage?: string;
    errorMessage?: string;
  } | null;

  if (response.ok && (!data?.errorMessage)) {
    return { ok: true, message: '솔라피 문자 발송 완료' };
  }
  return {
    ok: false,
    message: data?.errorMessage || data?.statusMessage || `Solapi HTTP ${response.status}`,
  };
}

async function sendViaAligo(params: {
  apiKey: string;
  userId: string;
  from: string;
  to: string;
  text: string;
}): Promise<{ ok: boolean; message: string }> {
  const isLms = new TextEncoder().encode(params.text).length > 88;
  const body = new URLSearchParams({
    key: params.apiKey,
    user_id: params.userId,
    sender: params.from,
    receiver: params.to,
    msg: params.text,
    msg_type: isLms ? 'LMS' : 'SMS',
    ...(isLms ? { title: '제이지뮤직스튜디오 상담신청' } : {}),
  });

  const response = await fetch('https://apis.aligo.in/send/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: body.toString(),
  });

  const data = (await response.json().catch(() => null)) as {
    result_code?: string | number;
    message?: string;
  } | null;

  if (response.ok && Number(data?.result_code) === 1) {
    return { ok: true, message: '알리고 문자 발송 완료' };
  }
  return {
    ok: false,
    message: data?.message || `Aligo HTTP ${response.status}`,
  };
}

export async function handler(event: NetlifyEvent) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { ok: false, message: 'Method Not Allowed' });
  }

  let body: InquirySmsBody = {};
  try {
    body = event.body ? (JSON.parse(event.body) as InquirySmsBody) : {};
  } catch {
    return jsonResponse(400, { ok: false, message: '잘못된 요청 형식입니다.' });
  }

  if (!body.name?.trim() || !body.phone?.trim()) {
    return jsonResponse(400, { ok: false, message: '신청자 이름과 연락처가 필요합니다.' });
  }

  const defaultReceiver = cleanPhone(process.env.SMS_RECEIVER_NUMBER, '01096314361');
  const to = cleanPhone(body.receiverPhone, defaultReceiver);
  const sender = cleanPhone(process.env.SMS_SENDER_NUMBER || process.env.ALIGO_SENDER, '');
  const text = buildSmsMessage(body);

  const solapiKey = process.env.SOLAPI_API_KEY?.trim();
  const solapiSecret = process.env.SOLAPI_API_SECRET?.trim();
  const aligoKey = process.env.ALIGO_API_KEY?.trim();
  const aligoUserId = process.env.ALIGO_USER_ID?.trim();

  if (solapiKey && solapiSecret && sender) {
    try {
      const result = await sendViaSolapi({
        apiKey: solapiKey,
        apiSecret: solapiSecret,
        from: sender,
        to,
        text,
      });
      return jsonResponse(result.ok ? 200 : 502, { ok: result.ok, configured: true, message: result.message });
    } catch {
      return jsonResponse(502, { ok: false, configured: true, message: '솔라피 API 호출 실패' });
    }
  }

  if (aligoKey && aligoUserId && sender) {
    try {
      const result = await sendViaAligo({
        apiKey: aligoKey,
        userId: aligoUserId,
        from: sender,
        to,
        text,
      });
      return jsonResponse(result.ok ? 200 : 502, { ok: result.ok, configured: true, message: result.message });
    } catch {
      return jsonResponse(502, { ok: false, configured: true, message: '알리고 API 호출 실패' });
    }
  }

  return jsonResponse(503, {
    ok: false,
    configured: false,
    message:
      'Netlify 환경변수에 솔라피(SOLAPI_API_KEY, SOLAPI_API_SECRET, SMS_SENDER_NUMBER) 또는 알리고(ALIGO_API_KEY, ALIGO_USER_ID, SMS_SENDER_NUMBER) 키를 등록하면 자동 문자가 즉시 발송됩니다.',
  });
}
