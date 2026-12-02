import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  CONTENT_REPORT_REASON_LABELS,
  type ContentReportItem,
  type ContentReportsPage,
} from "@umamin/contracts/report";
import { Badge } from "@umamin/ui/components/badge";
import { Button } from "@umamin/ui/components/button";
import { useState } from "react";
import { toast } from "sonner";
import { BanUserDialog } from "@/components/ban-user-dialog";
import { RefetchErrorAlert } from "@/components/refetch-error-alert";
import { TimeAgo } from "@/components/time-ago";
import { usePendingKeys } from "@/hooks/use-pending-keys";
import { resolveContentReportAction } from "@/lib/actions";
import { ExpectedError } from "@/lib/expected-error";
import { Link } from "@/lib/navigation";
import { getActionError } from "@/lib/utils";

const queryKey = ["moderation", "content-reports"] as const;

async function fetchContentReports(
  cursor: string | null,
): Promise<ContentReportsPage> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`/api/moderation/content-reports?${params}`, {
    credentials: "include",
  });
  const data = (await res.json()) as ContentReportsPage & { error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error ?? "Failed to load reports");
  }
  return data;
}

type Resolution = "dismissed" | "actioned";

const RESOLVE_KEY = ["content-report", "resolve"] as const;

const KIND_LABEL: Record<ContentReportItem["kind"], string> = {
  message: "message",
  post: "post",
  comment: "comment",
  note: "note",
  user: "account",
};

// Where a moderator can see the reported thing live. A message is private to
// its receiver, so it has no page to open.
function targetHref(report: ContentReportItem): string | null {
  switch (report.kind) {
    case "post":
      return `/post/${report.targetId}`;
    case "comment":
      return report.snapshot.postId ? `/post/${report.snapshot.postId}` : null;
    case "note":
      return "/notes";
    case "user":
      return report.snapshot.author ? `/user/${report.snapshot.author}` : null;
    case "message":
      return null;
  }
}

export function ContentReportQueue() {
  const queryClient = useQueryClient();
  const [banTarget, setBanTarget] = useState<ContentReportItem | null>(null);
  const busy = usePendingKeys(
    RESOLVE_KEY,
    ({ report }: { report: ContentReportItem }) => report.id,
  );
  const {
    data,
    isLoading,
    error,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchContentReports(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const resolveMutation = useMutation({
    mutationKey: RESOLVE_KEY,
    mutationFn: async ({
      report,
      resolution,
    }: {
      report: ContentReportItem;
      resolution: Resolution;
    }) => {
      const err = getActionError(
        await resolveContentReportAction({ id: report.id, resolution }),
      );
      if (err) throw new ExpectedError(err);
      return report;
    },
    onSuccess: (report) => {
      queryClient.setQueryData<InfiniteData<ContentReportsPage, string | null>>(
        queryKey,
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              data: page.data.filter((r) => r.id !== report.id),
            })),
          },
      );
    },
    onError: () => toast.error("Couldn't save that. Try again."),
  });

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (error && !data) {
    return (
      <p className="text-sm text-muted-foreground">
        Couldn't load reports. Try again later.
      </p>
    );
  }
  const reports = data?.pages.flatMap((page) => page.data) ?? [];
  if (!reports.length) {
    return <p className="text-sm text-muted-foreground">No open reports.</p>;
  }

  return (
    <>
      {error && (
        <RefetchErrorAlert
          onRetry={() => (isFetchNextPageError ? fetchNextPage() : refetch())}
          retrying={isFetching}
        />
      )}
      <ul className="divide-y rounded-lg border">
        {reports.map((report) => {
          const rowBusy = busy.has(report.id);
          const href = targetHref(report);
          return (
            <li key={report.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="secondary">{KIND_LABEL[report.kind]}</Badge>
                <Badge variant="outline">
                  {CONTENT_REPORT_REASON_LABELS[report.reason]}
                </Badge>
                <span>
                  {report.reporter ? `@${report.reporter.username}` : "deleted"}{" "}
                  reported{" "}
                  {report.reported ? (
                    <Link
                      href={`/user/${report.reported.username}`}
                      className="underline underline-offset-2"
                    >
                      @{report.reported.username}
                    </Link>
                  ) : report.kind === "message" ? (
                    "a sender with no account"
                  ) : (
                    "a deleted account"
                  )}
                </span>
                <TimeAgo date={new Date(report.createdAt)} />
              </div>
              {report.snapshot.context && (
                <p className="line-clamp-3 whitespace-pre-wrap break-words border-l-2 pl-2 text-xs text-muted-foreground">
                  <span className="font-medium">
                    {report.kind === "message" ? "Question: " : "Name: "}
                  </span>
                  {report.snapshot.context}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-sm">
                {report.snapshot.text ?? (
                  <span className="italic text-muted-foreground">
                    {report.kind === "user" ? "No bio" : "Unreadable"}
                  </span>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {href && (
                  <Button asChild size="sm" variant="ghost">
                    <Link href={href}>Open</Link>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={rowBusy}
                  onClick={() =>
                    resolveMutation.mutate({ report, resolution: "dismissed" })
                  }
                >
                  Dismiss
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={rowBusy}
                  onClick={() =>
                    resolveMutation.mutate({ report, resolution: "actioned" })
                  }
                >
                  Mark handled
                </Button>
                {report.reported && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={rowBusy}
                    onClick={() => setBanTarget(report)}
                  >
                    Ban @{report.reported.username}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hasNextPage && (
        <Button
          variant="outline"
          className="w-full"
          disabled={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
      {banTarget?.reported && (
        <BanUserDialog
          username={banTarget.reported.username}
          banned={false}
          open
          onOpenChange={(open) => !open && setBanTarget(null)}
          onSuccess={() =>
            resolveMutation.mutate({
              report: banTarget,
              resolution: "actioned",
            })
          }
        />
      )}
    </>
  );
}
