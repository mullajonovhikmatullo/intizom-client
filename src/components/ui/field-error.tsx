import { cn } from "@/lib/utils";

interface Props {
  /** The message, or nothing while the field is valid. */
  message?: string;
  id?: string;
  className?: string;
}

/**
 * The line under a form field for its validation message. It always takes the
 * same one-line height, with or without a message, so a form keeps its exact
 * layout as errors come and go.
 */
export function FieldError({ message, id, className }: Props) {
  return (
    <p
      id={id}
      role={message ? "alert" : undefined}
      className={cn("mt-1 h-4 truncate text-xs leading-4 text-destructive", className)}
      title={message}
    >
      {message}
    </p>
  );
}
