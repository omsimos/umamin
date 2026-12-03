import { passwordFormSchema } from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import type { TextInput } from "react-native";
import { FormScreen } from "@/components/auth/form-screen";
import {
  Button,
  ErrorState,
  LoadingState,
  Text,
  TextField,
  useToast,
} from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { fieldErrors, readNativeSession } from "@/lib/native-auth";
import { useAuth, useMe } from "@/providers/auth";

type Field = "currentPassword" | "newPassword" | "confirmPassword";

export default function PasswordScreen() {
  const { user, isLoading, refetch } = useMe();
  const { signIn, signOut } = useAuth();
  const toast = useToast();
  const newRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [values, setValues] = useState<Record<Field, string>>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [pending, setPending] = useState(false);

  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;
  const hasPassword = user.hasPassword;

  const set = (field: Field, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const submit = async () => {
    if (pending) return;
    const parsed = passwordFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors<Field>(parsed.error.issues));
      haptics.error();
      return;
    }
    if (hasPassword && !values.currentPassword) {
      setErrors({ currentPassword: "Current password is required" });
      haptics.error();
      return;
    }
    setErrors({});
    setPending(true);
    const res = await callAction("updatePasswordAction", parsed.data);
    const error = actionError(res);
    if (error) {
      setPending(false);
      haptics.error();
      // The fields passed the shared schema, so a server error is about the
      // current password or a limit, shown under the first field.
      setErrors(
        hasPassword ? { currentPassword: error } : { newPassword: error },
      );
      return;
    }

    // A password change signs out every session, this one included, and
    // answers with a new token for this device.
    const session = readNativeSession(res);
    haptics.success();
    if (session) {
      await signIn(session);
      toast.show(
        hasPassword ? "Password updated." : "Password set.",
        "success",
      );
      router.back();
      return;
    }
    toast.show("Password updated. Log in again with your new password.");
    await signOut();
  };

  return (
    <>
      <Stack.Screen
        options={{ title: hasPassword ? "Change password" : "Set a password" }}
      />
      <FormScreen>
        <Text variant="small" tone="muted">
          {hasPassword
            ? "Your other devices will be signed out."
            : "Add a password so you can also log in with your username."}
        </Text>
        {hasPassword ? (
          <TextField
            label="Current password"
            value={values.currentPassword}
            onChangeText={(v) => set("currentPassword", v)}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="next"
            onSubmitEditing={() => newRef.current?.focus()}
            error={errors.currentPassword}
            editable={!pending}
          />
        ) : null}
        <TextField
          ref={newRef}
          label="New password"
          value={values.newPassword}
          onChangeText={(v) => set("newPassword", v)}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          passwordRules="minlength: 10; maxlength: 128;"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
          error={errors.newPassword}
          hint="At least 10 characters."
          editable={!pending}
        />
        <TextField
          ref={confirmRef}
          label="Confirm new password"
          value={values.confirmPassword}
          onChangeText={(v) => set("confirmPassword", v)}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          error={errors.confirmPassword}
          editable={!pending}
        />
        <Button
          title={hasPassword ? "Update password" : "Set password"}
          loading={pending}
          fullWidth
          onPress={() => void submit()}
        />
      </FormScreen>
    </>
  );
}
