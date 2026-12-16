import type { ReactNode } from "react";
import { Button } from "@multica/ui/components/ui/button";
import { useT } from "@multica/views/i18n";

export function Status({ children, retry }: { children: ReactNode; retry?: () => void }) {
  const { t } = useT("projects");
  return <div className="grid min-h-0 flex-1 place-items-center overflow-auto p-5 text-center text-muted-foreground">
    <div role={retry ? "alert" : "status"} className="grid max-w-sm justify-items-center gap-3">
      {children}
      {retry && <Button size="sm" variant="outline" onClick={() => retry()}>{t(($) => $.file_canvas.retry)}</Button>}
    </div>
  </div>;
}
