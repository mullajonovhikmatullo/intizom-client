import { Toaster as Sonner } from "sonner";
import { useTheme } from "@/components/ThemeProvider";
import { toast } from "@/lib/toast";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Glass toasts (see styles/glass.css). Several in a row stack under each other:
 * up to three are visible, collapsed into a deck that fans out on hover or tap,
 * and newer ones push the oldest out. Repeats of one message are merged (lib/toast).
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { settings } = useTheme();

  return (
    <Sonner
      theme={settings.theme === "dark" ? "dark" : "light"}
      position="top-center"
      visibleToasts={3}
      gap={8}
      duration={3500}
      offset="calc(env(safe-area-inset-top) + 12px)"
      mobileOffset="calc(env(safe-area-inset-top) + 10px)"
      className="toaster"
      {...props}
    />
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export { Toaster, toast };
