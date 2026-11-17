import { type CoverKind, umaCoverCopy as copyFor } from "@umamin/contracts/uma";
import { Button } from "@umamin/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@umamin/ui/components/dialog";
import type { ReviewRequest } from "@/components/content-cover";
import { Uma } from "@/components/uma";

export type { CoverKind };

/**
 * Uma's "Why?" sheet for a folded or covered item. A centered dialog at every
 * width: a bottom drawer on phones sat under the AdSense anchor ad, which hid
 * its last lines.
 */
export function UmaExplainer({
  kind,
  noun,
  open,
  onOpenChange,
  onReveal,
  dispute,
}: {
  kind: CoverKind;
  noun: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReveal: () => void;
  // Signed-in viewers of public content can tell a moderator Uma was wrong.
  dispute?: ReviewRequest;
}) {
  const { title, lines, action } = copyFor(kind, noun);
  const mood = kind === "dispute" ? "calm" : "serious";

  const reveal = () => {
    onOpenChange(false);
    onReveal();
  };

  const [first, ...rest] = lines;
  const body = (
    <div className="space-y-2 text-sm text-muted-foreground">
      {rest.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {dispute &&
        (dispute.sent ? (
          <p className="text-foreground">
            Thanks. A moderator will take a look.
          </p>
        ) : (
          <Button
            type="button"
            variant="link"
            className="h-auto min-h-11 px-0 text-muted-foreground underline"
            disabled={dispute.pending}
            onClick={dispute.send}
          >
            Uma got this wrong
          </Button>
        ))}
    </div>
  );
  const buttons = (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => onOpenChange(false)}
      >
        Close
      </Button>
      <Button type="button" onClick={reveal}>
        {action}
      </Button>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader className="items-center text-center sm:text-center">
          <Uma mood={mood} className="mb-2 size-20" />
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-foreground">
            {first}
          </DialogDescription>
        </DialogHeader>
        {body}
        <DialogFooter>{buttons}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
