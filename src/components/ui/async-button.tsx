import * as React from "react";
import { Loader2, Check } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AsyncButtonProps extends Omit<ButtonProps, "onClick"> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => Promise<unknown> | unknown;
  loading?: boolean;
  successDuration?: number;
  successIcon?: React.ReactNode;
  loadingText?: React.ReactNode;
}

export const AsyncButton = React.forwardRef<HTMLButtonElement, AsyncButtonProps>(
  (
    {
      className,
      children,
      disabled,
      onClick,
      loading: controlledLoading,
      loadingText,
      successDuration = 600,
      successIcon,
      ...props
    },
    ref,
  ) => {
    const [internalLoading, setInternalLoading] = React.useState(false);
    const [isSuccess, setIsSuccess] = React.useState(false);
    const [hasError, setHasError] = React.useState(false);
    const successTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    React.useEffect(() => {
      return () => {
        if (successTimerRef.current) clearTimeout(successTimerRef.current);
      };
    }, []);

    const isLoading = controlledLoading ?? internalLoading;

    const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isLoading || isSuccess || disabled || !onClick) return;

      setHasError(false);
      if (controlledLoading === undefined) {
        setInternalLoading(true);
      }

      try {
        await onClick(event);
        setIsSuccess(true);
        if (successTimerRef.current) clearTimeout(successTimerRef.current);
        successTimerRef.current = setTimeout(() => {
          setIsSuccess(false);
        }, successDuration);
      } catch (err) {
        console.warn("[AsyncButton] action failed", err instanceof Error ? err.message : String(err));
        setHasError(true);
      } finally {
        if (controlledLoading === undefined) {
          setInternalLoading(false);
        }
      }
    };

    return (
      <Button
        ref={ref}
        className={cn(
          "transition-all duration-200 active:scale-[0.97]",
          hasError && "border-destructive text-destructive motion-reduce:animate-none animate-pulse",
          isSuccess && "border-emerald-500/50 bg-emerald-500/10 text-emerald-300",
          className,
        )}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        onClick={handleClick}
        {...props}
      >
        {isLoading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            {loadingText ?? children}
          </>
        ) : isSuccess ? (
          <>
            {successIcon ?? <Check className="mr-2 h-4 w-4 text-emerald-400" />}
            {children}
          </>
        ) : (
          children
        )}
      </Button>
    );
  },
);

AsyncButton.displayName = "AsyncButton";
