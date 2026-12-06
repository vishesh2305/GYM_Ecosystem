import { Link } from "react-router";
import { CenteredPage } from "@/app/full-page";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <CenteredPage>
      <div className="grid gap-4 text-center">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-sm text-muted-foreground">The link may be old or mistyped.</p>
        <Button asChild>
          <Link to="/">Go to Gym OS</Link>
        </Button>
      </div>
    </CenteredPage>
  );
}
