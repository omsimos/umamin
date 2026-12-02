import { formatUsername } from "@umamin/contracts/format";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "@/components/post/segmented-control";
import { FollowList } from "@/components/profile/follow-list";
import { type FollowTab, parseFollowTab } from "@/lib/follow-list";
import { space } from "@/theme/tokens";

const TABS = [
  { value: "followers", label: "Followers" },
  { value: "following", label: "Following" },
] as const;

/**
 * A profile's followers and following, opened from the counts on the
 * profile. The website shows these lists to anyone, blocked or not; the
 * server leaves out accounts with a block either way.
 */
export default function FollowsScreen() {
  const params = useLocalSearchParams<{ username: string; tab?: string }>();
  const username = formatUsername(String(params.username ?? ""))
    .trim()
    .toLowerCase();
  const [tab, setTab] = useState<FollowTab>(() => parseFollowTab(params.tab));

  return (
    <>
      <Stack.Screen options={{ title: `@${username}` }} />
      <FollowList
        key={tab}
        username={username}
        tab={tab}
        header={
          <View style={styles.header}>
            <SegmentedControl
              accessibilityLabel={`Connections for @${username}`}
              options={TABS}
              value={tab}
              onChange={setTab}
            />
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg, paddingVertical: space.sm },
});
