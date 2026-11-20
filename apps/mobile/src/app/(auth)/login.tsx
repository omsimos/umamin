import { router } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import type { TextInput } from "react-native";
import { StyleSheet, View } from "react-native";
import { FormScreen, SuspendedNotice } from "@/components/auth/form-screen";
import { SocialButtons } from "@/components/auth/social-buttons";
import { Button, Text, TextField } from "@/components/ui";
import { isActionError, postJson } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { describeAuthFailure, readNativeSession } from "@/lib/native-auth";
import { useAuth } from "@/providers/auth";
import { space } from "@/theme/tokens";

export default function LoginScreen() {
  const { signIn } = useAuth();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suspended, setSuspended] = useState<string | null>(null);

  const submit = async () => {
    if (pending) return;
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setPending(true);
    setError(null);
    setSuspended(null);
    const res = await postJson("/api/auth/native/login", {
      username: username.trim().toLowerCase(),
      password,
    });
    const session = isActionError(res) ? null : readNativeSession(res);
    if (session) {
      await signIn(session);
      return;
    }
    setPending(false);
    haptics.error();
    const failure = describeAuthFailure(
      isActionError(res) ? res : { error: "Incorrect username or password" },
    );
    if (failure.suspended) setSuspended(failure.message);
    else setError(failure.message);
  };

  return (
    <FormScreen>
      <View style={styles.intro}>
        <Text variant="title">Welcome back</Text>
        <Text variant="small" tone="muted">
          Log in with your Umamin username.
        </Text>
      </View>

      {suspended ? <SuspendedNotice message={suspended} /> : null}

      <TextField
        label="Username"
        placeholder="umamin"
        value={username}
        onChangeText={(v) => {
          setUsername(v.toLowerCase());
          setError(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        maxLength={20}
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!pending}
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setError(null);
        }}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        editable={!pending}
        error={error ?? undefined}
      />

      <Button
        title="Log in"
        size="lg"
        fullWidth
        loading={pending}
        onPress={() => void submit()}
      />

      <SocialButtons divider intent="login" disabled={pending} />

      <Text variant="small" tone="muted" style={styles.switch}>
        Don't have an account?{" "}
        <Text
          variant="small"
          tone="primary"
          accessibilityRole="link"
          onPress={() => router.replace("/register")}
        >
          Create one
        </Text>
      </Text>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space.xs, marginBottom: space.sm },
  switch: { textAlign: "center", marginTop: space.sm },
});
