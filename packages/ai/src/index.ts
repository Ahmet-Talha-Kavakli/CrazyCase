// Fal.ai integration. V1 use cases: AI avatars, seasonal case art, marketing batch.
// Provider sits behind AiImageProvider interface so Replicate/Together can be swapped in.
export interface AiImageProvider {
  readonly name: string;
}
