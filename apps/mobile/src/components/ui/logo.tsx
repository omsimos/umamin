import { Image } from "expo-image";
import { useTheme } from "@/theme/theme";

// The website's mark (apps/web/public/umamin-logo.svg), drawn in white and
// tinted to the theme here the way the website masks it over its foreground.
const mark = require("../../../assets/umamin-logo.svg");

/** The Umamin mark. Decorative: label the control or header around it. */
export function UmaminLogo({
  size = 28,
  color,
}: {
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <Image
      source={mark}
      style={{ width: size, height: size }}
      contentFit="contain"
      tintColor={color ?? colors.foreground}
      accessible={false}
    />
  );
}
