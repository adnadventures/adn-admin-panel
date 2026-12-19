import { authorizeAboutPhotoRequest } from '@/lib/package-builder/about-photo-api-auth';
import {
  AboutContactImageError,
  sharedAboutContactImageStore,
} from '@/lib/package-builder/about-contact-images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { response } = await authorizeAboutPhotoRequest(false);
  if (response) return response;

  try {
    const state = await sharedAboutContactImageStore.getState();
    return Response.json(
      { ok: true, state },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    if (error instanceof AboutContactImageError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(
      'About Us shared photos GET failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return Response.json(
      { error: 'Could not load shared About Us photos.' },
      { status: 500 },
    );
  }
}
