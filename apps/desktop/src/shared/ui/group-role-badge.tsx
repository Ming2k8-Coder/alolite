import { KeyRound } from "lucide-react";
import { cn } from "cn";
import type { GroupMemberRole } from "@/shared/domain/threads";

export function GroupRoleKeyBadge({
  role,
  size,
  className,
}: {
  role: GroupMemberRole;
  size?: number;
  className?: string;
}) {
  if (role === "member") return null;
  const isOwner = role === "owner";
  return (
    <span
      aria-label={isOwner ? "Trưởng nhóm" : "Phó nhóm"}
      style={size ? { width: size, height: size } : undefined}
      className={cn(
        "inline-flex items-center justify-center rounded-full border border-border/80 bg-background/90 shadow-xs",
        !size && "size-4",
        isOwner ? "text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <KeyRound className="h-3/5 w-3/5 shrink-0" aria-hidden="true" />
    </span>
  );
}

export function GroupRoleLabel({ role }: { role: GroupMemberRole }) {
  if (role === "member") return null;
  return (
    <span
      className={cn(
        "text-[11px] font-medium",
        role === "owner" ? "text-primary" : "text-muted-foreground",
      )}
    >
      {role === "owner" ? "Trưởng nhóm" : "Phó nhóm"}
    </span>
  );
}
