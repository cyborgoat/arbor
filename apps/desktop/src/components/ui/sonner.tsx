import { X } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      closeButton
      icons={{
        close: <X className="size-3.5" aria-hidden="true" />,
      }}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-xl border border-border/90 bg-card/95 pr-10! text-card-foreground shadow-lg backdrop-blur-md font-sans text-sm",
          description: "text-muted-foreground text-xs",
          actionButton: "bg-primary text-primary-foreground rounded-lg text-xs font-medium",
          cancelButton: "bg-muted text-muted-foreground rounded-lg text-xs font-medium",
          closeButton: "arbor-toast-close",
        },
      }}
      {...props}
    />
  );
}
