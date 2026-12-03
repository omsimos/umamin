import { Stack } from "expo-router";
import { View } from "react-native";
import { UmaminLogo } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

export default function FeedTabLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerTitleStyle: { fontFamily: fonts.semibold },
        headerLargeTitleStyle: { fontFamily: fonts.bold },
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          // The home tab shows the mark, like the website's mobile header.
          // The title stays "Feed" for back buttons and screen readers.
          title: "Feed",
          headerLargeTitle: false,
          headerTitle: () => (
            <View
              accessible
              accessibilityRole="header"
              accessibilityLabel="Feed"
            >
              <UmaminLogo size={30} />
            </View>
          ),
        }}
      />
    </Stack>
  );
}
