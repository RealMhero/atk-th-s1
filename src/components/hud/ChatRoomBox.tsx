import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Minimize2, Smile } from 'lucide-react';
import type { ChatChannel, ChatMessage } from '../../shared/multiplayer';

interface ChatRoomBoxProps {
  messages: ChatMessage[];
  wsConnected: boolean;
  onlineCount: number;
  onSendChat: (channel: ChatChannel, text: string) => void;
}

const CHAT_TABS: ReadonlyArray<{ id: ChatChannel; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'system', label: 'ระบบ' },
  { id: 'world', label: 'โลก' },
  { id: 'guild', label: 'กิลด์' },
  { id: 'party', label: 'ปาร์ตี้' },
];

const CHANNEL_TAG: Record<ChatChannel, { label: string; colorClass: string }> = {
  all: { label: 'โลก', colorClass: 'text-sky-300' },
  system: { label: 'ระบบ', colorClass: 'text-amber-300' },
  world: { label: 'โลก', colorClass: 'text-amber-200' },
  guild: { label: 'กิลด์', colorClass: 'text-emerald-300' },
  party: { label: 'ปาร์ตี้', colorClass: 'text-fuchsia-300' },
};

export const ChatRoomBox: React.FC<ChatRoomBoxProps> = React.memo(
  ({ messages, wsConnected, onlineCount, onSendChat }) => {
    const [activeTab, setActiveTab] = useState<ChatChannel>('all');
    const [draft, setDraft] = useState('');
    const [minimized, setMinimized] = useState(false);
    const listRef = useRef<HTMLDivElement | null>(null);

    const filteredMessages = useMemo(() => {
      if (activeTab === 'all') return messages.slice(-45);
      return messages.filter((m) => m.channel === activeTab).slice(-45);
    }, [messages, activeTab]);

    useEffect(() => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
    }, [filteredMessages.length, activeTab, minimized]);

    const sendChannel: ChatChannel =
      activeTab === 'all' || activeTab === 'system' ? 'world' : activeTab;

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const trimmed = draft.trim();
      if (!trimmed) return;
      onSendChat(sendChannel, trimmed);
      setDraft('');
    };

    if (minimized) {
      return (
        <div
          className="pointer-events-auto flex items-center gap-1.5 self-end"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="knight-btn flex items-center gap-1.5 rounded-t-lg border border-amber-500/65 bg-gradient-to-b from-[#3b2c1a] to-[#1a130b] px-3 py-1 text-[11px] font-extrabold text-amber-100 shadow-lg hover:brightness-110"
            aria-label="เปิดช่องแชท"
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>ช่องแชท</span>
            <span className="font-display rounded bg-amber-400/20 px-1 text-[9.5px] text-amber-200 tabular-nums">
              {onlineCount}
            </span>
          </button>
        </div>
      );
    }

    return (
      <div
        className="pointer-events-auto relative hidden min-w-0 flex-1 flex-col self-end min-[600px]:flex max-w-[clamp(220px,32vw,362px)]"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
      >
        {/* Arched Bronze Crown Header ("ช่องแชท") */}
        <div className="relative mx-auto -mb-[1px] flex w-[46%] min-w-[116px] items-center justify-center rounded-t-xl border-x-2 border-t-2 border-[#b48947]/80 bg-gradient-to-b from-[#4f3a20] via-[#342514] to-[#1f160c] px-2 py-[2px] shadow-[0_-2px_8px_rgba(0,0,0,0.65)]">
          <span className="text-[10px] font-extrabold tracking-wide text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] sm:text-[11px]">
            ช่องแชท
          </span>
        </div>

        {/* Ornate Forged Bronze Chat Container */}
        <div className="relative flex flex-col overflow-hidden rounded-md border-2 border-[#9a733b]/85 bg-[#120d08]/88 shadow-[inset_0_1px_0_rgba(254,232,174,0.22),0_10px_24px_rgba(0,0,0,0.85)]">
          {/* Corner Bronze Rivets */}
          <span aria-hidden="true" className="pointer-events-none absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-300/60" />
          <span aria-hidden="true" className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-300/60" />

          {/* Top Bar: 5 Arched Channel Tabs + Minimize / Online */}
          <div className="flex items-end justify-between gap-1 border-b border-[#8b6734]/55 bg-gradient-to-b from-[#291e12]/95 to-[#171009]/95 px-2 pt-1.5">
            <div className="flex min-w-0 flex-1 items-end gap-0.5" role="tablist" aria-label="หมวดห้องแชท">
              {CHAT_TABS.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(t.id)}
                    className={`flex-1 whitespace-nowrap rounded-t-[6px] border-x border-t px-1 py-[3px] text-[9px] font-extrabold leading-none transition-all sm:text-[10px] ${
                      active
                        ? 'border-amber-200/85 bg-gradient-to-b from-[#e6c78d] via-[#caa05e] to-[#987139] text-stone-950 shadow-[0_-1px_6px_rgba(251,191,36,0.25)]'
                        : 'border-[#73542a]/65 bg-gradient-to-b from-[#2f2315] to-[#1a130b] text-amber-100/80 hover:text-amber-50'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="mb-0.5 flex shrink-0 items-center gap-1">
              <span
                className="flex items-center gap-0.5 text-[8.5px] font-bold text-emerald-200/90 tabular-nums"
                title={wsConnected ? 'เชื่อมต่อออนไลน์เรียลไทม์' : 'กำลังเชื่อมต่อเซิร์ฟเวอร์'}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                <span>{onlineCount}</span>
              </span>
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="ย่อช่องแชท"
                className="rounded p-0.5 text-amber-200/75 hover:bg-amber-400/15 hover:text-amber-100"
              >
                <Minimize2 className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Message Stream */}
          <div
            ref={listRef}
            className="mx-1.5 mt-1 h-[clamp(56px,11dvh,88px)] overflow-y-auto rounded-sm border border-[#6e5028]/55 bg-black/50 px-2 py-1 text-[9.5px] leading-snug sm:text-[10.5px]"
            aria-live="polite"
          >
            {filteredMessages.length === 0 ? (
              <div className="py-2 text-center text-[10px] text-amber-200/45">
                ยังไม่มีข้อความในหมวดนี้ — ทักทายอัศวินคนอื่นได้เลย!
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredMessages.map((msg) => {
                  const tag = CHANNEL_TAG[msg.channel] ?? CHANNEL_TAG.world;
                  const isSystem = msg.channel === 'system';
                  return (
                    <div key={msg.id} className="break-words text-amber-50/95">
                      <span className={`font-extrabold ${tag.colorClass}`}>[{tag.label}] </span>
                      {!isSystem && (
                        <span className="font-bold text-amber-200">
                          Lv.{msg.senderLevel} {msg.senderName}:{' '}
                        </span>
                      )}
                      <span className={isSystem ? 'text-amber-100/85' : 'text-amber-50/90'}>
                        {msg.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Input Bar ("ป้อนข้อความ..." + Gold "ส่ง" Button) */}
          <form
            onSubmit={handleSubmit}
            className="mx-1.5 my-1 flex items-center gap-1 rounded-sm border border-[#73552c]/70 bg-[#1a120a]/95 px-1.5 py-[3px]"
          >
            <Smile className="h-3.5 w-3.5 shrink-0 text-amber-400/70" aria-hidden="true" />
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={160}
              placeholder="ป้อนข้อความ..."
              aria-label="ป้อนข้อความแชท"
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
              className="min-w-0 flex-1 bg-transparent px-1 text-[10px] text-amber-50 placeholder:text-amber-200/45 focus:outline-none sm:text-[10.5px]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="ส่งข้อความ"
              className="knight-btn shrink-0 rounded-[4px] border border-amber-300/85 bg-gradient-to-b from-[#d8aa5a] via-[#aa7b32] to-[#744e19] px-2.5 py-[2px] text-[9.5px] font-extrabold text-stone-950 shadow hover:brightness-110 disabled:opacity-45 sm:text-[10px]"
            >
              ส่ง
            </button>
          </form>
        </div>
      </div>
    );
  },
);
