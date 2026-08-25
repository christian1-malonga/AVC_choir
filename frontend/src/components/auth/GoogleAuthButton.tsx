import { Button } from "@/components/ui/button";

interface GoogleAuthButtonProps {
  label: string;
  onClick?: () => void;
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M21.35 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.24a4.48 4.48 0 0 1-1.95 2.94v2.45h3.16c1.85-1.7 2.9-4.2 2.9-7.22Z"
      />
      <path
        fill="#34A853"
        d="M12 21.6c2.65 0 4.88-.88 6.5-2.4l-3.16-2.45c-.88.59-2 .94-3.34.94-2.56 0-4.73-1.73-5.51-4.06H3.22v2.53A9.81 9.81 0 0 0 12 21.6Z"
      />
      <path
        fill="#FBBC05"
        d="M6.49 13.63A5.9 5.9 0 0 1 6.18 12c0-.57.11-1.13.31-1.63V7.84H3.22A9.6 9.6 0 0 0 2.2 12c0 1.5.36 2.91 1.02 4.16l3.27-2.53Z"
      />
      <path
        fill="#EA4335"
        d="M12 6.31c1.44 0 2.73.5 3.75 1.48l2.81-2.81C16.88 3.38 14.65 2.4 12 2.4a9.81 9.81 0 0 0-8.78 5.44l3.27 2.53C7.27 8.04 9.44 6.31 12 6.31Z"
      />
    </svg>
  );
}

// BACKEND HANDOFF: keep this component presentational. The backend developer should provide
// the OAuth start/callback URL through the parent onClick without moving credential logic here.
export function GoogleAuthButton({ label, onClick }: GoogleAuthButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      className="h-10 w-full rounded-sm border-border bg-background font-medium text-foreground shadow-sm transition-[transform,box-shadow,border-color] duration-150 hover:border-foreground/25 hover:bg-muted/40 hover:shadow-md active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <GoogleMark />
      <span>{label}</span>
    </Button>
  );
}
