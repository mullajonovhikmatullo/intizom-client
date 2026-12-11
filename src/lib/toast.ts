import { toast as sonner, type ExternalToast } from "sonner";

type Message = Parameters<typeof sonner.success>[0];
type Notify = (message: Message, data?: ExternalToast) => string | number;

/**
 * The same text fired again while its toast is still on screen (a retried request,
 * a double tap) updates that toast instead of stacking a copy. Different messages
 * still stack; the Toaster shows up to three at once.
 */
function deduped(type: string, notify: Notify): Notify {
  return (message, data) =>
    notify(message, { id: typeof message === "string" ? `${type}:${message}` : undefined, ...data });
}

export const toast = Object.assign((message: Message, data?: ExternalToast) => sonner(message, data), sonner, {
  success: deduped("success", sonner.success),
  error: deduped("error", sonner.error),
  info: deduped("info", sonner.info),
  warning: deduped("warning", sonner.warning),
  message: deduped("message", sonner.message),
});
