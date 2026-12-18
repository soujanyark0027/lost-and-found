import { GoogleGenAI, Type } from '@google/genai';
import { env, getServiceFlags } from '../config/env.ts';
import type { IImageMetadata } from '../models/Report.ts';

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  if (!getServiceFlags().geminiConfigured) {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

const EXTRACT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    objectType: {
      type: Type.STRING,
      description: 'Concise physical item category or object type (e.g., leather bifold wallet, wireless earbuds case).',
    },
    primaryColors: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 3 dominant physical colors of the item.',
    },
    brandOrModelHints: {
      type: Type.STRING,
      description: 'Visible brand/model name on the object if clearly visible, otherwise "unknown".',
    },
    material: {
      type: Type.STRING,
      description: 'Likely material (e.g., leather, nylon, aluminum, plastic, fabric).',
    },
    distinctiveVisualPatterns: {
      type: Type.STRING,
      description: 'General visual texture/shape/pattern without reading personal names or ID numbers.',
    },
  },
  required: ['objectType', 'primaryColors', 'brandOrModelHints', 'material', 'distinctiveVisualPatterns'],
};

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini analysis timed out')), timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function extractImageAttributes(
  imageBuffer: Buffer,
  mimeType: string
): Promise<IImageMetadata> {
  const client = getGeminiClient();
  if (!client) {
    return {
      analyzed: false,
      primaryColors: [],
      errorNote: 'Gemini API key is not configured.',
    };
  }

  const maxAttempts = 2;
  let lastErrMsg = 'Image analysis unavailable.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await runWithTimeout(
        client.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBuffer.toString('base64'),
                },
              },
              {
                text:
                  'Extract structured physical attributes of the lost/found personal object in this image. ' +
                  'Do NOT perform facial recognition, do NOT identify any people, and do NOT transcribe personal ID numbers, bank numbers, or full names.',
              },
            ],
          },
          config: {
            systemInstruction:
              'You analyze physical lost-and-found objects for campus inventory matching. Never identify individuals or extract sensitive PII.',
            responseMimeType: 'application/json',
            responseSchema: EXTRACT_SCHEMA,
          },
        }),
        12000
      );

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw) as {
        objectType?: string;
        primaryColors?: string[];
        brandOrModelHints?: string;
        material?: string;
        distinctiveVisualPatterns?: string;
      };

      return {
        analyzed: true,
        objectType: (parsed.objectType || '').slice(0, 120),
        primaryColors: Array.isArray(parsed.primaryColors)
          ? parsed.primaryColors.slice(0, 4).map((c) => String(c).slice(0, 40))
          : [],
        brandOrModelHints: (parsed.brandOrModelHints || 'unknown').slice(0, 120),
        material: (parsed.material || '').slice(0, 100),
        distinctiveVisualPatterns: (parsed.distinctiveVisualPatterns || '').slice(0, 240),
        analyzedAt: new Date(),
      };
    } catch (err) {
      lastErrMsg = err instanceof Error ? err.message : 'Gemini request failed';
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  console.warn('[FINDIT] Optional Gemini image analysis skipped:', lastErrMsg);
  return {
    analyzed: false,
    primaryColors: [],
    errorNote: 'Optional image analysis temporarily unavailable.',
  };
}
