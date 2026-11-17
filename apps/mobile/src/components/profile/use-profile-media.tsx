import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "react-native";
import { useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import type { CropRect, ProfileImageKind } from "@/lib/image-plan";
import {
  encodeProfileImage,
  type PickedImage,
  ProfileMediaError,
  pickerCrops,
  pickProfileImage,
  uploadProfileImage,
} from "@/lib/profile-media";
import { BannerCropModal } from "./banner-crop";
import { patchMe, patchProfile } from "./queries";

const NOUN: Record<ProfileImageKind, string> = {
  avatar: "Profile photo",
  banner: "Banner",
};

/**
 * Change or remove the profile photo and banner: pick, crop, compress,
 * upload, then patch the cached profile so every screen shows it at once.
 */
export function useProfileMedia(username: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<ProfileImageKind | null>(null);
  const [cropping, setCropping] = useState<PickedImage | null>(null);

  const patch = (kind: ProfileImageKind, url: string | null) => {
    const field = kind === "avatar" ? "imageUrl" : "bannerImageUrl";
    patchMe(queryClient, () => ({ [field]: url }));
    patchProfile(queryClient, username, () => ({ [field]: url }));
  };

  const fail = (err: unknown, fallback: string) => {
    haptics.error();
    toast.show(
      err instanceof ProfileMediaError ? err.message : fallback,
      "error",
    );
  };

  const apply = async (
    kind: ProfileImageKind,
    image: PickedImage,
    crop?: CropRect,
  ) => {
    setBusy(kind);
    try {
      const encoded = await encodeProfileImage(image, kind, crop);
      const url = await uploadProfileImage(kind, encoded);
      patch(kind, url);
      haptics.success();
      toast.show(`${NOUN[kind]} updated.`, "success");
    } catch (err) {
      fail(err, `Couldn't update ${NOUN[kind].toLowerCase()}.`);
    } finally {
      setBusy(null);
    }
  };

  const change = async (kind: ProfileImageKind) => {
    if (busy) return;
    let image: PickedImage | null;
    try {
      image = await pickProfileImage(kind);
    } catch (err) {
      fail(err, "Couldn't open your photos.");
      return;
    }
    if (!image) return;
    if (pickerCrops(kind)) await apply(kind, image);
    else setCropping(image);
  };

  const remove = (kind: ProfileImageKind) => {
    if (busy) return;
    const noun = NOUN[kind].toLowerCase();
    Alert.alert(
      `Remove your ${noun}?`,
      kind === "avatar"
        ? "You'll go back to your default picture."
        : "Your profile will show a plain banner.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setBusy(kind);
            const res = await callAction(
              kind === "avatar"
                ? "removeProfilePhotoAction"
                : "removeProfileBannerAction",
            );
            setBusy(null);
            const error = actionError(res);
            if (error) {
              fail(new ProfileMediaError(error), `Couldn't remove ${noun}.`);
              return;
            }
            patch(kind, null);
            toast.show(`${NOUN[kind]} removed.`, "success");
          },
        },
      ],
    );
  };

  const cropModal = (
    <BannerCropModal
      image={cropping}
      onCancel={() => setCropping(null)}
      onConfirm={(crop) => {
        const image = cropping;
        setCropping(null);
        if (image) void apply("banner", image, crop);
      }}
    />
  );

  return { busy, change, remove, cropModal };
}
