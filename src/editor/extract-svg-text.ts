import type { Point2D } from '../types';
import { normalizeText } from './normalize-text';
import type { BoundingBox2D, DetectedText, SvgTextExtractionResult } from './types';

export interface SvgPlanTransform {
  planWidth: number;
  planHeight: number;
}

interface ParsedTransform {
  supported: boolean;
  matrix: [number, number, number, number, number, number];
  reason?: string;
}

const IDENTITY: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];

function multiply(
  a: [number, number, number, number, number, number],
  b: [number, number, number, number, number, number]
): [number, number, number, number, number, number] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5]
  ];
}

function parseTransform(value: string | null): ParsedTransform {
  if (!value || !value.trim()) return { supported: true, matrix: IDENTITY };
  let matrix = IDENTITY;
  const pattern = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/gi;
  let match: RegExpExecArray | null;
  let matched = false;
  while ((match = pattern.exec(value))) {
    matched = true;
    const kind = match[1]!.toLowerCase();
    const args = match[2]!.trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
    if (kind === 'matrix') {
      if (args.length !== 6) return { supported: false, matrix: IDENTITY, reason: 'Geçersiz matrix transform' };
      matrix = multiply(matrix, args as [number, number, number, number, number, number]);
    } else if (kind === 'translate') {
      matrix = multiply(matrix, [1, 0, 0, 1, args[0] ?? 0, args[1] ?? 0]);
    } else if (kind === 'scale') {
      const sx = args[0] ?? 1;
      const sy = args[1] ?? sx;
      matrix = multiply(matrix, [sx, 0, 0, sy, 0, 0]);
    } else if (kind === 'rotate') {
      return { supported: false, matrix: IDENTITY, reason: 'rotate transform desteklenmiyor' };
    }
  }
  if (!matched && value.trim()) return { supported: false, matrix: IDENTITY, reason: `Desteklenmeyen transform: ${value.trim()}` };
  return { supported: true, matrix };
}

function applyMatrix(matrix: [number, number, number, number, number, number], x: number, y: number): Point2D {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}

function readViewBox(svg: Element): { minX: number; minY: number; width: number; height: number } | null {
  const viewBox = svg.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2]! > 0 && parts[3]! > 0) {
      return { minX: parts[0]!, minY: parts[1]!, width: parts[2]!, height: parts[3]! };
    }
  }
  const width = Number.parseFloat(svg.getAttribute('width') ?? '');
  const height = Number.parseFloat(svg.getAttribute('height') ?? '');
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return { minX: 0, minY: 0, width, height };
  }
  return null;
}

function estimateBox(center: Point2D, text: string, fontSize: number): BoundingBox2D {
  const width = Math.max(fontSize, text.length * fontSize * 0.55);
  const height = fontSize * 1.2;
  return { x: center[0] - width / 2, y: center[1] - height / 2, width, height };
}

function collectAncestorTransform(node: Element, root: Element): ParsedTransform {
  let matrix = IDENTITY;
  let current: Element | null = node;
  while (current && current !== root) {
    const parsed = parseTransform(current.getAttribute('transform'));
    if (!parsed.supported) return parsed;
    matrix = multiply(parsed.matrix, matrix);
    current = current.parentElement;
  }
  if (current === root) {
    const rootTransform = parseTransform(root.getAttribute('transform'));
    if (!rootTransform.supported) return rootTransform;
    matrix = multiply(rootTransform.matrix, matrix);
  }
  return { supported: true, matrix };
}

/**
 * Güvenli DOMParser ile temel &lt;text&gt; öğelerini çıkarır.
 * Script çalıştırılmaz; desteklenmeyen textPath/karmaşık transform sessizce atlanır ve raporlanır.
 */
export function extractSvgTexts(
  svgMarkup: string,
  floorId: string,
  plan: SvgPlanTransform,
  idPrefix = 'svg-text'
): SvgTextExtractionResult {
  const unsupported: string[] = [];
  const texts: DetectedText[] = [];

  if (typeof DOMParser === 'undefined') {
    return { texts: [], unsupported: ['DOMParser kullanılamıyor'] };
  }

  const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    return { texts: [], unsupported: ['SVG ayrıştırılamadı'] };
  }

  const svg = doc.documentElement;
  if (svg.localName.toLowerCase() !== 'svg') {
    return { texts: [], unsupported: ['Kök öğe svg değil'] };
  }

  const view = readViewBox(svg);
  if (!view) {
    return { texts: [], unsupported: ['viewBox veya width/height okunamadı'] };
  }

  const scaleX = plan.planWidth / view.width;
  const scaleY = plan.planHeight / view.height;
  const toPlan = (x: number, y: number): Point2D => [
    (x - view.minX) * scaleX,
    (y - view.minY) * scaleY
  ];

  const textNodes = [...svg.querySelectorAll('text')];
  let index = 0;
  for (const node of textNodes) {
    if (node.closest('textPath') || node.querySelector('textPath')) {
      unsupported.push(`textPath desteklenmiyor: ${(node.textContent ?? '').trim().slice(0, 40)}`);
      continue;
    }

    const content = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!content) continue;

    const localTransform = parseTransform(node.getAttribute('transform'));
    if (!localTransform.supported) {
      unsupported.push(`${localTransform.reason ?? 'Desteklenmeyen transform'}: ${content.slice(0, 40)}`);
      continue;
    }

    const ancestor = collectAncestorTransform(node.parentElement ?? node, svg);
    if (!ancestor.supported) {
      unsupported.push(`${ancestor.reason ?? 'Desteklenmeyen üst transform'}: ${content.slice(0, 40)}`);
      continue;
    }

    const xAttr = node.getAttribute('x');
    const yAttr = node.getAttribute('y');
    const x = Number.parseFloat(xAttr ?? '0');
    const y = Number.parseFloat(yAttr ?? '0');
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      unsupported.push(`Geçersiz x/y: ${content.slice(0, 40)}`);
      continue;
    }

    // Çoklu x/y listeleri (karmaşık tspans) desteklenmez.
    if ((xAttr && /[\s,]/.test(xAttr.trim().replace(/^-?\d+(\.\d+)?$/, ''))) || (yAttr && /[\s,]/.test(yAttr.trim().replace(/^-?\d+(\.\d+)?$/, '')))) {
      unsupported.push(`Çoklu x/y listesi desteklenmiyor: ${content.slice(0, 40)}`);
      continue;
    }

    const combined = multiply(ancestor.matrix, localTransform.matrix);
    const local = applyMatrix(combined, x, y);
    const center = toPlan(local[0], local[1]);
    const fontSizeAttr = Number.parseFloat(node.getAttribute('font-size') ?? '') || Math.max(view.height, view.width) * 0.02;
    const fontPlan = fontSizeAttr * ((scaleX + scaleY) / 2);
    const boundingBox = estimateBox(center, content, fontPlan);
    index += 1;
    texts.push({
      id: `${idPrefix}-${index}`,
      text: content,
      normalizedText: normalizeText(content),
      boundingBox,
      centerPoint: center,
      confidence: 0.95,
      source: 'vector',
      floorId
    });
  }

  return { texts, unsupported };
}
