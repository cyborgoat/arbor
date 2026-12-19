import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { searchProviders } from "./search-providers";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { providerSettingsQuery, searchSettingsQuery } from "./request-queries";

interface RequestConfirmationProps {
  title: string;
  action: string;
  request: "generation" | "assessment" | "test";
  subject?: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RequestConfirmation({
  title, action, request, subject, description, onCancel, onConfirm,
}: RequestConfirmationProps) {
  const previousFocus = useRef<HTMLElement | null>(null);
  const settled = useRef(false);

  function finish(confirmed: boolean) {
    if (settled.current) return;
    settled.current = true;
    if (confirmed) onConfirm();
    else onCancel();
  }

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) finish(false); }}>
      <AlertDialogContent
        className="max-h-[90dvh] overflow-y-auto"
        onOpenAutoFocus={() => {
          previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          if (!previousFocus.current?.isConnected) return;
          event.preventDefault();
          previousFocus.current.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <AlertDialogHeader className="gap-3">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              {subject && (
                <p className="max-h-28 overflow-y-auto rounded-xl bg-muted px-3 py-2 text-sm wrap-anywhere text-foreground">
                  {subject}
                </p>
              )}
              <p>{description}</p>
              {request !== "test" && <RequestDestinations assessment={request === "assessment"} />}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RequestDestinations({ assessment = false }: { assessment?: boolean }) {
  const provider = useQuery(providerSettingsQuery);
  const search = useQuery(searchSettingsQuery);
  const enabled = search.data?.config.enabledForGeneration && search.data.hasApiKey;
  const query = assessment ? "the question only" : "the question and any learning goal";

  return (
    <div className="space-y-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
      {provider.data && <p>AI provider · {provider.data.name} / {provider.data.config.model}</p>}
      <p>
        {search.isPending || search.isError
          ? `If enabled, web search uses ${query} and shares results with the AI provider.`
          : enabled && search.data
            ? `${searchProviders[search.data.config.kind].name} receives ${query}. Arbor shares the results with the AI provider.`
            : "Web search is off."}
      </p>
    </div>
  );
}
