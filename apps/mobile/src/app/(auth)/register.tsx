import { registerSchema } from "@umamin/contracts/schema";
import { router } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import type { TextInput } from "react-native";
import { StyleSheet, View } from "react-native";
import { FormScreen } from "@/components/auth/form-screen";
import { SocialButtons } from "@/components/auth/social-buttons";
import { Button, Text, TextField } from "@/components/ui";
import { isActionError, postJson } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import {
  describeAuthFailure,
  fieldErrors,
  readNativeSession,
} from "@/lib/native-auth";
import { useAuth } from "@/providers/auth";
import { space } from "@/theme/tokens";

type Field = "username" | "password" | "confirmPassword";

export default function RegisterScreen() {
  const { signIn } = useAuth();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [values, setValues] = useState<Record<Field, string>>({
    username: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (field: Field, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    setServerError(null);
  };

  const submit = async () => {
    if (pending) return;
    const parsed = registerSchema.safeParse({
      ...values,
      username: values.username.trim().toLowerCase(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors<Field>(parsed.error.issues));
      haptics.error();
      return;
    }
    setErrors({});
    setServerError(null);
    setPending(true);
    const res = await postJson("/api/auth/native/signup", parsed.data);
    const session = isActionError(res) ? null : readNativeSession(res);
    if (session) {
      await signIn(session);
      return;
    }
    setPending(false);
    haptics.error();
    // A taken name belongs under the username field, not under the last one.
    if (
      isActionError(res) &&
      (res as { code?: unknown }).code === "username_taken"
    ) {
      setErrors({ username: res.error });
      return;
    }
    setServerError(
      describeAuthFailure(
        isActionError(res) ? res : { error: "Couldn't create your account." },
      ).message,
    );
  };

  return (
    <FormScreen>
      <View style={styles.intro}>
        <Text variant="title">Get your anonymous link</Text>
        <Text variant="small" tone="muted">
          Your username becomes your link.
        </Text>
      </View>

      <TextField
        label="Username"
        placeholder="umamin"
        value={values.username}
        onChangeText={(v) => set("username", v.toLowerCase())}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        textContentType="username"
        returnKeyType="next"
        maxLength={20}
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!pending}
        error={errors.username}
        hint={`umamin.link/to/${values.username.trim() || "username"}. You can change it later.`}
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={values.password}
        onChangeText={(v) => set("password", v)}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules="minlength: 10;"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        editable={!pending}
        error={errors.password}
        hint="At least 10 characters."
      />
      <TextField
        ref={confirmRef}
        label="Confirm password"
        value={values.confirmPassword}
        onChangeText={(v) => set("confirmPassword", v)}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        editable={!pending}
        error={errors.confirmPassword ?? serverError ?? undefined}
      />

      <Button
        title="Create account"
        size="lg"
        fullWidth
        loading={pending}
        onPress={() => void submit()}
      />

      <SocialButtons divider intent="register" disabled={pending} />

      <Text variant="small" tone="muted" style={styles.switch}>
        Already have an account?{" "}
        <Text
          variant="small"
          tone="primary"
          accessibilityRole="link"
          onPress={() => router.replace("/login")}
        >
          Log in
        </Text>
      </Text>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space.xs, marginBottom: space.sm },
  switch: { textAlign: "center", marginTop: space.sm },
});
