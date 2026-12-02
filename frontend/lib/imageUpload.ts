export const PROFILE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

const PROFILE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const PROFILE_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export function profileImageValidationError(file: File): string | null {
  if (!file || file.size === 0) return 'Choose a non-empty image file.';
  if (file.size > PROFILE_IMAGE_MAX_BYTES) return 'Images must be 5 MB or smaller.';
  if (!PROFILE_IMAGE_MIMES.has(file.type.toLowerCase())) {
    return 'Choose a JPG, JPEG, PNG or WEBP image.';
  }
  const dot = file.name.lastIndexOf('.');
  const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!PROFILE_IMAGE_EXTENSIONS.has(extension)) return 'Choose a JPG, JPEG, PNG or WEBP image.';
  return null;
}

async function canDecodeImage(file: File): Promise<boolean> {
  if (typeof window === 'undefined') return true;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      return true;
    } catch {
      return false;
    }
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(true);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    image.src = url;
  });
}

/** Client-side UX checks; backend independently validates bytes and file size. */
export async function validateProfileImage(file: File): Promise<string | null> {
  const metadataError = profileImageValidationError(file);
  if (metadataError) return metadataError;
  if (!(await canDecodeImage(file))) return 'The image is invalid or corrupted.';
  return null;
}
