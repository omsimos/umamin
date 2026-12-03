import type { UploadContentType } from "@umamin/contracts/post-images";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { actionError, callAction } from "./api";
import {
  type CropRect,
  cropToAspect,
  fitWithin,
  IMAGE_PRESETS,
  isWholeImage,
  pickBestAttempt,
  type ProfileImageKind,
} from "./image-plan";

export type PickedImage = { uri: string; width: number; height: number };

/** Thrown with a message meant for a toast. */
export class ProfileMediaError extends Error {}

/**
 * Whether the picker's own crop step can return the shape this image needs.
 * Android crops to any aspect; iOS only crops squares, so an iOS banner gets
 * the app's own crop screen instead.
 */
export function pickerCrops(kind: ProfileImageKind) {
  return kind === "avatar" || Platform.OS === "android";
}

export async function pickProfileImage(
  kind: ProfileImageKind,
): Promise<PickedImage | null> {
  const preset = IMAGE_PRESETS[kind];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: pickerCrops(kind),
    aspect: [preset.aspect, 1],
    shape: kind === "avatar" ? "oval" : "rectangle",
    quality: 1,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  if (asset.mimeType === "image/gif") {
    throw new ProfileMediaError("GIFs aren't supported.");
  }
  return { uri: asset.uri, width: asset.width, height: asset.height };
}

type Encoded = { uri: string; blob: Blob; size: number };

/**
 * Crops to the profile shape, then walks the website's size plan until the
 * JPEG lands under the byte target. Re-encoding also drops EXIF data such as
 * the photo's location.
 */
export async function encodeProfileImage(
  image: PickedImage,
  kind: ProfileImageKind,
  crop?: CropRect,
): Promise<Encoded> {
  const preset = IMAGE_PRESETS[kind];
  const rect = crop ?? cropToAspect(image.width, image.height, preset.aspect);
  const attempts: Encoded[] = [];

  try {
    for (const step of preset.plan) {
      const size = fitWithin(rect.width, rect.height, step.edge);
      const context = ImageManipulator.manipulate(image.uri);
      if (!isWholeImage(rect, image.width, image.height)) context.crop(rect);
      context.resize(size);
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({
        compress: step.quality,
        format: SaveFormat.JPEG,
      });
      const blob = await (await fetch(saved.uri)).blob();
      attempts.push({ uri: saved.uri, blob, size: blob.size });
      if (blob.size <= preset.targetBytes) break;
    }
  } catch {
    throw new ProfileMediaError(
      "Couldn't read this image. Try a JPG, PNG or HEIC photo.",
    );
  }

  const best = pickBestAttempt(attempts, preset.targetBytes, preset.maxBytes);
  if (!best) throw new ProfileMediaError("This image is too large.");
  return best;
}

const CONTENT_TYPE: UploadContentType = "image/jpeg";

/**
 * Presigns a staging upload, PUTs the bytes to storage, then asks the server
 * to apply it. Returns the new public image URL.
 */
export async function uploadProfileImage(
  kind: ProfileImageKind,
  encoded: Encoded,
): Promise<string | null> {
  const presign = await callAction<{ success: true; key: string; url: string }>(
    kind === "avatar"
      ? "presignAvatarUploadAction"
      : "presignBannerUploadAction",
    { contentType: CONTENT_TYPE, contentLength: encoded.size },
  );
  const presignError = actionError(presign);
  if (presignError || !("key" in presign)) {
    throw new ProfileMediaError(presignError ?? "Upload failed. Try again.");
  }

  // Straight to storage through the presigned URL, not the API, so this is
  // the one fetch outside lib/api.ts.
  let put: Response;
  try {
    put = await fetch(presign.url, {
      method: "PUT",
      headers: { "Content-Type": CONTENT_TYPE },
      body: encoded.blob,
    });
  } catch {
    throw new ProfileMediaError("Upload failed. Check your connection.");
  }
  if (!put.ok) throw new ProfileMediaError("Upload failed. Try again.");

  if (kind === "avatar") {
    const res = await callAction<{ success: true; imageUrl: string }>(
      "updateProfilePhotoAction",
      { key: presign.key },
    );
    const error = actionError(res);
    if (error || !("imageUrl" in res)) {
      throw new ProfileMediaError(error ?? "Couldn't update photo.");
    }
    return res.imageUrl;
  }
  const res = await callAction<{ success: true; bannerImageUrl: string }>(
    "updateProfileBannerAction",
    { key: presign.key },
  );
  const error = actionError(res);
  if (error || !("bannerImageUrl" in res)) {
    throw new ProfileMediaError(error ?? "Couldn't update banner.");
  }
  return res.bannerImageUrl;
}
