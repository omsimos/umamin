import {
  MAX_POST_IMAGES,
  MAX_POST_SOURCE_BYTES,
  type PostImageInput,
  TARGET_IMAGE_BYTES,
  type UploadContentType,
} from "@umamin/contracts/post-images";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { ImagePickerAsset } from "expo-image-picker";
import { useCallback, useRef, useState } from "react";
import { actionError, callAction } from "@/lib/api";
import {
  COMPRESSION_PLAN,
  fitWithin,
  pickBestAttempt,
} from "@/lib/post-images";

export type Attachment = {
  id: string;
  // The picked file, shown as the preview until the upload lands.
  uri: string;
  status: "working" | "ready" | "failed";
  error?: string;
  // Set once uploaded: the staging key createPostAction claims.
  key?: string;
  width: number;
  height: number;
};

type Compressed = {
  uri: string;
  blob: Blob;
  size: number;
  width: number;
  height: number;
  contentType: UploadContentType;
};

type PresignResult = { success: true; uploads: { key: string; url: string }[] };

class UploadError extends Error {}

// Reads a local file into a Blob. This fetch hits the device's own file
// system, not the API.
async function readFile(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  return res.blob();
}

async function encode(
  uri: string,
  width: number,
  height: number,
  quality: number,
  format: SaveFormat,
): Promise<Compressed> {
  const ref = await ImageManipulator.manipulate(uri)
    .resize({ width, height })
    .renderAsync();
  const saved = await ref.saveAsync({ compress: quality, format });
  const blob = await readFile(saved.uri);
  return {
    uri: saved.uri,
    blob,
    size: blob.size,
    width: saved.width,
    height: saved.height,
    contentType: format === SaveFormat.WEBP ? "image/webp" : "image/jpeg",
  };
}

/**
 * Walks the website's compression plan (768px long edge, quality 0.72 then
 * 0.62, then 640px) until the file is under 300 KB. WebP first, JPEG if the
 * device can't encode WebP.
 */
async function compress(asset: ImagePickerAsset): Promise<Compressed> {
  if (asset.fileSize && asset.fileSize > MAX_POST_SOURCE_BYTES) {
    throw new UploadError("This image is over 5 MB. Pick a smaller one.");
  }
  let format = SaveFormat.WEBP;
  const attempts: Compressed[] = [];
  for (const step of COMPRESSION_PLAN) {
    const size = fitWithin(asset.width, asset.height, step.edge);
    let result: Compressed;
    try {
      result = await encode(
        asset.uri,
        size.width,
        size.height,
        step.quality,
        format,
      );
    } catch (err) {
      if (format !== SaveFormat.WEBP) throw err;
      format = SaveFormat.JPEG;
      result = await encode(
        asset.uri,
        size.width,
        size.height,
        step.quality,
        format,
      );
    }
    if (result.size <= TARGET_IMAGE_BYTES) return result;
    attempts.push(result);
  }
  const best = pickBestAttempt(attempts);
  if (!best) throw new UploadError("This image is too large to post.");
  return best;
}

/**
 * Upload goes the website's way: presignPostImagesAction hands out a staging
 * key and a presigned PUT, the bytes go straight to R2, and createPostAction
 * claims the keys. Each image starts uploading the moment it's picked.
 */
async function upload(file: Compressed): Promise<string> {
  const res = await callAction<PresignResult>("presignPostImagesAction", {
    images: [{ contentType: file.contentType, contentLength: file.size }],
  });
  const error = actionError(res);
  if (error) throw new UploadError(error);
  const target = (res as PresignResult).uploads[0];
  if (!target) throw new UploadError("Couldn't upload this image.");

  let put: Response;
  try {
    put = await fetch(target.url, {
      method: "PUT",
      // Must match the presigned signature exactly or R2 answers 403.
      headers: { "Content-Type": file.contentType },
      body: file.blob,
    });
  } catch {
    throw new UploadError("Couldn't upload this image. Check your connection.");
  }
  if (!put.ok) throw new UploadError("Couldn't upload this image.");
  return target.key;
}

export function useImageAttachments() {
  const [items, setItems] = useState<Attachment[]>([]);
  const assets = useRef(new Map<string, ImagePickerAsset>());
  const nextId = useRef(0);

  const update = (id: string, patch: Partial<Attachment>) =>
    setItems((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  const run = useCallback(async (id: string) => {
    const asset = assets.current.get(id);
    if (!asset) return;
    update(id, { status: "working", error: undefined });
    try {
      const file = await compress(asset);
      const key = await upload(file);
      // Removed while uploading: nothing to update; the staging object
      // expires on its own.
      if (!assets.current.has(id)) return;
      update(id, {
        status: "ready",
        key,
        width: file.width,
        height: file.height,
      });
    } catch (err) {
      update(id, {
        status: "failed",
        error:
          err instanceof UploadError
            ? err.message
            : "Couldn't process this image.",
      });
    }
  }, []);

  const add = useCallback(
    (picked: ImagePickerAsset[]) => {
      const room = MAX_POST_IMAGES - assets.current.size;
      const next = picked.slice(0, Math.max(0, room)).map((asset) => {
        nextId.current += 1;
        const id = `img-${nextId.current}`;
        assets.current.set(id, asset);
        return {
          id,
          uri: asset.uri,
          status: "working" as const,
          width: asset.width,
          height: asset.height,
        };
      });
      setItems((prev) => [...prev, ...next]);
      for (const item of next) void run(item.id);
    },
    [run],
  );

  const remove = useCallback((id: string) => {
    assets.current.delete(id);
    setItems((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const ready: PostImageInput[] = items.flatMap((a) =>
    a.status === "ready" && a.key
      ? [{ key: a.key, width: a.width, height: a.height }]
      : [],
  );

  return {
    items,
    add,
    remove,
    retry: (id: string) => void run(id),
    ready,
    counts: {
      ready: ready.length,
      busy: items.filter((a) => a.status === "working").length,
      failed: items.filter((a) => a.status === "failed").length,
    },
  };
}
