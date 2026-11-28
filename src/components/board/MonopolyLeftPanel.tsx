import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Lock,
  MessageSquare,
  Send,
  Settings,
  Users,
} from 'lucide-react';
import { RoomChatMessage, RoomSummary } from '../../shared/types';
import { RoleInlineTag } from '../IdentityBadge';

interface MonopolyLeftPanelProps {
  room: RoomSummary;
  mySessionId: string;
  playerCount: number;
  copiedInvite: boolean;
  chatMessages: RoomChatMessage[];
  onCopyInvite: () => void;
  onOpenSettings: () => void;
  onSendChat: (text: string) => void;
}

export const MonopolyLeftPanel: React.FC<MonopolyLeftPanelProps> = ({
  room,
  mySessionId,
  playerCount,
  copiedInvite,
  chatMessages,
  onCopyInvite,
  onOpenSettings,
  onSendChat,
}) => {
  const [draft, setDraft] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatMessages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSendChat(clean);
    setDraft('');
  };

  return (
    <div className="space-y-3 min-w-0 flex flex-col">
      {/* Room Information Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-sm font-extrabold text-amber-600 dark:text-amber-400">
                Room {room.roomId}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  room.isPrivate
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {room.isPrivate && <Lock className="w-2.5 h-2.5" />}
                <span>{room.isPrivate ? 'Private' : 'Public'}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate flex items-center gap-1">
              <Crown className="w-3 h-3 text-amber-500 shrink-0" />
              <span>
                Host:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {room.hostUsername}
                </strong>
                {room.hostSessionId === mySessionId && ' (You)'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Room Settings"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3 py-2">
          <span className="flex items-center gap-1.5 font-medium">
            <Users className="w-3.5 h-3.5 text-emerald-500" />
            <span>Players</span>
          </span>
          <span className="font-mono font-bold">
            {playerCount}/{room.maxPlayers}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCopyInvite}
            className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedInvite ? 'Copied' : 'Copy Invite'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Real-Time Room Chat Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col shadow-sm">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Room Chat</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-400">{chatMessages.length}</span>
        </div>

        <div
          ref={chatScrollRef}
          className="h-64 xl:h-[360px] overflow-y-auto py-3 space-y-2.5 pr-1"
        >
          {chatMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center px-3">
              <p className="text-xs text-slate-400">
                No chat messages yet. Say hello to everyone in Room {room.roomId}!
              </p>
            </div>
          ) : (
            chatMessages.map((msg) => {
              const isMine = msg.sessionId === mySessionId;
              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs border ${
                    isMine
                      ? 'bg-emerald-500/10 border-emerald-500/25 ml-3'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800 mr-3'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-0.5">
                    <span className="font-bold text-[11px] truncate flex items-center gap-1">
                      <span>{msg.username}</span>
                      <RoleInlineTag role={msg.role} />
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {timeStr}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 break-words leading-snug">
                    {msg.text}
                  </p>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSubmit} className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex gap-2">
          <input
            type="text"
            maxLength={240}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message room..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center shrink-0 transition-colors"
            aria-label="Send message"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
