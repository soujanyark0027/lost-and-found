import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { HttpError } from '../middleware/errorHandler.ts';

const PRIVATE_UPLOAD_DIR = process.env.VERCEL ? '/tmp/findit-private-uploads' : path.resolve(process.cwd(), 'storage', 'private-uploads');
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export const uploadReportImageMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      cb(new HttpError(400, 'Only JPEG, PNG, and WebP image files are permitted.'));
      return;
    }
    cb(null, true);
  },
});

function detectImageMagicBytes(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function ensurePrivateStorageDir(): Promise<void> {
  await fs.mkdir(PRIVATE_UPLOAD_DIR, { recursive: true });
}

export function resolvePrivateImagePath(reference: string): string {
  // Reject any path separators, traversal sequences, or invalid filenames
  if (!/^[a-f0-9-]{20,80}\.jpg$/i.test(reference)) {
    throw new HttpError(400, 'Invalid private image reference.');
  }
  const resolved = path.resolve(PRIVATE_UPLOAD_DIR, reference);
  if (!resolved.startsWith(PRIVATE_UPLOAD_DIR + path.sep)) {
    throw new HttpError(403, 'Access denied to image path.');
  }
  return resolved;
}

export async function savePrivateImage(file: Express.Multer.File): Promise<{
  reference: string;
  optimizedBuffer: Buffer;
  mimeType: string;
}> {
  const detected = detectImageMagicBytes(file.buffer);
  if (!detected) {
    throw new HttpError(
      400,
      'File signature verification failed. Please upload a genuine JPEG, PNG, or WebP photograph.'
    );
  }

  await ensurePrivateStorageDir();

  // Strip EXIF/GPS metadata and resize/optimize to JPEG using sharp
  const optimizedBuffer = await sharp(file.buffer, { failOn: 'error' })
    .rotate()
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  const reference = `${crypto.randomUUID()}.jpg`;
  const targetPath = resolvePrivateImagePath(reference);
  await fs.writeFile(targetPath, optimizedBuffer, { mode: 0o600 });

  return {
    reference,
    optimizedBuffer,
    mimeType: 'image/jpeg',
  };
}

export async function readPrivateImageBuffer(reference: string): Promise<Buffer> {
  const targetPath = resolvePrivateImagePath(reference);
  try {
    return await fs.readFile(targetPath);
  } catch {
    throw new HttpError(404, 'Private image file could not be found.');
  }
}
