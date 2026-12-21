import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

function resolveCandidateUploadDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.HAFSA_PERSISTENT_UPLOADS_DIR?.trim()) {
    dirs.push(process.env.HAFSA_PERSISTENT_UPLOADS_DIR.trim());
  }
  if (process.env.HAFSA_DB_PATH?.trim()) {
    dirs.push(path.join(path.dirname(process.env.HAFSA_DB_PATH.trim()), 'uploads'));
  }
  dirs.push(path.join(process.cwd(), 'data', 'uploads'));
  dirs.push(path.join(process.cwd(), 'public', 'uploads'));
  return dirs;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const safeName = path.basename(String(filename || '').trim());
  if (!safeName || safeName !== filename || !/^[A-Za-z0-9._-]+$/.test(safeName)) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 });
  }

  const ext = path.extname(safeName).toLowerCase();
  const mime = EXT_TO_MIME[ext];
  if (!mime) {
    return NextResponse.json({ error: 'Unsupported media type' }, { status: 415 });
  }

  for (const dir of resolveCandidateUploadDirs()) {
    const targetPath = path.join(dir, safeName);
    if (fs.existsSync(targetPath)) {
      const buf = fs.readFileSync(targetPath);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  return NextResponse.json({ error: 'Image not found' }, { status: 404 });
}
