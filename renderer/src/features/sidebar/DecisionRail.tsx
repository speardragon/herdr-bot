import { AlertCircle, ChevronRight } from "lucide-react";
import { useActiveChat } from "../../data/hooks/useActiveChat.ts";
import { useChats } from "../../data/hooks/useChats.ts";
import styles from "./DecisionRail.module.css";

/** The default right rail keeps only owner decisions visible. Project details stay behind the bot panel. */
export function DecisionRail() {
  const chats = useChats();
  const { setActiveChatId } = useActiveChat();
  const pending = chats.filter((chat) => chat.awaitingUserResponse != null);
  if (pending.length === 0) return null;
  return (
    <aside className={styles.rail} aria-label="待决策事项">
      <div className={styles.heading}><AlertCircle size={15} />待决策 · {pending.length}</div>
      <div className={styles.list}>
        {pending.map((chat) => (
          <button key={chat.id} type="button" className={styles.item} onClick={() => setActiveChatId(chat.id)}>
            <span className={styles.name}>{chat.name || chat.title}</span>
            <span className={styles.reason}>{chat.awaitingUserResponse?.reason}</span>
            <ChevronRight size={14} />
          </button>
        ))}
      </div>
    </aside>
  );
}
