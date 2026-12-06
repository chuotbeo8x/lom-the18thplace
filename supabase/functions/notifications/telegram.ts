export interface FormatTelegramParams {
  title: string;
  body: string;
  appUrl?: string;
  urlPath?: string;
  priority?: 'normal' | 'high';
}

export interface SendTelegramResult {
  ok: boolean;
  status: number;
  description?: string;
}

export function escapeTelegramHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildSafeDeepLink(appUrl?: string, urlPath?: string): string | null {
  if (!appUrl) return null;
  try {
    const base = new URL(appUrl.trim());
    if (base.protocol !== 'https:') return null;
    const cleanPath = typeof urlPath === 'string' && urlPath.startsWith('/') && !urlPath.startsWith('//')
      ? urlPath
      : '/';
    return new URL(cleanPath, base.origin).toString();
  } catch {
    return null;
  }
}

export function formatTelegramMessage(params: FormatTelegramParams): string {
  const prefix = params.priority === 'high' ? '🚨' : '🔔';
  const lines = [
    `${prefix} <b>${escapeTelegramHtml(params.title)}</b>`,
  ];
  if (params.body.trim()) {
    lines.push(escapeTelegramHtml(params.body.trim()));
  }
  const deepLink = buildSafeDeepLink(params.appUrl, params.urlPath);
  if (deepLink) {
    lines.push(`<a href="${escapeTelegramHtml(deepLink)}">Mở ứng dụng LOM</a>`);
  }
  return lines.join('\n\n');
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
  options: { threadId?: number | null; fetchImpl?: typeof fetch } = {},
): Promise<SendTelegramResult> {
  const token = botToken.trim();
  const targetChatId = chatId.trim();
  if (!token || !/^-?[0-9]{5,20}$/.test(targetChatId)) {
    return { ok: false, status: 400, description: 'invalid_telegram_config' };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const payload: Record<string, unknown> = {
    chat_id: targetChatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (typeof options.threadId === 'number' && Number.isInteger(options.threadId) && options.threadId > 0) {
    payload.message_thread_id = options.threadId;
  }

  const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });

  let description: string | undefined;
  try {
    const json = (await response.json()) as { ok?: boolean; description?: string };
    description = typeof json?.description === 'string' ? json.description : undefined;
    return {
      ok: response.ok && json?.ok === true,
      status: response.status,
      ...(description ? { description } : {}),
    };
  } catch {
    return { ok: false, status: response.status };
  }
}
