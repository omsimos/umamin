import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { FormScreen } from "@/components/auth/form-screen";
import { Button, Text, TextField } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { useGoogleSignOutHook } from "@/lib/social-auth";
import { useAuth } from "@/providers/auth";
import { space } from "@/theme/tokens";

// The exact phrase deleteAccountHandler checks (trimmed, any case).
const PHRASE = "delete my account";

export default function DeleteAccountScreen() {
  const { signOut } = useAuth();
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useGoogleSignOutHook();

  const matches = confirmation.trim().toLowerCase() === PHRASE;

  const destroy = async () => {
    setPending(true);
    setError(null);
    const res = await callAction("deleteAccount", { confirmation });
    const failure = actionError(res);
    if (failure) {
      setPending(false);
      haptics.error();
      setError(failure);
      return;
    }
    // The server already removed every session; this clears the device.
    await signOut();
  };

  const confirm = () => {
    if (!matches || pending) return;
    Alert.alert("Delete your account?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void destroy(),
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Delete account" }} />
      <FormScreen>
        <View style={styles.copy}>
          <Text variant="heading">This permanently deletes your account</Text>
          <Text variant="body" tone="muted">
            Your profile, messages, posts and notes are removed from our servers
            for good. Your username becomes free for anyone to take.
          </Text>
        </View>
        <TextField
          label={`Type "${PHRASE}" to confirm`}
          placeholder={PHRASE}
          value={confirmation}
          onChangeText={(v) => {
            setConfirmation(v);
            if (error) setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          onSubmitEditing={confirm}
          error={error ?? undefined}
          editable={!pending}
        />
        <Button
          title="Delete account"
          variant="destructive"
          fullWidth
          loading={pending}
          disabled={!matches}
          onPress={confirm}
        />
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  copy: { gap: space.sm },
});
