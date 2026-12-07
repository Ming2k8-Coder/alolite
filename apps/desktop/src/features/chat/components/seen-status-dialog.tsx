import { useMemo } from "react";
import type { ChatMessage, Thread } from "@/shared/types/ipc.generated";
import { Badge } from "@/shared/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { UserAvatar } from "@/shared/ui/user-avatar";
import { useContactsStore } from "@/stores";

interface SeenStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  msg: ChatMessage;
  thread: Thread;
  seenUids: readonly string[];
  deliveredUids: readonly string[];
}

export function SeenStatusDialog({
  open,
  onOpenChange,
  msg,
  thread,
  seenUids,
  deliveredUids,
}: SeenStatusDialogProps) {
  const contactAliases = useContactsStore((s) => s.contactAliases);

  const memberByUid = useMemo(() => {
    const map = new Map<string, { name: string; avatar: string | null }>();
    if (!thread.is_group) {
      map.set(thread.id, { name: thread.name, avatar: thread.avatar });
    }
    for (const member of thread.presentation.members) {
      map.set(member.id, { name: member.name, avatar: member.avatar ?? null });
    }
    return map;
  }, [thread.id, thread.is_group, thread.name, thread.avatar, thread.presentation.members]);

  const resolveUser = (uid: string) => {
    const member = memberByUid.get(uid);
    const alias = contactAliases[uid];
    return {
      id: uid,
      name: alias || member?.name || `Người dùng ${uid}`,
      avatar: member?.avatar ?? null,
    };
  };

  const renderUserList = (uids: readonly string[], emptyText: string) => {
    if (uids.length === 0) {
      return <p className="py-6 text-center text-xs text-muted-foreground">{emptyText}</p>;
    }
    return (
      <ScrollArea className="max-h-72 pr-2">
        <div className="flex flex-col gap-2 py-1">
          {uids.map((uid) => {
            const user = resolveUser(uid);
            return (
              <div key={uid} className="flex items-center gap-2.5 rounded-md px-1 py-1">
                <UserAvatar id={user.id} name={user.name} avatarUrl={user.avatar} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{user.name}</span>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(calc(100%-2rem),24rem)]">
        <DialogHeader>
          <DialogTitle>Trạng thái tin nhắn</DialogTitle>
          <DialogDescription className="line-clamp-1">
            {msg.text.trim() || "Tin nhắn đính kèm"}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="seen">
          <TabsList variant="line" className="grid w-full grid-cols-2 border-b border-border pb-1">
            <TabsTrigger value="seen" className="gap-1.5">
              <span>Đã xem</span>
              <Badge variant="secondary" className="tabular-nums">
                {seenUids.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="delivered" className="gap-1.5">
              <span>Đã nhận</span>
              <Badge variant="secondary" className="tabular-nums">
                {deliveredUids.length}
              </Badge>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="seen">
            {renderUserList(seenUids, "Chưa có dữ liệu người đã xem trong phiên này.")}
          </TabsContent>
          <TabsContent value="delivered">
            {renderUserList(deliveredUids, "Chưa có dữ liệu người đã nhận trong phiên này.")}
          </TabsContent>
        </Tabs>

        {thread.is_group ? (
          <p className="text-[11px] text-muted-foreground italic">
            (*) Trạng thái đã nhận và đã xem chỉ hiển thị với nhóm dưới 100 thành viên.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
