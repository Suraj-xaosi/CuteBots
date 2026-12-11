import { MessageSquare } from "lucide-react"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty"

export function ChatEmpty() {
  return (
    <Empty className="w-full max-w-md">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <MessageSquare />
        </EmptyMedia>
        <EmptyTitle>Hi... wanna cook today ?</EmptyTitle>
        <EmptyDescription>Ask CuteBots to cook something in your repo.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
