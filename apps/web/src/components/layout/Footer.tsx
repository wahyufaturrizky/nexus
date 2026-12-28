import { cn } from "@/lib/cn";

export function Footer({ className }: { className?: string }) {
  return (
    <footer className={cn("text-xs text-mute", className)}>
      Built by{" "}
      <a
        href="https://linkedin.com/in/wahyu-fatur-rizky/"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-neon-cyan underline-offset-4 transition hover:text-white hover:underline"
      >
        WAHYU FATUR RIZKY
      </a>
    </footer>
  );
}
