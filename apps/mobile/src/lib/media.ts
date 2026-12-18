import { ImagePickerAsset, launchCameraAsync, launchImageLibraryAsync, MediaTypeOptions, PermissionResponse, requestCameraPermissionsAsync, requestMediaLibraryPermissionsAsync } from "expo-image-picker";
import { supabase } from "./supabase";
import { STORAGE_BUCKETS, ALLOWED_IMAGE_TYPES, MAX_UPLOAD_IMAGE_MB, webBaseUrl } from "@breedhub/shared";

/**
 * Mobile media pipeline — camera capture and library selection with uploads
 * into the SAME storage buckets the website uses (dog-media, listing-media,
 * posts, avatars). Every interface thus shares one media repository and one
 * canonical URL per asset; nothing is stored device-side.
 *
 * Upload path: POST /api/uploads/policy on the web app returns a signed
 * upload URL scoped to `${userId}/${ts}-${filename}`; the client then uploads
 * the bytes directly to Supabase Storage. The bucket-level RLS only allows
 * authenticated users to write inside their own folder prefix, and the web
 * route re-validates identity from the cookie or Bearer token.
 */

export type UploadedMedia = {
  bucket: string;
  path: string;
  /** Long-lived public-style URL usable in <Image source={{uri}}> */
  url: string;
  contentType: string;
  sizeBytes: number;
};

export type MediaPick = {
  uri: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
};

const IMAGE_TYPES: readonly string[] = ALLOWED_IMAGE_TYPES;

function webAppUrl(): string {
  return webBaseUrl();
}

/** Public URL for an object we just uploaded. */
function publicUrl(bucket: string, path: string): string {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl ?? "";
}

/** Ask for the permissions a given source needs; explain denials via result. */
export async function ensureMediaPermissions(source: "camera" | "library"): Promise<{ ok: boolean; message?: string }> {
  let res: PermissionResponse | null = null;
  if (source === "camera") {
    res = await requestCameraPermissionsAsync();
  } else {
    res = await requestMediaLibraryPermissionsAsync();
  }
  if (res.granted) return { ok: true };
  if (res.canAskAgain) {
    return { ok: false, message: "Permission was declined. Enable it in Settings to continue." };
  }
  return { ok: false, message: `Camera roll/camera access is blocked for BreedHub. Enable it in your device Settings.` };
}

function assetToPick(asset: ImagePickerAsset): MediaPick {
  const mime = asset.mimeType && IMAGE_TYPES.includes(asset.mimeType) ? asset.mimeType : "image/jpeg";
  return {
    uri: asset.uri,
    mimeType: mime,
    sizeBytes: asset.fileSize ?? 0,
    width: asset.width ?? null,
    height: asset.height ?? null,
  };
}

/** Launch the device camera and return a photo, or null if cancelled. */
export async function capturePhoto(): Promise<MediaPick | null> {
  const perm = await ensureMediaPermissions("camera");
  if (!perm.ok) throw new Error(perm.message ?? "Camera permission required");
  const result = await launchCameraAsync({
    mediaTypes: MediaTypeOptions.Images,
    quality: 0.85,
    allowsEditing: true,
    aspect: [4, 3],
  });
  if (result.canceled || !result.assets?.length) return null;
  return assetToPick(result.assets[0]);
}

/** Pick an existing photo from the library (single select). */
export async function pickPhoto(): Promise<MediaPick | null> {
  const perm = await ensureMediaPermissions("library");
  if (!perm.ok) throw new Error(perm.message ?? "Photo library permission required");
  const result = await launchImageLibraryAsync({
    mediaTypes: MediaTypeOptions.Images,
    quality: 0.85,
    allowsMultipleSelection: false,
    selectionLimit: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  return assetToPick(result.assets[0]);
}

/** Pick several photos from the library (used for listing galleries). */
export async function pickPhotos(max = 6): Promise<MediaPick[]> {
  const perm = await ensureMediaPermissions("library");
  if (!perm.ok) throw new Error(perm.message ?? "Photo library permission required");
  const result = await launchImageLibraryAsync({
    mediaTypes: MediaTypeOptions.Images,
    quality: 0.85,
    allowsMultipleSelection: true,
    selectionLimit: max,
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.map(assetToPick);
}

/** Read a picked asset into bytes for upload (works with content:// URIs). */
async function readBytes(pick: MediaPick): Promise<Uint8Array> {
  const res = await fetch(pick.uri);
  const blob = await res.blob();
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Upload one photo to a BreedHub bucket via the shared signed-URL policy
 * endpoint. Returns the canonical URL that the website and every other app
 * will read.
 */
export async function uploadPhoto(bucket: keyof typeof STORAGE_BUCKETS | string, pick: MediaPick): Promise<UploadedMedia> {
  const sizeMb = pick.sizeBytes / (1024 * 1024);
  if (sizeMb > MAX_UPLOAD_IMAGE_MB) {
    throw new Error(`Image is ${sizeMb.toFixed(1)} MB — the limit is ${MAX_UPLOAD_IMAGE_MB} MB.`);
  }

  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new Error("Sign in to upload media.");

  // 1) Ask the shared policy endpoint (validates identity + bucket + type).
  const filename = `photo-${Date.now()}.${pick.mimeType === "image/png" ? "png" : pick.mimeType === "image/webp" ? "webp" : "jpg"}`;
  const policyRes = await fetch(`${webAppUrl()}/api/uploads/policy`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      bucket,
      filename,
      contentType: pick.mimeType,
    }),
  });
  if (!policyRes.ok) {
    const err = (await policyRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? "Upload permission denied.");
  }
  const policy = (await policyRes.json()) as { bucket: string; path: string; signedUrl: string; token: string };

  // 2) Upload the bytes directly to Storage with the signed URL.
  const bytes = await readBytes(pick);
  const uploadRes = await fetch(policy.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": pick.mimeType, "x-upsert": "false" },
    body: bytes.buffer as ArrayBuffer,
  });
  if (!uploadRes.ok) {
    throw new Error(`Upload failed (${uploadRes.status}). Try again.`);
  }

  return {
    bucket: policy.bucket,
    path: policy.path,
    url: publicUrl(policy.bucket, policy.path),
    contentType: pick.mimeType,
    sizeBytes: pick.sizeBytes,
  };
}

/** Convenience: capture or pick, then upload, returning the canonical URL. */
export async function captureAndUpload(bucket: string, source: "camera" | "library" = "camera"): Promise<string | null> {
  const pick = source === "camera" ? await capturePhoto() : await pickPhoto();
  if (!pick) return null;
  const uploaded = await uploadPhoto(bucket, pick);
  return uploaded.url;
}
