import React from 'react';
import type { BoardObjectKind, BoardPrimitive } from '../shared/types';
import { wrapBoardText } from '../utils/whiteboardMath';

interface BoardPrimitiveRendererProps {
  prim: BoardPrimitive & { isCurrentStep?: boolean };
}

function renderObjectGlyph(kind: BoardObjectKind, cx: number, cy: number, stroke: string) {
  switch (kind) {
    case 'cpu':
      return (
        <g stroke={stroke} strokeWidth={2.4} fill="none">
          <rect x={cx - 18} y={cy - 18} width={36} height={36} rx={6} fill="#F8FAFC" />
          <rect x={cx - 9} y={cy - 9} width={18} height={18} rx={3} fill={stroke} opacity={0.18} />
          <line x1={cx - 26} y1={cy - 8} x2={cx - 18} y2={cy - 8} />
          <line x1={cx - 26} y1={cy + 8} x2={cx - 18} y2={cy + 8} />
          <line x1={cx + 18} y1={cy - 8} x2={cx + 26} y2={cy - 8} />
          <line x1={cx + 18} y1={cy + 8} x2={cx + 26} y2={cy + 8} />
          <line x1={cx - 8} y1={cy - 26} x2={cx - 8} y2={cy - 18} />
          <line x1={cx + 8} y1={cy - 26} x2={cx + 8} y2={cy - 18} />
          <line x1={cx - 8} y1={cy + 18} x2={cx - 8} y2={cy + 26} />
          <line x1={cx + 8} y1={cy + 18} x2={cx + 8} y2={cy + 26} />
        </g>
      );
    case 'cloud':
      return (
        <path
          d={`M ${cx - 20} ${cy + 12} H ${cx + 20} A 11 11 0 0 0 ${cx + 18} ${cy - 8} A 15 15 0 0 0 ${cx - 10} ${cy - 12} A 12 12 0 0 0 ${cx - 20} ${cy + 12} Z`}
          fill="#EFF6FF"
          stroke={stroke}
          strokeWidth={2.5}
        />
      );
    case 'database':
      return (
        <g stroke={stroke} strokeWidth={2.4} fill="#F8FAFC">
          <path d={`M ${cx - 18} ${cy - 12} V ${cy + 12} A 18 7 0 0 0 ${cx + 18} ${cy + 12} V ${cy - 12}`} />
          <ellipse cx={cx} cy={cy - 12} rx={18} ry={7} fill="#FFFFFF" />
          <path d={`M ${cx - 18} ${cy} A 18 7 0 0 0 ${cx + 18} ${cy}`} fill="none" />
        </g>
      );
    case 'neural_net':
      return (
        <g stroke={stroke} strokeWidth={1.8}>
          <line x1={cx - 20} y1={cy - 12} x2={cx} y2={cy - 16} opacity={0.55} />
          <line x1={cx - 20} y1={cy - 12} x2={cx} y2={cy} opacity={0.55} />
          <line x1={cx - 20} y1={cy + 12} x2={cx} y2={cy} opacity={0.55} />
          <line x1={cx - 20} y1={cy + 12} x2={cx} y2={cy + 16} opacity={0.55} />
          <line x1={cx} y1={cy - 16} x2={cx + 20} y2={cy} opacity={0.55} />
          <line x1={cx} y1={cy} x2={cx + 20} y2={cy} opacity={0.55} />
          <line x1={cx} y1={cy + 16} x2={cx + 20} y2={cy} opacity={0.55} />
          <circle cx={cx - 20} cy={cy - 12} r={4.5} fill="#FFFFFF" />
          <circle cx={cx - 20} cy={cy + 12} r={4.5} fill="#FFFFFF" />
          <circle cx={cx} cy={cy - 16} r={4.5} fill={stroke} />
          <circle cx={cx} cy={cy} r={4.5} fill={stroke} />
          <circle cx={cx} cy={cy + 16} r={4.5} fill={stroke} />
          <circle cx={cx + 20} cy={cy} r={5} fill="#FFD24C" />
        </g>
      );
    case 'molecule':
      return (
        <g stroke={stroke} strokeWidth={2.2}>
          <line x1={cx} y1={cy} x2={cx - 18} y2={cy - 14} />
          <line x1={cx} y1={cy} x2={cx + 18} y2={cy - 12} />
          <line x1={cx} y1={cy} x2={cx} y2={cy + 20} />
          <circle cx={cx} cy={cy} r={8} fill={stroke} />
          <circle cx={cx - 18} cy={cy - 14} r={5.5} fill="#FFFFFF" />
          <circle cx={cx + 18} cy={cy - 12} r={5.5} fill="#FFFFFF" />
          <circle cx={cx} cy={cy + 20} r={5.5} fill="#FFD24C" />
        </g>
      );
    case 'rocket':
      return (
        <g stroke={stroke} strokeWidth={2.2} fill="#FFFFFF">
          <path d={`M ${cx} ${cy - 24} C ${cx + 13} ${cy - 10} ${cx + 13} ${cy + 8} ${cx + 8} ${cy + 16} H ${cx - 8} C ${cx - 13} ${cy + 8} ${cx - 13} ${cy - 10} ${cx} ${cy - 24} Z`} />
          <circle cx={cx} cy={cy - 6} r={4.5} fill={stroke} />
          <path d={`M ${cx - 9} ${cy + 8} L ${cx - 16} ${cy + 19} L ${cx - 7} ${cy + 16}`} fill="#FFD24C" />
          <path d={`M ${cx + 9} ${cy + 8} L ${cx + 16} ${cy + 19} L ${cx + 7} ${cy + 16}`} fill="#FFD24C" />
        </g>
      );
    case 'browser':
      return (
        <g stroke={stroke} strokeWidth={2.2} fill="#FFFFFF">
          <rect x={cx - 24} y={cy - 17} width={48} height={34} rx={5} />
          <line x1={cx - 24} y1={cy - 7} x2={cx + 24} y2={cy - 7} />
          <circle cx={cx - 16} cy={cy - 12} r={1.8} fill={stroke} />
          <circle cx={cx - 10} cy={cy - 12} r={1.8} fill={stroke} />
          <rect x={cx - 16} y={cy} width={32} height={10} rx={2} fill="#EFF6FF" />
        </g>
      );
    case 'server':
      return (
        <g stroke={stroke} strokeWidth={2.2} fill="#FFFFFF">
          <rect x={cx - 20} y={cy - 20} width={40} height={16} rx={3} />
          <rect x={cx - 20} y={cy + 2} width={40} height={16} rx={3} />
          <circle cx={cx - 11} cy={cy - 12} r={2.2} fill="#059669" />
          <circle cx={cx - 11} cy={cy + 10} r={2.2} fill="#059669" />
          <line x1={cx - 2} y1={cy - 12} x2={cx + 12} y2={cy - 12} />
          <line x1={cx - 2} y1={cy + 10} x2={cx + 12} y2={cy + 10} />
        </g>
      );
    case 'cell':
      return (
        <g stroke={stroke} strokeWidth={2.3} fill="#ECFDF5">
          <ellipse cx={cx} cy={cy} rx={24} ry={17} />
          <circle cx={cx - 4} cy={cy} r={7} fill={stroke} opacity={0.28} />
          <circle cx={cx + 12} cy={cy - 5} r={3} fill="#FFD24C" />
        </g>
      );
    case 'circuit':
      return (
        <g stroke={stroke} strokeWidth={2.2} fill="none">
          <path d={`M ${cx - 24} ${cy} H ${cx - 10} L ${cx - 4} ${cy - 12} L ${cx + 4} ${cy + 12} L ${cx + 10} ${cy} H ${cx + 24}`} />
          <circle cx={cx - 24} cy={cy} r={3} fill={stroke} />
          <circle cx={cx + 24} cy={cy} r={3} fill={stroke} />
        </g>
      );
    case 'force_block':
      return (
        <g stroke={stroke} strokeWidth={2.3} fill="#FEF3C7">
          <rect x={cx - 18} y={cy - 14} width={36} height={28} rx={4} />
          <line x1={cx - 32} y1={cy + 16} x2={cx + 32} y2={cy + 16} strokeWidth={2.8} />
        </g>
      );
    case 'user':
    default:
      return (
        <g stroke={stroke} strokeWidth={2.3} fill="#FFFFFF">
          <circle cx={cx} cy={cy - 9} r={9} />
          <path d={`M ${cx - 17} ${cy + 19} C ${cx - 17} ${cy + 5} ${cx + 17} ${cy + 5} ${cx + 17} ${cy + 19}`} />
        </g>
      );
  }
}

function isSafeImageSrc(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function BoardPrimitiveRenderer({ prim }: BoardPrimitiveRendererProps) {
  const stroke = prim.color || '#1B253A';
  const sw = prim.strokeWidth || 3;
  const opacity = prim.isCurrentStep ? 1 : 0.88;

  switch (prim.type) {
    case 'highlight': {
      const w = prim.w ?? 1280;
      const h = prim.h ?? 54;
      const lines = wrapBoardText(prim.label || '', Math.max(24, Math.floor((w - 36) / 13)), 2);
      return (
        <g opacity={opacity}>
          <rect
            x={prim.x}
            y={prim.y}
            width={w}
            height={h}
            rx={10}
            fill={prim.color || '#FFD24C'}
            opacity={0.78}
          />
          {lines.map((line, idx) => (
            <text
              key={idx}
              x={prim.x + 20}
              y={prim.y + (lines.length === 1 ? h * 0.65 : 24 + idx * 24)}
              fill="#1B253A"
              fontSize={prim.fontSize ?? 24}
              fontWeight={700}
              className="font-hand"
            >
              {line}
            </text>
          ))}
        </g>
      );
    }

    case 'axes': {
      const w = prim.w ?? 560;
      const h = prim.h ?? 340;
      return (
        <g opacity={opacity} color={stroke}>
          {/* Subtle coordinate grid */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <React.Fragment key={ratio}>
              <line
                x1={prim.x}
                y1={prim.y + h * ratio}
                x2={prim.x + w}
                y2={prim.y + h * ratio}
                stroke="#CBD5E1"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <line
                x1={prim.x + w * ratio}
                y1={prim.y}
                x2={prim.x + w * ratio}
                y2={prim.y + h}
                stroke="#CBD5E1"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
            </React.Fragment>
          ))}
          <line
            x1={prim.x}
            y1={prim.y + h}
            x2={prim.x + w}
            y2={prim.y + h}
            stroke={stroke}
            strokeWidth={3}
            markerEnd="url(#ah-arrow)"
          />
          <line
            x1={prim.x}
            y1={prim.y + h}
            x2={prim.x}
            y2={prim.y}
            stroke={stroke}
            strokeWidth={3}
            markerEnd="url(#ah-arrow)"
          />
          {prim.label && (
            <text
              x={prim.x + w - 8}
              y={prim.y + h + 30}
              textAnchor="end"
              fill={stroke}
              fontSize={18}
              fontWeight={700}
            >
              {prim.label}
            </text>
          )}
          {prim.sublabel && (
            <text x={prim.x + 14} y={prim.y + 20} fill={stroke} fontSize={18} fontWeight={700}>
              {prim.sublabel}
            </text>
          )}
        </g>
      );
    }

    case 'curve': {
      const x2 = prim.x2 ?? prim.x + 360;
      const y2 = prim.y2 ?? prim.y;
      const cx = prim.cx ?? (prim.x + x2) / 2;
      const cy = prim.cy ?? Math.min(prim.y, y2) - 160;
      const midX = Math.round(0.25 * prim.x + 0.5 * cx + 0.25 * x2);
      const midY = Math.round(0.25 * prim.y + 0.5 * cy + 0.25 * y2) - 16;
      return (
        <g opacity={opacity}>
          <path
            d={`M ${prim.x} ${prim.y} Q ${cx} ${cy} ${x2} ${y2}`}
            fill="none"
            stroke={stroke}
            strokeWidth={sw + 1}
            strokeLinecap="round"
            strokeDasharray={prim.dashed ? '9 7' : undefined}
          />
          <circle cx={prim.x} cy={prim.y} r={5} fill={stroke} />
          <circle cx={x2} cy={y2} r={5} fill={stroke} />
          {prim.label && (
            <text
              x={midX}
              y={midY}
              textAnchor="middle"
              fill={stroke}
              fontSize={21}
              fontWeight={700}
              className="font-hand"
            >
              {prim.label}
            </text>
          )}
        </g>
      );
    }

    case 'barChart': {
      const w = prim.w ?? 440;
      const h = prim.h ?? 300;
      const bars = (prim.bars ?? []).slice(0, 6);
      const maxVal = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
      const chartTop = prim.y + 44;
      const chartBottom = prim.y + h - 42;
      const chartHeight = Math.max(80, chartBottom - chartTop);
      const slotW = bars.length > 0 ? (w - 48) / bars.length : w - 48;
      const barW = Math.min(68, Math.max(28, slotW * 0.62));

      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={14} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth={2} />
          {prim.label && (
            <text x={prim.x + 18} y={prim.y + 30} fill="#1B253A" fontSize={18} fontWeight={700}>
              {prim.label}
            </text>
          )}
          <line x1={prim.x + 24} y1={chartBottom} x2={prim.x + w - 20} y2={chartBottom} stroke="#475569" strokeWidth={2} />
          {bars.map((bar, idx) => {
            const bh = Math.max(8, (Math.abs(bar.value) / maxVal) * (chartHeight - 24));
            const bx = prim.x + 28 + idx * slotW + (slotW - barW) / 2;
            const by = chartBottom - bh;
            const fill = bar.color || stroke;
            return (
              <g key={`${bar.label}_${idx}`}>
                <rect x={bx} y={by} width={barW} height={bh} rx={7} fill={fill} opacity={0.9} />
                <text
                  x={bx + barW / 2}
                  y={by - 8}
                  textAnchor="middle"
                  fill="#1B253A"
                  fontSize={16}
                  fontWeight={700}
                  className="font-mono-tabular"
                >
                  {bar.value}
                </text>
                <text
                  x={bx + barW / 2}
                  y={chartBottom + 22}
                  textAnchor="middle"
                  fill="#334155"
                  fontSize={15}
                  fontWeight={600}
                >
                  {bar.label.slice(0, 12)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    case 'object': {
      const w = prim.w ?? 200;
      const h = prim.h ?? 140;
      const titleLines = wrapBoardText(prim.label || '', Math.max(14, Math.floor((w - 20) / 10)), 2);
      const subLines = wrapBoardText(prim.sublabel || '', Math.max(16, Math.floor((w - 20) / 8.5)), 2);
      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={16} fill="#FFFFFF" stroke={stroke} strokeWidth={2.8} />
          {renderObjectGlyph(prim.objectKind || 'cpu', prim.x + w / 2, prim.y + 40, stroke)}
          {titleLines.map((line, i) => (
            <text
              key={i}
              x={prim.x + w / 2}
              y={prim.y + 84 + i * 20}
              textAnchor="middle"
              fill="#1B253A"
              fontSize={18}
              fontWeight={700}
            >
              {line}
            </text>
          ))}
          {subLines.map((line, i) => (
            <text
              key={`sub_${i}`}
              x={prim.x + w / 2}
              y={prim.y + 84 + titleLines.length * 20 + 4 + i * 16}
              textAnchor="middle"
              fill="#475569"
              fontSize={14}
              fontWeight={500}
            >
              {line}
            </text>
          ))}
        </g>
      );
    }

    case 'image': {
      const w = prim.w ?? 380;
      const h = prim.h ?? 210;
      const safe = isSafeImageSrc(prim.url);
      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={14} fill="#F8FAFC" stroke={stroke} strokeWidth={2.4} />
          {safe ? (
            <image
              href={prim.url}
              crossOrigin="anonymous"
              x={prim.x + 8}
              y={prim.y + 8}
              width={w - 16}
              height={h - 44}
              preserveAspectRatio="xMidYMid meet"
            />
          ) : (
            <text x={prim.x + w / 2} y={prim.y + h / 2} textAnchor="middle" fill="#64748B" fontSize={16}>
              Visual Reference
            </text>
          )}
          {prim.label && (
            <text x={prim.x + w / 2} y={prim.y + h - 13} textAnchor="middle" fill="#1B253A" fontSize={14} fontWeight={700}>
              {prim.label.slice(0, 44)}
            </text>
          )}
        </g>
      );
    }

    case 'callout': {
      const w = prim.w ?? 430;
      const h = prim.h ?? 180;
      const titleLines = wrapBoardText(prim.label || '', Math.max(18, Math.floor((w - 32) / 11)), 2);
      const bodyLines = wrapBoardText(prim.sublabel || '', Math.max(24, Math.floor((w - 32) / 9.2)), 6);
      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={16} fill="#FFFFFF" stroke={stroke} strokeWidth={2.5} />
          <rect x={prim.x} y={prim.y} width={w} height={10} rx={5} fill={stroke} />
          {titleLines.map((line, i) => (
            <text key={i} x={prim.x + 18} y={prim.y + 38 + i * 24} fill="#1B253A" fontSize={20} fontWeight={800}>
              {line}
            </text>
          ))}
          {bodyLines.map((line, i) => (
            <text
              key={`b_${i}`}
              x={prim.x + 18}
              y={prim.y + 44 + titleLines.length * 24 + i * 23}
              fill="#334155"
              fontSize={17}
              fontWeight={500}
            >
              {line}
            </text>
          ))}
        </g>
      );
    }

    case 'arrow':
    case 'line': {
      const x2 = prim.x2 ?? prim.x + 180;
      const y2 = prim.y2 ?? prim.y;
      return (
        <g opacity={opacity} color={stroke}>
          <line
            x1={prim.x}
            y1={prim.y}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeDasharray={prim.dashed ? '8 6' : undefined}
            markerEnd={prim.type === 'arrow' ? 'url(#ah-arrow)' : undefined}
          />
          {prim.label && (
            <>
              <rect
                x={(prim.x + x2) / 2 - Math.max(46, prim.label.length * 5.2 + 12)}
                y={(prim.y + y2) / 2 - 28}
                width={Math.max(92, prim.label.length * 10.4 + 24)}
                height={24}
                rx={6}
                fill="#FFFEF9"
              />
              <text
                x={(prim.x + x2) / 2}
                y={(prim.y + y2) / 2 - 11}
                textAnchor="middle"
                fill={stroke}
                fontSize={19}
                fontWeight={700}
                className="font-hand"
              >
                {prim.label}
              </text>
            </>
          )}
        </g>
      );
    }

    case 'rect': {
      const w = prim.w ?? 220;
      const h = prim.h ?? 100;
      const titleLines = wrapBoardText(prim.label || '', Math.max(14, Math.floor((w - 24) / 11)), 2);
      const subLines = wrapBoardText(prim.sublabel || '', Math.max(16, Math.floor((w - 24) / 8.5)), 2);
      const startY = prim.y + h / 2 - ((titleLines.length + subLines.length) * 10) + 12;
      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={14} fill="#FFFFFF" stroke={stroke} strokeWidth={2.8} />
          {titleLines.map((line, i) => (
            <text
              key={i}
              x={prim.x + w / 2}
              y={startY + i * 22}
              textAnchor="middle"
              fill="#1B253A"
              fontSize={19}
              fontWeight={700}
            >
              {line}
            </text>
          ))}
          {subLines.map((line, i) => (
            <text
              key={`s_${i}`}
              x={prim.x + w / 2}
              y={startY + titleLines.length * 22 + 4 + i * 18}
              textAnchor="middle"
              fill="#475569"
              fontSize={15}
              fontWeight={500}
            >
              {line}
            </text>
          ))}
        </g>
      );
    }

    case 'circle': {
      const r = prim.r ?? 36;
      return (
        <g opacity={opacity}>
          <circle cx={prim.x} cy={prim.y} r={r} fill="#FFFFFF" stroke={stroke} strokeWidth={3} />
          {prim.label && (
            <text
              x={prim.x}
              y={prim.y - r - 12}
              textAnchor="middle"
              fill={stroke}
              fontSize={19}
              fontWeight={700}
              className="font-hand"
            >
              {prim.label}
            </text>
          )}
        </g>
      );
    }

    case 'grid': {
      const w = prim.w ?? 420;
      const h = prim.h ?? 210;
      const rows = Math.max(1, prim.rows ?? 2);
      const cols = Math.max(1, prim.cols ?? 2);
      const headerOffset = prim.label ? 36 : 0;
      const gridH = Math.max(60, h - headerOffset);
      const cw = w / cols;
      const ch = gridH / rows;
      return (
        <g opacity={opacity}>
          {prim.label && (
            <text x={prim.x + 4} y={prim.y + 24} fill="#1B253A" fontSize={18} fontWeight={700}>
              {prim.label}
            </text>
          )}
          <rect x={prim.x} y={prim.y + headerOffset} width={w} height={gridH} rx={12} fill="#FFFFFF" stroke={stroke} strokeWidth={2.4} />
          {Array.from({ length: rows - 1 }).map((_, r) => (
            <line
              key={`r_${r}`}
              x1={prim.x}
              y1={prim.y + headerOffset + (r + 1) * ch}
              x2={prim.x + w}
              y2={prim.y + headerOffset + (r + 1) * ch}
              stroke={stroke}
              strokeWidth={1.6}
            />
          ))}
          {Array.from({ length: cols - 1 }).map((_, c) => (
            <line
              key={`c_${c}`}
              x1={prim.x + (c + 1) * cw}
              y1={prim.y + headerOffset}
              x2={prim.x + (c + 1) * cw}
              y2={prim.y + headerOffset + gridH}
              stroke={stroke}
              strokeWidth={1.6}
            />
          ))}
          {(prim.cells ?? []).slice(0, rows * cols).map((cell, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            return (
              <text
                key={idx}
                x={prim.x + c * cw + cw / 2}
                y={prim.y + headerOffset + r * ch + ch / 2 + 6}
                textAnchor="middle"
                fill="#1B253A"
                fontSize={17}
                fontWeight={700}
              >
                {String(cell).slice(0, 18)}
              </text>
            );
          })}
        </g>
      );
    }

    case 'codebox': {
      const w = prim.w ?? 380;
      const h = prim.h ?? 220;
      const lines = (prim.label || '').split('\n').slice(0, 8);
      return (
        <g opacity={opacity}>
          <rect x={prim.x} y={prim.y} width={w} height={h} rx={14} fill="#131B2E" />
          {prim.sublabel && (
            <text x={prim.x + 18} y={prim.y + 30} fill="#FFD24C" fontSize={15} fontWeight={700}>
              {prim.sublabel}
            </text>
          )}
          {lines.map((line, i) => (
            <text
              key={i}
              x={prim.x + 18}
              y={prim.y + 58 + i * 24}
              fill="#F8FAFC"
              fontSize={16}
              className="font-mono-tabular"
            >
              {line.slice(0, Math.max(24, Math.floor((w - 36) / 9.5)))}
            </text>
          ))}
        </g>
      );
    }

    case 'text':
    default: {
      const wrapWidth = prim.w ?? 460;
      const fs = prim.fontSize ?? (prim.handwritten ? 24 : 20);
      const charsPerLine = Math.max(22, Math.floor(wrapWidth / (fs * 0.54)));
      const lines = wrapBoardText(prim.label || '', charsPerLine, 6);
      return (
        <g opacity={opacity}>
          {lines.map((line, idx) => (
            <text
              key={idx}
              x={prim.x}
              y={prim.y + idx * Math.round(fs * 1.32)}
              fill={stroke}
              fontSize={fs}
              fontWeight={prim.handwritten ? 600 : 600}
              className={prim.handwritten ? 'font-hand' : undefined}
            >
              {line}
            </text>
          ))}
        </g>
      );
    }
  }
}
