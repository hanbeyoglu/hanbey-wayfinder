import type { PlanImageAnalysis } from './types';

export function analyzePlanImage(image: ImageData): PlanImageAnalysis {
  const colors = new Set<number>(); let chromaSum = 0, grayscale = 0, samples = 0;
  const stride = Math.max(1, Math.floor(Math.sqrt(image.width * image.height / 50000)));
  for (let y = 0; y < image.height; y += stride) for (let x = 0; x < image.width; x += stride) { const index = (y * image.width + x) * 4, r = image.data[index]!, g = image.data[index + 1]!, b = image.data[index + 2]!, chroma = Math.max(r, g, b) - Math.min(r, g, b); chromaSum += chroma; if (chroma <= 12) grayscale += 1; colors.add((r >> 4) << 8 | (g >> 4) << 4 | (b >> 4)); samples += 1; }
  const grayscaleRatio = grayscale / samples, averageChroma = chromaSum / samples, colorDiversity = colors.size / Math.min(samples, 4096);
  const kind = grayscaleRatio >= .82 && averageChroma <= 14 && colors.size < 180 ? 'grayscale-line' : grayscaleRatio < .62 && averageChroma > 18 ? 'colored-fill' : 'uncertain';
  return { kind, colorDiversity, averageChroma, grayscaleRatio };
}
