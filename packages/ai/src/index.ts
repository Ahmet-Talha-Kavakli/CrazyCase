// Fal.ai integration. V1 use cases: AI avatars, seasonal case art, raffle scenes, marketing batch.
// Provider sits behind AiImageProvider interface so Replicate/Together can be swapped in.

import { fal } from '@fal-ai/client';

export interface AiImageProvider {
  readonly name: string;
  generateImage(opts: GenerateImageOptions): Promise<GenerateImageResult>;
}

export interface GenerateImageOptions {
  prompt: string;
  negativePrompt?: string;
  /** "16:9" | "1:1" | "9:16" | "4:3" | "3:4" — maps to Flux image_size */
  aspectRatio?: '16:9' | '1:1' | '9:16' | '4:3' | '3:4';
  /** "schnell" (4-step, fast, cheap) | "dev" (28-step, higher quality) | "pro" (best, slowest) */
  model?: 'schnell' | 'dev' | 'pro';
  numImages?: number;
  seed?: number;
}

export interface GenerateImageResult {
  images: Array<{ url: string; width: number; height: number; contentType: string }>;
  seed?: number;
}

const ASPECT_TO_FLUX: Record<NonNullable<GenerateImageOptions['aspectRatio']>, string> = {
  '16:9': 'landscape_16_9',
  '1:1':  'square_hd',
  '9:16': 'portrait_16_9',
  '4:3':  'landscape_4_3',
  '3:4':  'portrait_4_3',
};

const MODEL_ENDPOINT: Record<NonNullable<GenerateImageOptions['model']>, string> = {
  schnell: 'fal-ai/flux/schnell',
  dev:     'fal-ai/flux/dev',
  pro:     'fal-ai/flux-pro/v1.1',
};

let configured = false;

function ensureConfigured(): void {
  if (configured) return;
  const key = process.env.FAL_API_KEY;
  if (!key) {
    throw new Error('FAL_API_KEY is not set. Add it to apps/web/.env.local');
  }
  fal.config({ credentials: key });
  configured = true;
}

export const falProvider: AiImageProvider = {
  name: 'fal.ai',
  async generateImage(opts) {
    ensureConfigured();
    const model = opts.model ?? 'schnell';
    const aspect = opts.aspectRatio ?? '1:1';
    const endpoint = MODEL_ENDPOINT[model];

    const result = await fal.subscribe(endpoint, {
      input: {
        prompt: opts.prompt,
        image_size: ASPECT_TO_FLUX[aspect],
        num_images: opts.numImages ?? 1,
        num_inference_steps: model === 'schnell' ? 4 : 28,
        enable_safety_checker: true,
        ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
      },
    }) as { data: { images: Array<{ url: string; width: number; height: number; content_type: string }>; seed?: number } };

    return {
      images: result.data.images.map((img) => ({
        url: img.url,
        width: img.width,
        height: img.height,
        contentType: img.content_type,
      })),
      seed: result.data.seed,
    };
  },
};
