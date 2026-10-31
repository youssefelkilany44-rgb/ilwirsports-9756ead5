import * as React from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

export type AsyncButtonState = "idle" | "pending" | "success" | "error";

export interface AsyncButtonProps extends Omit<ButtonProps, "onClick"> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => Promise<unknown> | void;
  onSuccess?: () => void;
  onError?: (error: unknown) => void;
  successDuration?: number;
  errorMessage?: string | null;
  state?: AsyncButtonState;
  onStateChange?: (state: AsyncButtonState) => void;
}

export const AsyncButton = React.forwardRef<HTMLButtonElement, AsyncButtonProps>(
  (
    {
      children,
      className,
      disabled,
      onClick,
      onSuccess,
      onError,
      successDuration = 600,
      errorMessage: controlledErrorMessage,
      state: controlledState,
      onStateChange,
      ...props
    },
    ref,
  ) => {
    const [uncontrolledState, setUncontrolledState] = React.useState<AsyncButtonState>("idle");
    const [localErrorMessage, setLocalErrorMessage] = React.useState<string | null>(null);
    const motionPref = useMotionPreference();
    const isReduced = typeof motionPref === "boolean" ? motionPref : Boolean(motionPref?.reduced);

    const currentState = controlledState ?? uncontrolledState;
    const currentErrorMessage = controlledErrorMessage ?? localErrorMessage;

    const updateState = React.useCallback(
      (nextState: AsyncButtonState) => {
        if (!controlledState) {
          setUncontrolledState(nextState);
        }
        onStateChange?.(nextState);
      },
      [controlledState, onStateChange],
    );

    const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
      if (currentState === "pending" || currentState === "success" || disabled) {
        event.preventDefault();
        return;
      }

      if (!onClick) return;

      try {
        updateState("pending");
        setLocalErrorMessage(null);
        await onClick(event);
        updateState("success");
        onSuccess?.();
        setTimeout(() => {
          updateState("idle");
        }, successDuration);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Something went wrong. Please try again.";
        setLocalErrorMessage(msg);
        updateState("error");
        onError?.(err);
      }
    };

    const isPending = currentState === "pending";
    const isSuccess = currentState === "success";
    const isError = currentState === "error";

    return (
      <div className="inline-flex flex-col items-stretch gap-1">
        <Button
          ref={ref}
          disabled={disabled || isPending || isSuccess}
          aria-busy={isPending}
          onClick={handleClick}
          className={cn(
            "relative transition-all duration-200 active:scale-[0.97]",
            isError && !isReduced && "animate-[shake_200ms_ease-in-out_2]",
            isSuccess && "bg-emerald-600 text-white hover:bg-emerald-500 shadow-[var(--glow-emerald-sm)]",
            className,
          )}
          {...props}
        >
          {isPending && (
            <Loader2 className={cn("size-4 animate-spin", isReduced && "animate-none opacity-80")} />
          )}
          {isSuccess && <Check className="size-4 animate-in zoom-in-50 duration-200" />}
          <span className={cn(isPending && "opacity-80")}>{children}</span>
        </Button>
        {isError && currentErrorMessage && (
          <div
            role="alert"
            className="flex items-center gap-1.5 text-xs text-rose-400 animate-in fade-in duration-150"
          >
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{currentErrorMessage}</span>
          </div>
        )}
      </div>
    );
  },
);

AsyncButton.displayName = "AsyncButton";
