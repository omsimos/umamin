import type { ConfigContext, ExpoConfig } from "expo/config";
import { AndroidConfig, withAndroidStyles } from "expo/config-plugins";

// One bundle id for every build profile. Sign in with Apple checks the token's
// audience against it, and universal links are verified per app id, so a
// separate dev id would need its own server config and its own AASA entry.
const APP_ID = "link.umamin.app";

// The EAS project (owned by the omsimos Expo account) that builds, push
// credentials and store submissions belong to. Not a secret.
const EAS_PROJECT_ID = "80115da2-1c50-4a11-aabb-3d49ec5ca856";

// Hosts whose links open the app. www.umamin.app is production, and
// www.umamin.link stays so links shared before the move still open the app.
// Dev builds and previews also claim staging so links shared from there open
// the app. Every host must answer /.well-known/assetlinks.json directly.
// Not a bare domain: each answers /.well-known with a redirect to www,
// which fails link verification, and on Android 11 and older one failing
// host turns off verified links for every host in the filter.
const LINK_HOSTS = ["www.umamin.app", "www.umamin.link", "dev.umamin.link"];

// Web paths the app has screens for. /chat stays on the web: the app doesn't
// include Umamin Chat.
const LINK_PATH_PREFIXES = [
  "/to/",
  "/user/",
  "/post/",
  "/inbox",
  "/groups",
  "/notifications",
  "/leaderboard",
];

// Firebase's config for Android push (FCM), which Expo's push service sends
// through. EAS builds get its path from the GOOGLE_SERVICES_JSON file
// variable, so the file stays out of the repo. A local build can set the
// variable to ./google-services.json. Without it the build still works, and
// Android gets no push token.
const GOOGLE_SERVICES_FILE = process.env.GOOGLE_SERVICES_JSON || undefined;

// Android's system dialogs (Alert.alert) color their buttons with the theme's
// colorAccent. The generated theme leaves it unset, so they fall back to
// AppCompat's teal.
function withBrandAccent(config: ExpoConfig): ExpoConfig {
  return withAndroidStyles(config, (mod) => {
    mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "colorAccent",
      value: "#ff00a9",
    });
    return mod;
  });
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const googleIosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;

  return withBrandAccent({
    ...config,
    name: "Umamin",
    slug: "umamin",
    owner: "omsimos",
    scheme: "umamin",
    // The version name people see. The earlier app on the Play listing
    // shipped 2.0.0 (version code 2), so this app starts above it.
    version: "3.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    ios: {
      bundleIdentifier: APP_ID,
      supportsTablet: false,
      usesAppleSignIn: true,
      associatedDomains: LINK_HOSTS.map((host) => `applinks:${host}`),
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: APP_ID,
      googleServicesFile: GOOGLE_SERVICES_FILE,
      adaptiveIcon: {
        backgroundColor: "#111113",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: true,
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: LINK_HOSTS.flatMap((host) =>
            LINK_PATH_PREFIXES.map((pathPrefix) => ({
              scheme: "https",
              host,
              pathPrefix,
            })),
          ),
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    plugins: [
      "expo-router",
      "expo-font",
      "expo-secure-store",
      "expo-image",
      "expo-web-browser",
      "expo-sharing",
      "expo-apple-authentication",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          imageWidth: 160,
          backgroundColor: "#111113",
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: "#ff00a9",
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission:
            "Umamin uses your photos when you pick a profile picture, a banner or an image for a post.",
          cameraPermission:
            "Umamin uses the camera when you take a profile picture or a photo for a post.",
          microphonePermission: false,
        },
      ],
      googleIosUrlScheme
        ? [
            "@react-native-google-signin/google-signin",
            { iosUrlScheme: googleIosUrlScheme },
          ]
        : "@react-native-google-signin/google-signin",
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      eas: { projectId: EAS_PROJECT_ID },
    },
  });
};
