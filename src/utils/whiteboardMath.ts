import type { BoardPrimitive, BoardStep, CourseDeadline } from '../shared/types';

export const BOARD_WIDTH = 1400;
export const BOARD_HEIGHT = 840;

export function clampCoord(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Normalizes primitives onto the full 1400x840 canvas.
 * If an older or LLM-emitted step sits inside legacy 1000x600 bounds,
 * callers can optionally scale it cleanly to fill the full wide board.
 */
export function normalizePrimitive(p: BoardPrimitive, scaleFromLegacy = false): BoardPrimitive {
  const sx = scaleFromLegacy ? 1.4 : 1;
  const sy = scaleFromLegacy ? 1.4 : 1;
  return {
    ...p,
    x: clampCoord(p.x * sx, 24, BOARD_WIDTH - 40),
    y: clampCoord(p.y * sy, 20, BOARD_HEIGHT - 30),
    ...(p.x2 !== undefined ? { x2: clampCoord(p.x2 * sx, 24, BOARD_WIDTH - 24) } : {}),
    ...(p.y2 !== undefined ? { y2: clampCoord(p.y2 * sy, 20, BOARD_HEIGHT - 20) } : {}),
    ...(p.cx !== undefined ? { cx: clampCoord(p.cx * sx, 24, BOARD_WIDTH - 24) } : {}),
    ...(p.cy !== undefined ? { cy: clampCoord(p.cy * sy, 20, BOARD_HEIGHT - 20) } : {}),
    ...(p.w !== undefined ? { w: clampCoord(p.w * sx, 36, BOARD_WIDTH - 40) } : {}),
    ...(p.h !== undefined ? { h: clampCoord(p.h * sy, 28, BOARD_HEIGHT - 40) } : {}),
    ...(p.r !== undefined ? { r: clampCoord(p.r * sx, 10, 260) } : {}),
  };
}

/**
 * Wraps long text into clean multi-line chunks for SVG <tspan> rendering
 * so labels never clip or overflow boxes.
 */
export function wrapBoardText(text: string, maxCharsPerLine = 38, maxLines = 6): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxCharsPerLine) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxCharsPerLine) {
        lines.push(word.slice(i, i + maxCharsPerLine));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
    if (lines.length >= maxLines) break;
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

export function formatStopwatch(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function estimateStepDurationSeconds(step: BoardStep): number {
  const words = (step.spokenNarration || '').trim().split(/\s+/).filter(Boolean).length;
  // ~2.3 words/sec speaking speed + 2.5s visual absorb buffer
  return Math.max(8, Math.min(45, Math.round(words / 2.3) + 3));
}

export function isLongLecture(estimatedMinutes: number): boolean {
  return estimatedMinutes >= 30;
}

export function collectVisiblePrimitives(
  steps: BoardStep[],
  activeStepIndex: number,
  revealedInCurrentStep: number
): Array<BoardPrimitive & { isCurrentStep: boolean }> {
  const result: Array<BoardPrimitive & { isCurrentStep: boolean }> = [];
  const clampedStep = Math.max(0, Math.min(steps.length - 1, activeStepIndex));
  const current = steps[clampedStep];
  if (!current) return result;

  // Render the active step cleanly across the whole board (left-to-right, top-down)
  // while keeping persistent anchor diagrams from immediate prior step only when non-overlapping,
  // or showing the full rich current step cleanly.
  const maxIdx = Math.max(0, Math.min(current.primitives.length, revealedInCurrentStep));
  for (let i = 0; i < maxIdx; i++) {
    result.push({
      ...normalizePrimitive(current.primitives[i]),
      isCurrentStep: true,
    });
  }
  return result;
}

export function parseIcsDeadlines(icsText: string, referenceDate: Date = new Date()): CourseDeadline[] {
  const normalized = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const eventBlocks = normalized.split(/BEGIN:VEVENT/i).slice(1);
  const deadlines: CourseDeadline[] = [];

  for (let i = 0; i < eventBlocks.length; i++) {
    const block = eventBlocks[i].split(/END:VEVENT/i)[0] ?? '';
    const summaryMatch = block.match(/^SUMMARY(?:;[^:]*)?:(.*)$/im);
    const dtStartMatch = block.match(/^DTSTART(?:;[^:]*)?:(\d{8}(?:T\d{6}Z?)?)/im);
    const descMatch = block.match(/^DESCRIPTION(?:;[^:]*)?:(.*)$/im);
    if (!summaryMatch) continue;

    const title = summaryMatch[1].trim();
    const rawDate = dtStartMatch?.[1] ?? '';
    let isoDate = referenceDate.toISOString().slice(0, 10);
    if (/^\d{8}/.test(rawDate)) {
      const yyyy = rawDate.slice(0, 4);
      const mm = rawDate.slice(4, 6);
      const dd = rawDate.slice(6, 8);
      isoDate = `${yyyy}-${mm}-${dd}`;
    }

    const lower = title.toLowerCase();
    const kind: CourseDeadline['kind'] =
      lower.includes('exam') || lower.includes('midterm') || lower.includes('final')
        ? 'exam'
        : lower.includes('quiz')
          ? 'quiz'
          : lower.includes('lab')
            ? 'lab'
            : 'assignment';

    deadlines.push({
      id: `ics_${i + 1}`,
      title,
      dueDate: isoDate,
      kind,
      notes: descMatch?.[1]?.replace(/\\n/g, ' ').trim(),
    });
  }

  return deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function buildVsCodeMcpConfig(serverOrigin: string, token: string): string {
  const cleanOrigin = serverOrigin.replace(/\/$/, '');
  return JSON.stringify(
    {
      servers: {
        ahaboard: {
          type: 'http',
          url: `${cleanOrigin}/api/mcp`,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );
}

export function buildLocalMcpBridgeScript(serverOrigin: string, token: string): string {
  const cleanOrigin = serverOrigin.replace(/\/$/, '');
  return `#!/usr/bin/env node
/**
 * Ahaboard Studio Local MCP Bridge (stdio <-> HTTP JSON-RPC 2.0)
 * Usage in .vscode/mcp.json:
 *   { "servers": { "ahaboard-local": { "command": "node", "args": ["./ahaboard-mcp-bridge.mjs"] } } }
 */
import readline from 'node:readline';

const MCP_ENDPOINT = process.env.AHABOARD_MCP_URL || '${cleanOrigin}/api/mcp';
const MCP_TOKEN = process.env.AHABOARD_MCP_TOKEN || '${token}';

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const payload = JSON.parse(trimmed);
    const res = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + MCP_TOKEN,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    process.stdout.write(JSON.stringify(json) + '\\n');
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
      }) + '\\n'
    );
  }
});
`;
}

export function toSafeHttpUrl(rawUrl?: string): string {
  if (!rawUrl) return '#';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }
  return '#';
}

export function sanitizeRelativeFilePath(rawPath: string): string {
  const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  const segments = clean.split('/').filter((s) => s.length > 0 && s !== '.' && s !== '..');
  return segments.length > 0 ? segments.join('/') : 'file.txt';
}

export function generateCryptoMcpToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let token = 'aha_';
  for (let i = 0; i < bytes.length; i++) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return token;
}
