import { router, Stack } from "expo-router";
import { Button, EmptyState } from "@/components/ui";

// A link to something the app doesn't have a screen for.
export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "" }} />
      <EmptyState
        icon={{ ios: "questionmark.circle", android: "help" }}
        title="Page not found"
        body="This link doesn't open anything in the app."
        action={
          <Button
            title="Go home"
            variant="secondary"
            onPress={() => router.replace("/")}
          />
        }
      />
    </>
  );
}
