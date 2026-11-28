"use client";

import { useState } from "react";
import { PageShell } from "@/components/ui/page-shell";
import { loadChatSessions } from "@/lib/chat-storage";
import { CallVisualSettings } from "@/components/chat/call-visual-settings";
import { ChatCallArchivesPage } from "@/components/chat/chat-call-archives-page";

/**
 * 通话美化 + 通话文字归档的独立设置入口。
 * 组件本身来自 Tutumaver，这里只做挂载；不改动聊天室与通话引擎的既有实现。
 */
export function CallBeautifySettings() {
  const [tab, setTab] = useState<"beauty" | "archive">("beauty");
  const [sessions, setSessions] = useState(() =>
    loadChatSessions().map(s => ({ id: s.id, name: s.alias || s.contactId || "会话" })),
  );
  const [selectedId, setSelectedId] = useState(() => sessions[0]?.id || "");

  return (
    <PageShell title="通话美化与归档">
      <div style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className={`rb-chip${tab === "beauty" ? " active" : ""}`} onClick={() => setTab("beauty")}>通话美化</button>
          <button type="button" className={`rb-chip${tab === "archive" ? " active" : ""}`} onClick={() => setTab("archive")}>文字归档</button>
        </div>

        {tab === "beauty" ? (
          <div style={{ display: "grid", gap: 12 }}>
            <p style={{ fontSize: 11, opacity: 0.7, margin: 0 }}>
              自定义语音/视频通话的归属背景、气泡与按钮外观；预览即时生效，设置会保存到全局聊天配置。
            </p>
            <CallVisualSettings kind="video" />
            <CallVisualSettings kind="voice" />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
              <span style={{ opacity: 0.7 }}>选择会话查看通话记录</span>
              <select className="ui-input" value={selectedId} onChange={e => setSelectedId(e.target.value)}>
                {sessions.length === 0 ? <option value="">（暂无会话）</option> : null}
                {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {selectedId ? (
              <div style={{ position: "relative", minHeight: 420 }}>
                <ChatCallArchivesPage sessionId={selectedId} onClose={() => setSelectedId("")} />
              </div>
            ) : (
              <p style={{ fontSize: 11, opacity: 0.7 }}>请先选择一个会话。</p>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
