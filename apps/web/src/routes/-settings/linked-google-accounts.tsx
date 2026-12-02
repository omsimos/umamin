import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@umamin/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@umamin/ui/components/alert-dialog";
import { Avatar, AvatarImage } from "@umamin/ui/components/avatar";
import { Button } from "@umamin/ui/components/button";
import { Card, CardHeader } from "@umamin/ui/components/card";
import { Label } from "@umamin/ui/components/label";
import { useState } from "react";
import { toast } from "sonner";
import { BlobatarFallback } from "@/components/blobatar-fallback";
import { TimeAgoVerbose } from "@/components/time-ago-verbose";
import { actionError } from "@/lib/api";
import { ExpectedError } from "@/lib/expected-error";
import { queryKeys } from "@/lib/query";
import type { LinkedAccount, UserWithAccount } from "@/lib/types";
import { unlinkGoogleAccountAction } from "./actions";

// Accounts linked in the app can be Apple ones too (Sign in with Apple is
// app-only), so every label names the account's own provider.
function providerName(account: LinkedAccount) {
  return account.providerId === "apple" ? "Apple" : "Google";
}

// Apple sends no email when the person chose not to share one, and the row
// stores an empty string.
function accountLabel(account: LinkedAccount) {
  return account.email || `${providerName(account)} account`;
}

export function LinkedGoogleAccounts({ user }: { user: UserWithAccount }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<LinkedAccount | null>(null);

  const unlink = useMutation({
    mutationFn: async (account: LinkedAccount) => {
      const res = await unlinkGoogleAccountAction({ linkId: account.linkId });
      const err = actionError(res);
      if (err) throw new ExpectedError(err);
    },
    onSuccess: (_, account) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.currentUser() });
      toast.success(`${providerName(account)} account disconnected.`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (user.accounts.length === 0) {
    return (
      <Alert>
        <AlertTitle>Link Account</AlertTitle>
        <AlertDescription>
          <span>
            To prevent account loss, you may connect your account with Google.
            You can still login with your credentials.
          </span>
          <Button variant="secondary" asChild className="mt-6">
            {/* Server GET (Worker OAuth start), not a client route — a plain
                anchor does a full navigation. */}
            <a href="/auth/google?intent=link" className="w-full">
              Connect with Google
            </a>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const several = user.accounts.length > 1;
  // Someone who signed up with Apple in the app can still add Google here;
  // the server allows one account per provider.
  const hasGoogle = user.accounts.some((a) => a.providerId === "google");

  return (
    <section>
      <Label>
        {several
          ? "Connected accounts"
          : `${providerName(user.accounts[0] as LinkedAccount)} account`}
      </Label>

      {several && (
        <p className="mt-2 text-sm text-muted-foreground">
          More than one account can sign in to this profile. Disconnect any you
          don't recognize.
        </p>
      )}

      <div className="mt-2 space-y-2">
        {user.accounts.map((account) => (
          <Card key={account.linkId}>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <Avatar className="h-16 w-16 shrink-0">
                  <AvatarImage
                    className="rounded-full"
                    src={account.picture ?? ""}
                    alt="Profile Picture"
                  />
                  <BlobatarFallback seed={user.id} />
                </Avatar>

                <div className="min-w-0 text-sm">
                  <p className="break-all">{accountLabel(account)}</p>
                  {several && (
                    <p className="text-muted-foreground">
                      {providerName(account)}
                    </p>
                  )}

                  <p className="text-muted-foreground">
                    Linked <TimeAgoVerbose date={account.createdAt} />
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start sm:self-auto"
                aria-label={
                  several ? `Disconnect ${accountLabel(account)}` : undefined
                }
                onClick={() => setPending(account)}
              >
                Disconnect
              </Button>
            </CardHeader>
          </Card>
        ))}
      </div>

      {!hasGoogle && (
        <Button variant="secondary" asChild className="mt-4">
          {/* Server GET (Worker OAuth start), not a client route. */}
          <a href="/auth/google?intent=link">Connect with Google</a>
        </Button>
      )}

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {`Disconnect this ${pending ? providerName(pending) : "Google"} account?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {`You won't be able to sign in with ${pending ? pending.email || `your ${providerName(pending)} account` : "it"} anymore, and your other devices will be signed out.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                disabled={unlink.isPending}
                variant="destructive"
                onClick={() => {
                  if (pending) unlink.mutate(pending);
                }}
              >
                Disconnect
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
