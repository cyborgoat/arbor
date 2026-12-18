import { LoaderCircle, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface LearningActionProps {
  icon: LucideIcon;
  children: string;
  disabled?: boolean;
  onClick?: () => void;
}

export function LearningAction({ icon: Icon, children, disabled, onClick }: LearningActionProps) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-9 rounded-full shadow-none"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className="size-4" aria-hidden="true" />
      {children}
    </Button>
  );
}

interface LearningProgressProps {
  status: string;
  cancelLabel: string;
  cancelling: boolean;
  onCancel?: () => void;
}

export function LearningProgress({ status, cancelLabel, cancelling, onCancel }: LearningProgressProps) {
  return (
    <div className="flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full border border-input/90 bg-card pr-1.5 pl-3 text-[13px]">
      <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      <span role="status" className="truncate" title={status}>{status}</span>
      {onCancel && (
        <Button
          size="icon-sm"
          variant="ghost"
          className="rounded-full"
          aria-label={cancelLabel}
          title={cancelLabel}
          disabled={cancelling}
          onClick={onCancel}
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
