/**
 * AsyncButton — Spec 028 T037. One lifecycle for every async action:
 * idle → pending (spinner, aria-busy, disabled) → success (check, 600 ms) →
 * error (message + retry). Double submit is blocked while pending/success.
 *
 * Supports both prop contracts used in Spec 028:
 * - L2 admin: `loading`, `loadingText`, `successIcon`
 * - L3 store: `state`, `onStateChange`, `onSuccess`, `onError`, `errorMessage`
 *
 * The button is never wrapped unless an error message is showing, so
 * `className="w-full"` keeps working.
 */
import * as React from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AsyncButtonState = "idle" | "pending" | "success" | "error";

export interface AsyncButtonProps extends Omit<ButtonProps, "onClick"> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => Promise<unknown> | unknown;
  /** Controlled pending flag (L2). */
  loading?: boolean;
  loadingText?: React.ReactNode;
  successIcon?: React.ReactNode;
  successDuration?: number;
  /** Controlled lifecycle state (L3). */
  state?: AsyncButtonState;
  onStateChange?: (state: AsyncButtonState) => void;
  onSuccess?: () => void;
  onError?: (error: unknown) => void;
  /** Overrides the thrown error message. `null` hides the message. */
  errorMessage?: string | null;
}

export const AsyncButton = React.forwardRef<HTMLButtonElement, AsyncButtonProps>(
  (
    {
      children,
      className,
      disabled,
      onClick,
      loading,
      loadingText,
      successIcon,
      successDuration = 600,
      state: controlledState,
      onStateChange,
      onSuccess,
      onError,
      errorMessage: controlledErrorMessage,
      ...props
    },
    ref,
  ) => {
    const [internalState, setInternalState] = React.useState<AsyncButtonState>("idle");
    const [localError, setLocalError] = React.useState<string | null>(null);
    const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const mountedRef = React.useRef(true);

    React.useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }, []);

    const baseState = controlledState ?? internalState;
    const currentState: AsyncButtonState = loading ? "pending" : baseState;

    const setState = React.useCallback(
      (next: AsyncButtonState) => {
        if (!mountedRef.current) return;
        if (controlledState === undefined) setInternalState(next);
        onStateChange?.(next);
      },
      [controlledState, onStateChange],
    );

    const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
      if (currentState === "pending" || currentState === "success" || disabled) {
        event.preventDefault();
        return;
      }
      if (!onClick) return;

      setLocalError(null);
      setState("pending");
      try {
        await onClick(event);
        setState("success");
        onSuccess?.();
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setState("idle"), successDuration);
      } catch (err: unknown) {
        if (mountedRef.current) {
          setLocalError(
            err instanceof Error && err.message
              ? err.message
              : "Something went wrong. Please try again.",
          );
        }
        setState("error");
        onError?.(err);
      }
    };

    const isPending = currentState === "pending";
    const isSuccess = currentState === "success";
    const isError = currentState === "error";
    const shownError =
      controlledErrorMessage === null ? null : (controlledErrorMessage ?? localError);

    const button = (
      <Button
        ref={ref}
        disabled={disabled || isPending || isSuccess}
        aria-busy={isPending}
        onClick={handleClick}
        className={cn(
          "transition-all duration-200 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
          isError && "border-rose-500/60 ring-1 ring-rose-500/40",
          isSuccess && "border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-500",
          className,
        )}
        {...props}
      >
        {isPending ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            {loadingText ?? children}
          </>
        ) : isSuccess ? (
          <>
            {successIcon ?? <Check className="mr-2 size-4" aria-hidden />}
            {children}
          </>
        ) : (
          children
        )}
      </Button>
    );

    if (!isError || !shownError) return button;

    const fullWidth = typeof className === "string" && /\bw-full\b/.test(className);
    return (
      <div className={cn("flex flex-col items-stretch gap-1", fullWidth ? "w-full" : "inline-flex")}>
        {button}
        <p role="alert" className="flex items-center gap-1.5 text-xs text-rose-400">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden />
          <span>{shownError}</span>
        </p>
      </div>
    );
  },
);

AsyncButton.displayName = "AsyncButton";
