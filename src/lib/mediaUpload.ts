import { PlatformPublicConfig } from './types';

export interface CloudinarySettings {
  cloudName: string;
  uploadPreset: string;
  configured: boolean;
}

export function getCloudinarySettings(platformConfig?: PlatformPublicConfig): CloudinarySettings {
  const envCloud = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const envPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  const cloudName = (platformConfig?.cloudinaryCloudName || '').trim() || envCloud;
  const uploadPreset = (platformConfig?.cloudinaryUploadPreset || '').trim() || envPreset;
  return {
    cloudName,
    uploadPreset,
    configured: Boolean(cloudName && uploadPreset),
  };
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function uploadToCloudinary(
  file: File,
  kind: 'video' | 'image',
  settings: CloudinarySettings,
  onProgress?: (pct: number) => void
): Promise<{ secureUrl: string; publicId: string; durationSec?: number }> {
  if (!settings.configured) {
    return Promise.reject(
      new Error(
        'Cloudinary belum diatur. Buka Panel Admin → Penyimpanan Media Gratis (Cloudinary), atau gunakan tab Link URL.'
      )
    );
  }

  return new Promise((resolve, reject) => {
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      settings.cloudName
    )}/${kind}/upload`;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', settings.uploadPreset);
    formData.append('folder', kind === 'video' ? 'draeverse/shorts' : 'draeverse/media');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          secure_url?: string;
          public_id?: string;
          duration?: number;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            secureUrl: data.secure_url,
            publicId: data.public_id || '',
            durationSec: typeof data.duration === 'number' ? Math.round(data.duration) : undefined,
          });
        } else {
          reject(
            new Error(
              data.error?.message ||
                'Gagal mengunggah ke Cloudinary. Pastikan Upload Preset berstatus "Unsigned".'
            )
          );
        }
      } catch {
        reject(new Error('Respons Cloudinary tidak dapat dibaca.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Koneksi ke Cloudinary gagal. Periksa internet dan Cloud Name.'));
    };

    xhr.send(formData);
  });
}
