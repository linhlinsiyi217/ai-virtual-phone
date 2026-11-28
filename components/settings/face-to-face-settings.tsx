"use client";

import { useEffect, useState } from "react";
import { PageShell } from "@/components/ui/page-shell";
import { Toggle } from "@/components/ui/form";
import { loadCharacters } from "@/lib/character-storage";
import { loadChatSessions, saveChatSessions } from "@/lib/chat-storage";
import {
  DEFAULT_FACE_TO_FACE_ACTION_PROMPT,
} from "@/lib/chat-face-to-face";

/**
 * Chat「线上走线下」面对面模式的独立配置入口。
 * 只改会话上的 faceToFace* 字段，真正的提示词注入在 chat-engine.buildChatPromptMessages 中，
 * 未开启的会话行为完全不变；不触碰聊天室气泡/界面的既有美化。
 */
export function FaceToFaceSettings({ onNotice }: { onNotice?: (msg: string) => void }) {
  const [sessions, setSessions] = useState(() =>
    loadChatSessions().filter(s => !s.isGroup).map(s => ({ id: s.id, contactId: s.contactId, alias: s.alias || "" })),
  );
  const [characters, setCharacters] = useState<Record<string, string>>({});
  const [selectedId, setSelectedId] = useState(() => loadChatSessions().find(s => !s.isGroup)?.id || "");
  const [enabled, setEnabled] = useState(false);
  const [actions, setActions] = useState(false);
  const [prompt, setPrompt] = useState(DEFAULT_FACE_TO_FACE_ACTION_PROMPT);

  useEffect(() => {
    setCharacters(Object.fromEntries(loadCharacters().map(c => [c.id, c.name])));
  }, []);

  useEffect(() => {
    const s = loadChatSessions().find(x => x.id === selectedId);
    setEnabled(Boolean(s?.faceToFaceEnabled));
    setActions(Boolean(s?.faceToFaceActions));
    setPrompt(s?.faceToFaceActionPrompt?.trim() || DEFAULT_FACE_TO_FACE_ACTION_PROMPT);
  }, [selectedId]);

  function label(contactId: string, alias: string) {
    return alias || characters[contactId] || contactId || "会话";
  }

  function apply(patch: { enabled?: boolean; actions?: boolean; prompt?: string }) {
    const all = loadChatSessions();
    const next = all.map(s => s.id === selectedId ? {
      ...s,
      faceToFaceEnabled: patch.enabled ?? enabled,
      faceToFaceActions: patch.actions ?? actions,
      faceToFaceActionPrompt: patch.prompt ?? prompt,
    } : s);
    saveChatSessions(next);
    if (patch.enabled !== undefined) setEnabled(patch.enabled);
    if (patch.actions !== undefined) setActions(patch.actions);
    if (patch.prompt !== undefined) setPrompt(patch.prompt);
    onNotice?.("已保存面对面模式设置");
  }

  return (
    <PageShell title="面对面模式（线上走线下）">
      <div style={{ display: "grid", gap: 16 }}>
        <p style={{ fontSize: 11, opacity: 0.7, margin: 0 }}>
          开启后，该私聊会话与角色的对话按「面对面见面」处理：普通文字是实际说出口的话，
          可选让角色用【】描写现场动作与环境。未开启的会话完全沿用原有线上聊天行为。
        </p>

        <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
          <span style={{ opacity: 0.7 }}>选择会话</span>
          <select className="ui-input" value={selectedId} onChange={e => setSelectedId(e.target.value)}>
            {sessions.length === 0 ? <option value="">（暂无私聊会话）</option> : null}
            {sessions.map(s => <option key={s.id} value={s.id}>{label(s.contactId, s.alias)}</option>)}
          </select>
        </label>

        {selectedId ? (
          <>
            <label className="menu-item">
              <span className="menu-label">启用面对面模式</span>
              <span className="menu-right"><Toggle checked={enabled} onChange={v => apply({ enabled: v })} /></span>
            </label>
            <label className="menu-item">
              <span className="menu-label">允许现场动作描写</span>
              <span className="menu-right"><Toggle checked={actions} onChange={v => apply({ actions: v })} /></span>
            </label>
            {actions ? (
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                <span style={{ opacity: 0.7 }}>动作描写风格提示词（可留空用默认）</span>
                <textarea
                  className="ui-input"
                  rows={8}
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  onBlur={() => apply({ prompt })}
                  placeholder={DEFAULT_FACE_TO_FACE_ACTION_PROMPT.slice(0, 120) + "…"}
                />
              </label>
            ) : null}
          </>
        ) : null}
      </div>
    </PageShell>
  );
}
