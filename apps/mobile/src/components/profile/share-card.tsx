import {
  type ProfileCardUser,
  profileCardModel,
} from "@umamin/contracts/share-card";
import { Image } from "expo-image";
import type { ComponentRef, Ref } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "@/theme/tokens";

// The story card's own palette, the same constants as the website's canvas
// painter (apps/web lib/share-card/profile-card.ts). It's a brand image, so it
// looks the same in light and dark mode.
const BG = "#0a090c";
const FG = "#f7f7f9";
const PRIMARY = "#ec0e8c";
const MUTED = "#9b9aa6";
const BORDER = "rgba(255,255,255,0.12)";

// Every number below is in the website's 1080×1920 canvas units, scaled by
// `width / 1080`, so the saved PNG matches the website's card.
export const CARD_W = 1080;
export const CARD_H = 1920;
const PAD = 92;

const logo = require("../../../assets/icon.png");

/**
 * The story-size profile card. Rendered at `width` points wide and captured
 * with react-native-view-shot at 1080×1920. Call `onImageSettled` for each
 * remote image, so the screen can wait for them before capturing.
 */
export function ProfileShareCard({
  user,
  width,
  ref,
  onImageSettled,
}: {
  user: ProfileCardUser;
  width: number;
  ref?: Ref<ComponentRef<typeof View>>;
  onImageSettled?: () => void;
}) {
  const model = profileCardModel(user);
  const s = width / CARD_W;
  const u = (n: number) => n * s;
  const avatarR = 104;
  const panelW = CARD_W - PAD * 2;

  return (
    <View
      ref={ref}
      collapsable={false}
      accessibilityRole="image"
      accessibilityLabel={`Your profile card: ${model.name}, ${model.handle}. ${model.question}`}
      style={{
        width,
        height: u(CARD_H),
        backgroundColor: BG,
        overflow: "hidden",
      }}
    >
      {/* Soft magenta glows in two corners, stacked rings in place of the
          canvas radial gradients. */}
      <Glow cx={u(907)} cy={u(-154)} r={u(1100)} alpha={0.1} />
      <Glow cx={u(-130)} cy={u(2112)} r={u(900)} alpha={0.06} />

      <View style={{ position: "absolute", left: u(PAD), top: u(170) }}>
        <View
          style={{
            height: u(60),
            borderRadius: u(30),
            paddingHorizontal: u(32),
            justifyContent: "center",
            borderWidth: Math.max(1, u(2)),
            borderColor: "rgba(236,14,140,0.5)",
            backgroundColor: "rgba(236,14,140,0.12)",
          }}
        >
          <Text
            allowFontScaling={false}
            style={{
              color: PRIMARY,
              fontFamily: fonts.semibold,
              fontSize: u(26),
              letterSpacing: u(5),
            }}
          >
            ✦ ANONYMOUS MESSAGES
          </Text>
        </View>
      </View>

      <View
        style={{
          position: "absolute",
          left: u(PAD),
          top: u(310),
          width: u(panelW),
          height: u(panelW / 3),
          borderRadius: u(32),
          overflow: "hidden",
          borderWidth: Math.max(1, u(2)),
          borderColor: BORDER,
          backgroundColor: "rgba(236,14,140,0.16)",
        }}
      >
        {user.bannerImageUrl ? (
          <>
            <Image
              source={{ uri: user.bannerImageUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onLoad={onImageSettled}
              onError={onImageSettled}
            />
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "rgba(10,9,12,0.18)" },
              ]}
            />
          </>
        ) : null}
      </View>

      <View
        style={{
          position: "absolute",
          left: u(PAD + 36 - 12),
          top: u(310 + panelW / 3 - avatarR - 12),
          width: u((avatarR + 12) * 2),
          height: u((avatarR + 12) * 2),
          borderRadius: u(avatarR + 12),
          backgroundColor: BG,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: u(avatarR * 2),
            height: u(avatarR * 2),
            borderRadius: u(avatarR),
            overflow: "hidden",
            backgroundColor: "rgba(236,14,140,0.25)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {user.imageUrl ? (
            <Image
              source={{ uri: user.imageUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onLoad={onImageSettled}
              onError={onImageSettled}
            />
          ) : (
            <Text
              allowFontScaling={false}
              style={{ color: FG, fontFamily: fonts.bold, fontSize: u(84) }}
            >
              {model.initials}
            </Text>
          )}
        </View>
      </View>

      <View
        style={{
          position: "absolute",
          left: u(PAD),
          right: u(PAD),
          top: u(310 + panelW / 3 + avatarR + 30),
          bottom: u(260),
        }}
      >
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            color: FG,
            fontFamily: fonts.display,
            fontSize: u(80),
            lineHeight: u(96),
          }}
        >
          {model.name}
        </Text>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            color: PRIMARY,
            fontFamily: fonts.semibold,
            fontSize: u(42),
            lineHeight: u(54),
          }}
        >
          {model.handle}
        </Text>
        {model.bio ? (
          <Text
            allowFontScaling={false}
            numberOfLines={2}
            style={{
              color: MUTED,
              fontFamily: fonts.regular,
              fontSize: u(36),
              lineHeight: u(56),
              marginTop: u(8),
            }}
          >
            {model.bio}
          </Text>
        ) : null}
        {model.followers ? (
          <Text
            allowFontScaling={false}
            style={{
              color: MUTED,
              fontFamily: fonts.medium,
              fontSize: u(32),
              lineHeight: u(56),
            }}
          >
            {model.followers}
          </Text>
        ) : null}

        <View style={{ marginTop: u(40) }}>
          <Text
            allowFontScaling={false}
            style={{
              color: PRIMARY,
              fontFamily: fonts.display,
              fontSize: u(150),
              lineHeight: u(130),
              height: u(96),
            }}
          >
            “
          </Text>
          <Text
            allowFontScaling={false}
            numberOfLines={3}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{
              color: FG,
              fontFamily: fonts.display,
              fontSize: u(56),
              lineHeight: u(72),
            }}
          >
            {model.question}
          </Text>
          <Text
            allowFontScaling={false}
            style={{
              color: MUTED,
              fontFamily: fonts.regular,
              fontSize: u(36),
              lineHeight: u(48),
              marginTop: u(28),
            }}
          >
            say anything. I'll never know it was you.
          </Text>
        </View>
      </View>

      <View
        style={{
          position: "absolute",
          left: u(PAD),
          top: u(CARD_H - 180 - 50),
          flexDirection: "row",
          alignItems: "center",
          gap: u(24),
        }}
      >
        <Image
          source={logo}
          style={{ width: u(62), height: u(62), borderRadius: u(14) }}
        />
        <Text
          allowFontScaling={false}
          style={{ color: FG, fontFamily: fonts.display, fontSize: u(48) }}
        >
          umamin.link <Text style={{ color: PRIMARY }}>→</Text>
        </Text>
      </View>
    </View>
  );
}

function Glow({
  cx,
  cy,
  r,
  alpha,
}: {
  cx: number;
  cy: number;
  r: number;
  alpha: number;
}) {
  // Each ring adds a little magenta, so the middle is brightest.
  return (
    <>
      {[1, 0.75, 0.5, 0.3].map((f) => (
        <View
          key={f}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: cx - r * f,
            top: cy - r * f,
            width: r * f * 2,
            height: r * f * 2,
            borderRadius: r * f,
            backgroundColor: `rgba(236,14,140,${alpha})`,
          }}
        />
      ))}
    </>
  );
}
