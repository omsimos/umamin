import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { LinkedAccount } from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { useAppleAvailable } from "@/components/auth/social-buttons";
import { useActionMenu } from "@/components/post/action-menu";
import { ListRow, ListScreen, ListSection } from "@/components/settings/list";
import { Avatar, ErrorState, LoadingState, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import type { SocialProvider } from "@/lib/native-auth";
import { qk } from "@/lib/query-keys";
import {
  continueWithApple,
  continueWithGoogle,
  googleSignInAvailable,
  useGoogleSignOutHook,
} from "@/lib/social-auth";
import { shortTimeAgo } from "@/lib/time";
import { useMe } from "@/providers/auth";

const PROVIDER_NAME: Record<string, string> = {
  google: "Google",
  apple: "Apple",
};

function providerName(account: LinkedAccount) {
  return PROVIDER_NAME[account.providerId] ?? account.providerId;
}

function linkedLabel(account: LinkedAccount) {
  const provider = providerName(account);
  const ago = shortTimeAgo(account.createdAt);
  return ago && ago !== "just now"
    ? `${provider}, linked ${ago} ago`
    : `${provider}, linked just now`;
}

export default function AccountScreen() {
  const { user, isLoading, refetch } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const apple = useAppleAvailable();
  const [linking, setLinking] = useState<SocialProvider | null>(null);
  const menu = useActionMenu();
  useGoogleSignOutHook();

  const unlink = useMutation({
    mutationFn: async (account: LinkedAccount) => {
      const error = actionError(
        await callAction("unlinkGoogleAccountAction", {
          linkId: account.linkId,
        }),
      );
      if (error) throw new Error(error);
    },
    onSuccess: (_, account) => {
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast.show(`${providerName(account)} account disconnected.`, "success");
    },
    onError: (err) => {
      haptics.error();
      toast.show(err.message || "Couldn't disconnect this account.", "error");
    },
  });

  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;

  const accounts = user.accounts;
  const hasGoogle = accounts.some((a) => a.providerId === "google");
  const hasApple = accounts.some((a) => a.providerId === "apple");

  const connect = async (provider: SocialProvider) => {
    if (linking) return;
    setLinking(provider);
    const result =
      provider === "google"
        ? await continueWithGoogle("link")
        : await continueWithApple("link");
    setLinking(null);
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      haptics.error();
      Alert.alert("Couldn't connect", result.failure.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: qk.me });
    haptics.success();
    toast.show(`${PROVIDER_NAME[provider]} account connected.`, "success");
  };

  const confirmUnlink = (account: LinkedAccount) => {
    Alert.alert(
      `Disconnect this ${providerName(account)} account?`,
      `You won't be able to sign in with ${account.email || "it"} anymore, and your other devices will be signed out.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: () => unlink.mutate(account),
        },
      ],
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: "Account" }} />
      <ListScreen>
        <ListSection
          title="Sign-in methods"
          footer={
            accounts.length === 0
              ? "Connect an account so you don't lose access to this profile. You can still log in with your password."
              : accounts.filter((a) => a.providerId === "google").length > 1
                ? "More than one Google account can sign in to this profile. Disconnect any you don't recognize."
                : undefined
          }
        >
          {accounts.map((account) => (
            <ListRow
              key={account.linkId}
              label={account.email || providerName(account)}
              description={linkedLabel(account)}
              loading={
                unlink.isPending && unlink.variables?.linkId === account.linkId
              }
              accessory={
                <Avatar
                  uri={account.picture || null}
                  name={account.email}
                  size={32}
                />
              }
              onPress={() =>
                menu.show({
                  title: account.email || providerName(account),
                  actions: [
                    {
                      label: "Disconnect",
                      icon: { ios: "link", android: "link_off" },
                      destructive: true,
                      onPress: () => confirmUnlink(account),
                    },
                  ],
                })
              }
            />
          ))}
          {googleSignInAvailable && !hasGoogle ? (
            <ListRow
              label="Connect Google"
              icon={{ ios: "plus.circle", android: "add_circle" }}
              loading={linking === "google"}
              disabled={!!linking}
              onPress={() => void connect("google")}
            />
          ) : null}
          {apple && !hasApple ? (
            <ListRow
              label="Connect Apple"
              icon={{ ios: "apple.logo", android: "add_circle" }}
              loading={linking === "apple"}
              disabled={!!linking}
              onPress={() => void connect("apple")}
            />
          ) : null}
        </ListSection>

        <ListSection
          title="Password"
          footer={
            user.hasPassword
              ? "Changing your password signs out your other devices."
              : "Add a password to have another way to log in."
          }
        >
          <ListRow
            label={user.hasPassword ? "Change password" : "Set a password"}
            icon={{ ios: "lock", android: "lock" }}
            onPress={() => router.push("/settings/password")}
          />
        </ListSection>

        <ListSection>
          <ListRow
            label="Delete account"
            destructive
            icon={{ ios: "trash", android: "delete" }}
            onPress={() => router.push("/settings/delete-account")}
          />
        </ListSection>
      </ListScreen>
      {menu.sheet}
    </>
  );
}
