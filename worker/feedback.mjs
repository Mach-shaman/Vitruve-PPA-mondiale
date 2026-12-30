const MAX_BODY_BYTES = 12_288; // 12 KB hard cap
const VALID_KINDS = new Set(['bug', 'feature', 'contact']);
const KIND_LABELS = {
  bug: 'Bug',
  feature: 'Amélioration',
  contact: 'Contact / Autre demande',
};

const BASE_SECURITY_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

function resolveAllowedOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) ||
      (parsed.protocol === 'https:' && parsed.hostname.endsWith('.workers.dev'))
    ) {
      return parsed.origin;
    }
  } catch {
    return null;
  }
  return null;
}

function buildHeaders(request) {
  const headers = { ...BASE_SECURITY_HEADERS };
  const allowedOrigin = resolveAllowedOrigin(request);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isValidEmail(val) {
  if (!val || val.length > 120) return false;
  const at = val.indexOf('@');
  if (at <= 0 || at !== val.lastIndexOf('@')) return false;
  const domain = val.slice(at + 1);
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.') && !/\s/.test(val);
}

async function readBoundedText(request, maxBytes) {
  const declaredLen = Number(request.headers.get('Content-Length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = buildHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      const configured = Boolean(env.RESEND_API_KEY && env.FEEDBACK_TO_EMAIL);
      return Response.json({ ok: true, service: 'vitruve-feedback', configured }, { headers });
    }

    if (url.pathname !== '/api/feedback' || request.method !== 'POST') {
      return Response.json({ ok: false, error: 'Route introuvable' }, { status: 404, headers });
    }

    const rawText = await readBoundedText(request, MAX_BODY_BYTES);
    if (rawText === null) {
      return Response.json(
        { ok: false, error: 'Message trop volumineux (max 12 Ko).' },
        { status: 413, headers },
      );
    }

    let payload;
    try {
      payload = JSON.parse(rawText || '{}');
    } catch {
      return Response.json({ ok: false, error: 'JSON invalide.' }, { status: 400, headers });
    }

    // Silent honeypot drop for bots
    if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
      return Response.json({ ok: true, id: 'accepted' }, { headers });
    }

    const kind =
      typeof payload.kind === 'string' && VALID_KINDS.has(payload.kind)
        ? payload.kind
        : 'contact';
    const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 160) : '';
    const message =
      typeof payload.message === 'string' ? payload.message.trim().slice(0, 4000) : '';
    const replyToRaw =
      typeof payload.replyTo === 'string' ? payload.replyTo.trim().slice(0, 120) : '';
    const diagnostic =
      typeof payload.diagnostic === 'string' ? payload.diagnostic.trim().slice(0, 1500) : '';

    if (message.length < 5) {
      return Response.json(
        { ok: false, error: 'Veuillez saisir un message (au moins 5 caractères).' },
        { status: 400, headers },
      );
    }

    if (replyToRaw && !isValidEmail(replyToRaw)) {
      return Response.json(
        { ok: false, error: 'Adresse email de réponse invalide.' },
        { status: 400, headers },
      );
    }

    if (!env.RESEND_API_KEY || !env.FEEDBACK_TO_EMAIL) {
      return Response.json(
        {
          ok: false,
          code: 'NOT_CONFIGURED',
          error:
            "Le relais email Resend n'est pas encore activé (secrets RESEND_API_KEY / FEEDBACK_TO_EMAIL manquants côté Cloudflare).",
        },
        { status: 503, headers },
      );
    }

    const kindLabel = KIND_LABELS[kind] ?? 'Contact';
    const subject = `[Vitruve · ${kindLabel}] ${title || kindLabel}`;
    const fromEmail =
      (typeof env.FEEDBACK_FROM_EMAIL === 'string' && env.FEEDBACK_FROM_EMAIL.trim()) ||
      'Vitruve PPA <onboarding@resend.dev>';

    const plainText = [
      `Catégorie : ${kindLabel}`,
      title ? `Sujet : ${title}` : null,
      replyToRaw ? `Email de réponse : ${replyToRaw}` : 'Email de réponse : (non renseigné)',
      '',
      message,
      diagnostic ? `\n${diagnostic}` : '',
    ]
      .filter((line) => line !== null)
      .join('\n');

    const html = `
      <div style="font-family: system-ui, -apple-system, sans-serif; color: #141E2C; max-width: 640px;">
        <h2 style="margin: 0 0 8px; color: #7A560E;">Vitruve PPA · ${escapeHtml(kindLabel)}</h2>
        ${title ? `<p style="margin: 0 0 12px; font-weight: 600;">${escapeHtml(title)}</p>` : ''}
        <p style="margin: 0 0 12px; font-size: 13px; color: #536275;">
          Répondre à : <strong>${replyToRaw ? escapeHtml(replyToRaw) : 'non renseigné'}</strong>
        </p>
        <div style="padding: 14px; border-radius: 10px; background: #F6F2E9; border: 1px solid #DFD3B8; white-space: pre-wrap; line-height: 1.5;">${escapeHtml(message)}</div>
        ${
          diagnostic
            ? `<pre style="margin-top: 14px; padding: 10px; border-radius: 8px; background: #11161F; color: #D4AF5F; font-size: 12px; white-space: pre-wrap;">${escapeHtml(diagnostic)}</pre>`
            : ''
        }
      </div>
    `;

    const resendPayload = {
      from: fromEmail,
      to: [env.FEEDBACK_TO_EMAIL.trim()],
      subject,
      text: plainText,
      html,
    };
    if (replyToRaw) {
      resendPayload.reply_to = replyToRaw;
    }

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(resendPayload),
      });

      if (!res.ok) {
        const errText = await res.text();
        console.error(
          JSON.stringify({ event: 'resend_error', status: res.status, body: errText.slice(0, 300) }),
        );
        return Response.json(
          { ok: false, error: `Échec d'envoi Resend (HTTP ${res.status}).` },
          { status: 502, headers },
        );
      }

      const data = await res.json();
      return Response.json({ ok: true, id: data?.id ?? 'sent' }, { headers });
    } catch (err) {
      console.error(JSON.stringify({ event: 'resend_exception', message: String(err) }));
      return Response.json(
        { ok: false, error: 'Service email temporairement indisponible.' },
        { status: 502, headers },
      );
    }
  },
};
