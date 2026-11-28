// components/music/music-player.tsx — Full-screen immersive Apple Music style player
// Features: cover ambient glow, Liquid Glass ··· menu, Lossless badge modal,
// interactive volume & scrub bar, synced glow lyrics + lyric share card, credits, sleep timer.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMusicPlayer, type PlayMode } from "@/lib/music-context";
import { scrollElementWithinContainer } from "@/lib/dom-scroll";
import { kvGet, kvSet } from "@/lib/kv-db";
import { extractCoverPalette, DEFAULT_COVER_PALETTE, type CoverPalette } from "@/lib/cover-color";
import {
    getUserPlaylists, addTracksToPlaylist, removeTracksFromPlaylist, getNeteasePlayInfo,
    isNeteaseConfigured, recordTrackPlaylist, removeTrackPlaylistRecord, getTrackPlaylistId,
    getSongCommentPage, getNeteaseSongDetail,
    type NeteasePlaylist,
} from "@/lib/music-service";
import MusicCommentsPage from "./music-comments";
import MusicArtistPage from "./music-artist";
import { loadMusicBg, playerBgStyle, MUSIC_BG_EVENT, type MusicBgConfig } from "@/lib/music-bg";

const PLAY_MODE_ICONS: Record<PlayMode, { svg: string; label: string }> = {
    sequence: {
        svg: `<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
        label: "顺序播放",
    },
    shuffle: {
        svg: `<path d="M18 4l3 3-3 3M18 14l3 3-3 3M3 7h3a5 5 0 0 1 5 5 5 5 0 0 0 5 5h5M21 7h-5a5 5 0 0 0-3.16 1.13M3 17h3a5 5 0 0 0 3.16-1.13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
        label: "随机播放",
    },
    "repeat-one": {
        svg: `<path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><text x="12" y="15" text-anchor="middle" fill="currentColor" font-size="8" font-weight="bold">1</text>`,
        label: "单曲循环",
    },
};

function formatCount(value: number): string {
    if (!Number.isFinite(value) || value <= 0) return "";
    if (value >= 100000000) return `${Math.round(value / 10000000) / 10}亿`;
    if (value >= 10000) return `${Math.round(value / 1000) / 10}万`;
    return String(value);
}

type PlayerStyle = "modern" | "vinyl";
type BodyView = "cover" | "lyrics";

export default function MusicPlayer() {
    const player = useMusicPlayer();
    const progressRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [dragTime, setDragTime] = useState(0);
    const [view, setView] = useState<BodyView>("cover");
    const [playerStyle, setPlayerStyle] = useState<PlayerStyle>(() =>
        (typeof window !== "undefined" && kvGet("music-player-style") === "vinyl") ? "vinyl" : "modern");
    const [showQueue, setShowQueue] = useState(false);
    const [showComments, setShowComments] = useState(false);
    const [artistView, setArtistView] = useState<{ id: number; name: string } | null>(null);
    const [palette, setPalette] = useState<CoverPalette>(DEFAULT_COVER_PALETTE);
    const [bgCfg, setBgCfg] = useState<MusicBgConfig>(() => loadMusicBg());
    const [commentTotal, setCommentTotal] = useState(0);

    // Apple Music UI overlays
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showLosslessModal, setShowLosslessModal] = useState(false);
    const [showCreditsModal, setShowCreditsModal] = useState(false);
    const [showSleepTimerModal, setShowSleepTimerModal] = useState(false);
    const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
    const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Lyric selection & card sharing
    const [lyricSelectMode, setLyricSelectMode] = useState(false);
    const [selectedLyricIndices, setSelectedLyricIndices] = useState<number[]>([]);
    const [showLyricCardModal, setShowLyricCardModal] = useState(false);

    useEffect(() => {
        const handleBgChange = () => setBgCfg(loadMusicBg());
        window.addEventListener(MUSIC_BG_EVENT, handleBgChange);
        return () => window.removeEventListener(MUSIC_BG_EVENT, handleBgChange);
    }, []);

    useEffect(() => {
        const timers = [300, 1200, 3000].map(ms => setTimeout(() => {
            const stored = kvGet("music-player-style");
            if (stored === "vinyl" || stored === "modern") {
                setPlayerStyle(prev => (prev === stored ? prev : stored));
            }
            setBgCfg(prev => {
                const fresh = loadMusicBg();
                return JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh;
            });
        }, ms));
        return () => timers.forEach(clearTimeout);
    }, []);

    const [musicToast, setMusicToast] = useState<string | null>(null);
    const [pendingPlayTrackId, setPendingPlayTrackId] = useState<string | null>(null);
    const musicToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const musicLoadingFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const currentTime = isDragging ? dragTime : player.currentTime;
    const progress = player.duration > 0 ? Math.max(0, Math.min(1, currentTime / player.duration)) : 0;

    const formatTime = (s: number) => {
        if (!s || !isFinite(s)) return "0:00";
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m}:${sec.toString().padStart(2, "0")}`;
    };

    const clearMusicToast = useCallback(() => {
        if (musicToastTimerRef.current) clearTimeout(musicToastTimerRef.current);
        if (musicLoadingFallbackRef.current) clearTimeout(musicLoadingFallbackRef.current);
        musicToastTimerRef.current = null;
        musicLoadingFallbackRef.current = null;
        setMusicToast(null);
        setPendingPlayTrackId(null);
    }, []);

    const showMusicToast = useCallback((text: string, duration = 2000) => {
        if (musicToastTimerRef.current) clearTimeout(musicToastTimerRef.current);
        if (musicLoadingFallbackRef.current) clearTimeout(musicLoadingFallbackRef.current);
        musicToastTimerRef.current = null;
        musicLoadingFallbackRef.current = null;
        setPendingPlayTrackId(null);
        setMusicToast(text);
        if (duration > 0) {
            musicToastTimerRef.current = setTimeout(() => {
                setMusicToast(null);
                musicToastTimerRef.current = null;
            }, duration);
        }
    }, []);

    const beginMusicLoadingToast = useCallback((trackId: string) => {
        if (musicToastTimerRef.current) clearTimeout(musicToastTimerRef.current);
        if (musicLoadingFallbackRef.current) clearTimeout(musicLoadingFallbackRef.current);
        musicToastTimerRef.current = null;
        setPendingPlayTrackId(trackId);
        setMusicToast("加载音乐中...");
        musicLoadingFallbackRef.current = setTimeout(() => {
            setMusicToast(null);
            setPendingPlayTrackId(null);
            musicLoadingFallbackRef.current = null;
        }, 8000);
    }, []);

    useEffect(() => {
        if (!pendingPlayTrackId || player.currentTrack?.id !== pendingPlayTrackId) return;
        clearMusicToast();
    }, [clearMusicToast, pendingPlayTrackId, player.currentTrack?.id]);

    useEffect(() => () => {
        if (musicToastTimerRef.current) clearTimeout(musicToastTimerRef.current);
        if (musicLoadingFallbackRef.current) clearTimeout(musicLoadingFallbackRef.current);
        if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    }, []);

    // ── Sleep timer ──
    const setSleepTimer = useCallback((minutes: number | null) => {
        if (sleepTimerRef.current) {
            clearTimeout(sleepTimerRef.current);
            sleepTimerRef.current = null;
        }
        setSleepTimerMinutes(minutes);
        setShowSleepTimerModal(false);
        if (minutes === null) {
            showMusicToast("已关闭睡眠定时");
            return;
        }
        sleepTimerRef.current = setTimeout(() => {
            player.pause();
            setSleepTimerMinutes(null);
            sleepTimerRef.current = null;
        }, minutes * 60 * 1000);
        showMusicToast(`将在 ${minutes} 分钟后暂停播放`);
    }, [player, showMusicToast]);

    // ── Ambient palette from cover art ──
    const coverUrl = player.currentTrack?.coverUrl;
    useEffect(() => {
        let cancelled = false;
        extractCoverPalette(coverUrl).then(p => { if (!cancelled) setPalette(p); });
        return () => { cancelled = true; };
    }, [coverUrl]);

    // ── Comment count & reset per track ──
    const isNeteaseTrack = player.currentTrack?.id?.startsWith("netease_") ?? false;
    const neteaseId = isNeteaseTrack ? parseInt(player.currentTrack!.id.replace("netease_", ""), 10) : 0;

    useEffect(() => {
        setCommentTotal(0);
        setShowComments(false);
        setArtistView(null);
        setLyricSelectMode(false);
        setSelectedLyricIndices([]);
        if (!neteaseId || !isNeteaseConfigured()) return;
        let cancelled = false;
        getSongCommentPage(neteaseId, 0, 1).then(page => {
            if (!cancelled) setCommentTotal(page.total);
        });
        return () => { cancelled = true; };
    }, [neteaseId]);

    const getTimeFromEvent = useCallback((clientX: number) => {
        const bar = progressRef.current;
        if (!bar || !player.duration) return 0;
        const rect = bar.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        return ratio * player.duration;
    }, [player.duration]);

    const handleProgressDown = useCallback((e: React.PointerEvent) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        const time = getTimeFromEvent(e.clientX);
        setDragTime(time);
        setIsDragging(true);
    }, [getTimeFromEvent]);

    const handleProgressMove = useCallback((e: React.PointerEvent) => {
        if (!isDragging) return;
        setDragTime(getTimeFromEvent(e.clientX));
    }, [isDragging, getTimeFromEvent]);

    const handleProgressUp = useCallback((e: React.PointerEvent) => {
        if (!isDragging) return;
        const time = getTimeFromEvent(e.clientX);
        setDragTime(time);
        player.seek(time);
        setIsDragging(false);
    }, [isDragging, getTimeFromEvent, player]);

    const cyclePlayMode = useCallback(() => {
        const modes: PlayMode[] = ["sequence", "shuffle", "repeat-one"];
        const idx = modes.indexOf(player.playMode);
        const nextMode = modes[(idx + 1) % modes.length];
        player.setPlayMode(nextMode);
        showMusicToast(`播放模式：${PLAY_MODE_ICONS[nextMode].label}`, 1500);
    }, [player, showMusicToast]);

    const togglePlayerStyle = useCallback(() => {
        setPlayerStyle(prev => {
            const next: PlayerStyle = prev === "modern" ? "vinyl" : "modern";
            try { kvSet("music-player-style", next); } catch { /* ignore */ }
            showMusicToast(next === "vinyl" ? "已切换为黑胶唱片样式" : "已切换为 Apple Music 封面样式");
            return next;
        });
    }, [showMusicToast]);

    // ── Parse LRC lyrics ──
    const parsedLyrics = useRef<{ time: number; text: string }[]>([]);
    const [activeLyricIdx, setActiveLyricIdx] = useState(-1);
    const lyricsContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const lrc = player.currentTrack?.lyrics || "";
        if (!lrc) {
            parsedLyrics.current = [];
            return;
        }
        const lines: { time: number; text: string }[] = [];
        for (const line of lrc.split("\n")) {
            const match = line.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
            if (match) {
                const mins = parseInt(match[1], 10);
                const secs = parseFloat(match[2]);
                lines.push({ time: mins * 60 + secs, text: match[3].trim() });
            }
        }
        lines.sort((a, b) => a.time - b.time);
        parsedLyrics.current = lines;
    }, [player.currentTrack?.lyrics]);

    useEffect(() => {
        const lyrics = parsedLyrics.current;
        if (lyrics.length === 0) { setActiveLyricIdx(-1); return; }
        let idx = -1;
        for (let i = lyrics.length - 1; i >= 0; i--) {
            if (player.currentTime >= lyrics[i].time) {
                idx = i;
                break;
            }
        }
        setActiveLyricIdx(idx);
    }, [player.currentTime]);

    // Auto-scroll lyrics when not selecting
    useEffect(() => {
        if (view !== "lyrics" || lyricSelectMode || activeLyricIdx < 0 || !lyricsContainerRef.current) return;
        const el = lyricsContainerRef.current.children[activeLyricIdx] as HTMLElement;
        if (el) scrollElementWithinContainer(lyricsContainerRef.current, el, { behavior: "smooth", block: "center" });
    }, [activeLyricIdx, view, lyricSelectMode]);

    const handleLyricClick = useCallback((idx: number, e: React.MouseEvent) => {
        e.stopPropagation();
        if (lyricSelectMode) {
            setSelectedLyricIndices(prev => {
                if (prev.includes(idx)) return prev.filter(i => i !== idx);
                if (prev.length >= 6) {
                    showMusicToast("最多选择 6 句歌词");
                    return prev;
                }
                return [...prev, idx].sort((a, b) => a - b);
            });
            return;
        }
        const line = parsedLyrics.current[idx];
        if (line) player.seek(line.time);
    }, [lyricSelectMode, player, showMusicToast]);

    const [liked, setLiked] = useState(false);
    const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
    const [playlists, setPlaylists] = useState<NeteasePlaylist[]>([]);
    const [loadingPlaylists, setLoadingPlaylists] = useState(false);
    const [addResult, setAddResult] = useState<{ ok: boolean; message: string } | null>(null);

    useEffect(() => {
        setLiked(player.currentTrack?.liked ?? false);
    }, [player.currentTrack?.id, player.currentTrack?.liked]);

    useEffect(() => {
        if (!addResult) return;
        const t = setTimeout(() => setAddResult(null), 2000);
        return () => clearTimeout(t);
    }, [addResult]);

    const handleLike = useCallback(async () => {
        if (!player.currentTrack) return;
        const newLiked = !liked;
        setLiked(newLiked);
        if (newLiked) {
            if (isNeteaseTrack && isNeteaseConfigured()) {
                setShowPlaylistPicker(true);
                setLoadingPlaylists(true);
                getUserPlaylists().then(p => { setPlaylists(p); setLoadingPlaylists(false); });
            } else {
                showMusicToast("已添加到喜爱歌曲");
            }
        } else {
            if (isNeteaseTrack && neteaseId) {
                const pid = getTrackPlaylistId(neteaseId);
                if (pid) {
                    const result = await removeTracksFromPlaylist(pid, [neteaseId]);
                    removeTrackPlaylistRecord(neteaseId);
                    setAddResult(result);
                }
            }
        }
    }, [liked, player.currentTrack, isNeteaseTrack, neteaseId, showMusicToast]);

    const openPlaylistPicker = useCallback(() => {
        setShowMoreMenu(false);
        if (!isNeteaseTrack || !isNeteaseConfigured()) {
            showMusicToast("本地歌曲暂不支持云端歌单收藏");
            return;
        }
        setShowPlaylistPicker(true);
        setLoadingPlaylists(true);
        getUserPlaylists().then(p => { setPlaylists(p); setLoadingPlaylists(false); });
    }, [isNeteaseTrack, showMusicToast]);

    const handleAddToPlaylist = useCallback(async (playlist: NeteasePlaylist) => {
        if (!neteaseId) return;
        const result = await addTracksToPlaylist(playlist.id, [neteaseId]);
        if (result.ok) {
            recordTrackPlaylist(neteaseId, playlist.id);
        }
        setAddResult(result);
        setShowPlaylistPicker(false);
    }, [neteaseId]);

    const openShareViaChat = useCallback((customTitle?: string) => {
        if (!player.currentTrack) return;
        setShowMoreMenu(false);
        setShowLyricCardModal(false);
        window.dispatchEvent(new CustomEvent("open-mini-chat", {
            detail: {
                share: {
                    type: "music",
                    title: customTitle || player.currentTrack.title,
                    artist: player.currentTrack.artist,
                },
            },
        }));
    }, [player.currentTrack]);

    const openMiniChat = useCallback(() => {
        setShowMoreMenu(false);
        window.dispatchEvent(new CustomEvent("open-mini-chat"));
    }, []);

    const openArtistPage = useCallback(async () => {
        setShowMoreMenu(false);
        if (!player.currentTrack) return;
        if (!isNeteaseTrack || !isNeteaseConfigured()) {
            showMusicToast("本地歌曲暂无歌手主页");
            return;
        }
        const detail = await getNeteaseSongDetail(neteaseId);
        const first = detail?.artistList?.[0];
        if (!first) {
            showMusicToast("没有找到歌手信息");
            return;
        }
        setArtistView(first);
    }, [player.currentTrack, isNeteaseTrack, neteaseId, showMusicToast]);

    const enterLyricShareMode = useCallback(() => {
        setShowMoreMenu(false);
        if (parsedLyrics.current.length === 0) {
            showMusicToast("当前歌曲暂无歌词");
            return;
        }
        setView("lyrics");
        setLyricSelectMode(true);
        setSelectedLyricIndices(activeLyricIdx >= 0 ? [activeLyricIdx] : [0]);
    }, [activeLyricIdx, showMusicToast]);

    const track = player.currentTrack;

    const getAdjacentTrack = (direction: "prev" | "next") => {
        if (player.queue.length === 0 || !player.currentTrack) return null;
        const idx = player.queue.findIndex(t => t.id === player.currentTrack!.id);
        if (idx < 0) return null;
        if (player.playMode === "shuffle") {
            return player.queue[Math.floor(Math.random() * player.queue.length)] ?? null;
        }
        const offset = direction === "next" ? 1 : -1;
        const nextIdx = (idx + offset + player.queue.length) % player.queue.length;
        return player.queue[nextIdx] ?? null;
    };

    const handleSwitchToTrack = useCallback(async (target: typeof player.currentTrack) => {
        if (!target) return;
        if (target.id.startsWith("netease_")) {
            beginMusicLoadingToast(target.id);
            const nid = parseInt(target.id.replace("netease_", ""), 10);
            const info = await getNeteasePlayInfo(nid);
            if (!info.url) {
                showMusicToast(info.reason || "加载失败，请稍后重试", 2600);
                return;
            }
            player.playUrl(info.url, target);
            if (info.trial) showMusicToast("VIP 歌曲，当前播放 30 秒试听", 2600);
            return;
        }
        player.playTrack(target);
    }, [beginMusicLoadingToast, player, showMusicToast]);

    const handlePrev = useCallback(() => {
        const target = getAdjacentTrack("prev");
        if (target?.id.startsWith("netease_")) {
            void handleSwitchToTrack(target);
            return;
        }
        player.prev();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [handleSwitchToTrack, player]);

    const handleNext = useCallback(() => {
        const target = getAdjacentTrack("next");
        if (target?.id.startsWith("netease_")) {
            void handleSwitchToTrack(target);
            return;
        }
        player.next();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [handleSwitchToTrack, player]);

    const selectedLyricsText = useMemo(() => {
        return selectedLyricIndices
            .map(i => parsedLyrics.current[i]?.text)
            .filter(Boolean)
            .join("\n");
    }, [selectedLyricIndices]);

    if (!track) return null;

    const hasLyrics = parsedLyrics.current.length > 0;
    const modeInfo = PLAY_MODE_ICONS[player.playMode];
    const customBg = playerBgStyle(bgCfg);
    const ambientVars = {
        "--mp-c1": palette[0],
        "--mp-c2": palette[1],
        "--mp-c3": palette[2],
        ...(customBg || {}),
    } as React.CSSProperties;

    return (
        <div className="music-player mp-lumen mp-apple" style={ambientVars}>
            {musicToast && (
                <div className="music-toast-overlay">
                    <div className="music-toast-chip">
                        {musicToast === "加载音乐中..." ? (
                            <span className="ui-loading-toast-content">
                                <span className="ui-loading-spinner" />
                                <span>{musicToast}</span>
                            </span>
                        ) : musicToast}
                    </div>
                </div>
            )}

            {/* Ambient flowing background tinted by cover colors */}
            <div className="mp-ambient" aria-hidden="true">
                {!customBg && (
                    <>
                        <i className="mp-blob mp-blob-1" />
                        <i className="mp-blob mp-blob-2" />
                        <i className="mp-blob mp-blob-3" />
                    </>
                )}
                <span className="mp-grain" />
                <span className="mp-vignette" />
            </div>

            {/* Header */}
            <div className="mp-top">
                <button className="music-player-close mp-jelly-btn" onClick={player.closeFullPlayer} title="收起">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 9l6 6 6-6" />
                    </svg>
                </button>

                {view === "lyrics" ? (
                    <div className="mp-am-lyrics-head">
                        <div className="mp-am-lyrics-thumb">
                            {track.coverUrl ? <img src={track.coverUrl} alt="" /> : (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                                </svg>
                            )}
                        </div>
                        <div className="mp-am-lyrics-meta">
                            <div className="mp-am-lyrics-title">{track.title}</div>
                            <button className="mp-am-lyrics-artist" onClick={openArtistPage}>
                                {track.artist || "未知歌手"}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="mp-am-grabber" onClick={player.closeFullPlayer} aria-hidden="true" />
                )}

                <div className="mp-top-actions">
                    <button className="music-player-ctrl-btn mp-top-btn mp-jelly-btn" onClick={openMiniChat} title="聊天小窗 / 一起听">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                    </button>
                    {view === "lyrics" && (
                        <button
                            className={`music-player-ctrl-btn mp-top-btn mp-jelly-btn ${lyricSelectMode ? "is-active" : ""}`}
                            onClick={() => {
                                if (lyricSelectMode) {
                                    setLyricSelectMode(false);
                                    setSelectedLyricIndices([]);
                                } else {
                                    enterLyricShareMode();
                                }
                            }}
                            title={lyricSelectMode ? "退出选择" : "分享歌词"}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                                <polyline points="16 6 12 2 8 6" />
                                <line x1="12" y1="2" x2="12" y2="15" />
                            </svg>
                        </button>
                    )}
                </div>
            </div>

            {/* Body — cover / vinyl / Apple Music glow lyrics */}
            <div className="mp-body">
                {view === "lyrics" ? (
                    <div className="mp-lyrics-wrap" onClick={() => { if (!lyricSelectMode) setView("cover"); }}>
                        {lyricSelectMode && (
                            <div className="mp-am-lyric-select-bar" onClick={e => e.stopPropagation()}>
                                <span>{selectedLyricIndices.length > 0 ? `已选 ${selectedLyricIndices.length} 句` : "轻点选择歌词来分享"}</span>
                                <button onClick={() => { setLyricSelectMode(false); setSelectedLyricIndices([]); }}>取消</button>
                            </div>
                        )}
                        {hasLyrics ? (
                            <div className={`mp-lyrics ${lyricSelectMode ? "is-selecting" : ""}`} ref={lyricsContainerRef}>
                                {parsedLyrics.current.map((line, i) => {
                                    const dist = Math.abs(i - activeLyricIdx);
                                    const isSelected = selectedLyricIndices.includes(i);
                                    return (
                                        <div
                                            key={i}
                                            className={`mp-lyric-line ${isSelected ? "is-selected" : ""}`}
                                            {...(i === activeLyricIdx ? { "data-active": "" } : dist === 1 ? { "data-near": "" } : {})}
                                            onClick={(e) => handleLyricClick(i, e)}
                                        >
                                            {line.text || " "}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="mp-lyrics mp-lyrics-empty">
                                <div className="mp-lyric-line" data-active="">暂无歌词</div>
                            </div>
                        )}
                        {lyricSelectMode && selectedLyricIndices.length > 0 && (
                            <div className="mp-am-lyric-share-dock" onClick={e => e.stopPropagation()}>
                                <button className="mp-am-lyric-share-btn mp-jelly-btn" onClick={() => setShowLyricCardModal(true)}>
                                    保存/预览歌词卡片
                                </button>
                                <button className="mp-am-lyric-share-btn is-primary mp-jelly-btn" onClick={() => openShareViaChat(`${track.title} — 「${selectedLyricsText.replace(/\n/g, " / ")}」`)}>
                                    分享到聊天
                                </button>
                            </div>
                        )}
                    </div>
                ) : playerStyle === "vinyl" ? (
                    <div className="music-player-vinyl-area" onClick={() => setView("lyrics")}>
                        <div className="music-player-vinyl-glow" />
                        <div className="music-player-vinyl" {...(player.isPlaying ? { "data-spinning": "" } : {})}>
                            <div className="music-player-vinyl-groove music-player-vinyl-groove-1" />
                            <div className="music-player-vinyl-groove music-player-vinyl-groove-2" />
                            <div className="music-player-vinyl-groove music-player-vinyl-groove-3" />
                            <div className="music-player-vinyl-center">
                                {track.coverUrl ? (
                                    <img src={track.coverUrl} alt="" className="music-player-vinyl-cover" />
                                ) : (
                                    <div className="music-player-vinyl-cover-placeholder">
                                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                                            <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                                        </svg>
                                    </div>
                                )}
                            </div>
                            <div className="music-player-vinyl-dot" />
                        </div>
                        <div className="music-player-tonearm" {...(player.isPlaying ? { "data-playing": "" } : {})}>
                            <div className="music-player-tonearm-pivot" />
                            <div className="music-player-tonearm-arm" />
                            <div className="music-player-tonearm-joint" />
                            <div className="music-player-tonearm-head" />
                        </div>
                    </div>
                ) : (
                    <div className="mp-cover-area" onClick={() => { if (hasLyrics) setView("lyrics"); }}>
                        <div className="mp-cover" {...(player.isPlaying ? {} : { "data-paused": "" })}>
                            {track.coverUrl ? (
                                <img src={track.coverUrl} alt="" />
                            ) : (
                                <div className="mp-cover-placeholder">
                                    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1">
                                        <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                                    </svg>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Apple Music Song Info Row (in Cover view) */}
            {view === "cover" && (
                <div className="mp-am-info-row">
                    <div className="mp-am-info-text">
                        <div className="mp-am-title">{track.title}</div>
                        <button className="mp-am-artist" onClick={openArtistPage}>
                            <span>{track.artist || "未知歌手"}</span>
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="m9 5 7 7-7 7" /></svg>
                        </button>
                    </div>
                    <div className="mp-am-info-actions">
                        <button
                            className={`mp-am-circle-btn mp-jelly-btn ${liked ? "is-liked" : ""}`}
                            onClick={handleLike}
                            title={liked ? "已喜爱" : "喜爱"}
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
                                <path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" />
                            </svg>
                        </button>
                        <button
                            className="mp-am-circle-btn mp-jelly-btn"
                            onClick={() => setShowMoreMenu(true)}
                            title="更多选项"
                        >
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                                <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
                            </svg>
                        </button>
                    </div>
                </div>
            )}

            {/* Apple Music Sleek Progress Bar + Lossless Pill */}
            <div className="mp-progress-area mp-am-progress-area">
                <div
                    ref={progressRef}
                    className={`mp-am-track ${isDragging ? "is-dragging" : ""}`}
                    onPointerDown={handleProgressDown}
                    onPointerMove={handleProgressMove}
                    onPointerUp={handleProgressUp}
                    onPointerCancel={handleProgressUp}
                >
                    <div className="mp-am-track-bg" />
                    <div className="mp-am-track-fill" style={{ width: `${progress * 100}%` }} />
                </div>
                <div className="mp-times mp-am-times">
                    <span>{formatTime(currentTime)}</span>
                    <button
                        type="button"
                        className="mp-am-lossless-badge mp-jelly-btn"
                        onClick={() => setShowLosslessModal(true)}
                        title="音频质量"
                    >
                        <svg width="13" height="9" viewBox="0 0 24 16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                            <path d="M2 8c2-5 4-5 6 0s4 5 6 0 4-5 6 0" />
                        </svg>
                        <span>无损</span>
                    </button>
                    <span>-{formatTime(Math.max(0, player.duration - currentTime))}</span>
                </div>
            </div>

            {/* Playback Controls */}
            <div className="mp-controls mp-am-controls">
                <button className="music-player-ctrl-btn mp-ctrl mp-jelly-btn" onClick={handlePrev} title="上一首">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                    </svg>
                </button>
                <button className="music-player-ctrl-btn mp-ctrl-play mp-jelly-btn" onClick={player.togglePlay} title={player.isPlaying ? "暂停" : "播放"}>
                    {player.isPlaying ? (
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="currentColor">
                            <rect x="6" y="4" width="4.2" height="16" rx="1.4" />
                            <rect x="13.8" y="4" width="4.2" height="16" rx="1.4" />
                        </svg>
                    ) : (
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M8 5.2v13.6a1 1 0 0 0 1.52.85l10.6-6.8a1 1 0 0 0 0-1.7L9.52 4.35A1 1 0 0 0 8 5.2z" />
                        </svg>
                    )}
                </button>
                <button className="music-player-ctrl-btn mp-ctrl mp-jelly-btn" onClick={handleNext} title="下一首">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 18l8.5-6L6 6v12zm8.5 0h2V6h-2v12z" />
                    </svg>
                </button>
            </div>

            {/* Volume Slider */}
            <div className="mp-am-volume-row">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" opacity="0.65">
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                </svg>
                <input
                    type="range"
                    className="mp-am-volume-slider"
                    min={0}
                    max={1}
                    step={0.01}
                    value={player.volume}
                    onChange={(e) => player.setVolume(parseFloat(e.target.value))}
                    aria-label="音量"
                />
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" opacity="0.75">
                    <path d="M11 5L6 9H2v6h4l5 4V5zm4.54 3.46a5 5 0 0 1 0 7.07l-1.41-1.41a3 3 0 0 0 0-4.24l1.41-1.42zm2.83-2.83a9 9 0 0 1 0 12.73l-1.41-1.41a7 7 0 0 0 0-9.9l1.41-1.42z" />
                </svg>
            </div>

            {/* Bottom 3-button dock: Lyrics / PlayMode / Queue */}
            <div className="mp-am-bottom-bar">
                <button
                    className={`mp-am-bottom-btn mp-jelly-btn ${view === "lyrics" ? "is-active" : ""}`}
                    onClick={() => {
                        if (view === "lyrics") {
                            setView("cover");
                            setLyricSelectMode(false);
                        } else {
                            setView("lyrics");
                        }
                    }}
                    title="歌词"
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L4 21l1.5-4.3A8.5 8.5 0 1 1 21 12z" />
                        <path d="M9 10h6M9 13.5h4" />
                    </svg>
                </button>
                <button
                    className="mp-am-bottom-btn mp-jelly-btn"
                    onClick={cyclePlayMode}
                    title={modeInfo.label}
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: modeInfo.svg }} />
                </button>
                <button
                    className="mp-am-bottom-btn mp-jelly-btn"
                    onClick={() => setShowQueue(true)}
                    disabled={player.queue.length === 0}
                    title="待播清单"
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                        <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                    </svg>
                </button>
            </div>

            {/* Liquid Glass ··· More Menu */}
            {showMoreMenu && (
                <div className="mp-am-menu-overlay" onClick={() => setShowMoreMenu(false)}>
                    <div className="mp-am-menu" onClick={e => e.stopPropagation()}>
                        <div className="mp-am-menu-quick">
                            <button className="mp-am-menu-quick-btn mp-jelly-btn" onClick={openPlaylistPicker}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                                <span>添加</span>
                            </button>
                            <button className={`mp-am-menu-quick-btn mp-jelly-btn ${liked ? "is-liked" : ""}`} onClick={() => { setShowMoreMenu(false); void handleLike(); }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" /></svg>
                                <span>{liked ? "已喜爱" : "喜爱"}</span>
                            </button>
                            <button className="mp-am-menu-quick-btn mp-jelly-btn" onClick={() => openShareViaChat()}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
                                </svg>
                                <span>分享</span>
                            </button>
                        </div>

                        <div className="mp-am-menu-list">
                            <button className="mp-am-menu-item" onClick={openPlaylistPicker}>
                                <span>添加到播放列表...</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={enterLyricShareMode}>
                                <span>分享歌词...</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={() => { setShowMoreMenu(false); setShowCreditsModal(true); }}>
                                <span>查看制作人员</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={openArtistPage}>
                                <span>前往艺人：{track.artist || "未知歌手"}</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={() => {
                                setShowMoreMenu(false);
                                if (!isNeteaseTrack) { showMusicToast("本地歌曲暂无评论区"); return; }
                                setShowComments(true);
                            }}>
                                <span>歌曲评论{commentTotal > 0 ? ` (${formatCount(commentTotal)})` : ""}</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={() => { setShowMoreMenu(false); setShowSleepTimerModal(true); }}>
                                <span>睡眠定时{sleepTimerMinutes ? ` (${sleepTimerMinutes}分钟)` : ""}</span>
                            </button>
                            <button className="mp-am-menu-item" onClick={() => { setShowMoreMenu(false); togglePlayerStyle(); }}>
                                <span>{playerStyle === "vinyl" ? "切回 Apple Music 封面" : "切换黑胶唱片样式"}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Lossless Quality Modal */}
            {showLosslessModal && (
                <div className="mp-am-dialog-overlay" onClick={() => setShowLosslessModal(false)}>
                    <div className="mp-am-lossless-dialog" onClick={e => e.stopPropagation()}>
                        <div className="mp-am-lossless-wave">
                            <svg width="46" height="30" viewBox="0 0 46 30" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
                                <path d="M3 15c4-11 8-11 12 0s8 11 12 0 8-11 12 0" />
                                <path d="M7 15c4-7 7-7 11 0s7 7 11 0 7-7 11 0" opacity="0.5" />
                            </svg>
                        </div>
                        <div className="mp-am-lossless-title">无损</div>
                        <div className="mp-am-lossless-sub">24 位/44.1 kHz ALAC</div>
                        <div className="mp-am-lossless-actions">
                            <button className="mp-am-dialog-btn mp-jelly-btn" onClick={() => setShowLosslessModal(false)}>好</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Credits Modal */}
            {showCreditsModal && (
                <div className="mp-am-dialog-overlay" onClick={() => setShowCreditsModal(false)}>
                    <div className="mp-am-sheet-dialog" onClick={e => e.stopPropagation()}>
                        <div className="mp-am-sheet-header">
                            <span>制作人员与歌曲信息</span>
                            <button onClick={() => setShowCreditsModal(false)}>完成</button>
                        </div>
                        <div className="mp-am-credits-list">
                            <div><b>曲目</b><span>{track.title}</span></div>
                            <div><b>表演者</b><span>{track.artist || "未知歌手"}</span></div>
                            <div><b>时长</b><span>{formatTime(player.duration || track.duration)}</span></div>
                            <div><b>音频格式</b><span>无损 · 24 位/44.1 kHz</span></div>
                            <div><b>来源</b><span>{isNeteaseTrack ? "云端曲库" : "本地音乐库"}</span></div>
                        </div>
                    </div>
                </div>
            )}

            {/* Sleep Timer Modal */}
            {showSleepTimerModal && (
                <div className="mp-am-dialog-overlay" onClick={() => setShowSleepTimerModal(false)}>
                    <div className="mp-am-sheet-dialog" onClick={e => e.stopPropagation()}>
                        <div className="mp-am-sheet-header">
                            <span>睡眠定时</span>
                            <button onClick={() => setShowSleepTimerModal(false)}>关闭</button>
                        </div>
                        <div className="mp-am-timer-options">
                            {[15, 30, 45, 60].map(m => (
                                <button key={m} className={sleepTimerMinutes === m ? "is-active" : ""} onClick={() => setSleepTimer(m)}>
                                    {m} 分钟后暂停
                                </button>
                            ))}
                            {sleepTimerMinutes !== null && (
                                <button className="is-danger" onClick={() => setSleepTimer(null)}>关闭定时</button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Lyric Card Preview Modal */}
            {showLyricCardModal && (
                <div className="mp-am-dialog-overlay" onClick={() => setShowLyricCardModal(false)}>
                    <div className="mp-am-lyric-card-dialog" onClick={e => e.stopPropagation()}>
                        <div className="mp-am-lyric-card" style={ambientVars}>
                            <div className="mp-am-lyric-card-head">
                                {track.coverUrl && <img src={track.coverUrl} alt="" />}
                                <div>
                                    <b>{track.title}</b>
                                    <span>{track.artist || "未知歌手"}</span>
                                </div>
                            </div>
                            <div className="mp-am-lyric-card-body">
                                {selectedLyricsText}
                            </div>
                            <div className="mp-am-lyric-card-foot">Apple Music · 歌词分享</div>
                        </div>
                        <div className="mp-am-lyric-card-actions">
                            <button className="mp-am-dialog-btn mp-jelly-btn" onClick={() => {
                                void navigator.clipboard?.writeText(`「${selectedLyricsText}」\n—— ${track.title} · ${track.artist}`).catch(() => undefined);
                                showMusicToast("歌词已复制到剪贴板");
                                setShowLyricCardModal(false);
                            }}>复制文本</button>
                            <button className="mp-am-dialog-btn is-primary mp-jelly-btn" onClick={() => openShareViaChat(`${track.title} — 「${selectedLyricsText.replace(/\n/g, " / ")}」`)}>分享到聊天</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Queue drawer */}
            {showQueue && (
                <div className="music-queue-overlay" onClick={() => setShowQueue(false)}>
                    <div className="music-queue-drawer" onClick={e => e.stopPropagation()}>
                        <div className="music-queue-header">
                            <span>待播清单</span>
                            <span className="music-queue-count">{player.queue.length}首</span>
                            <button className="music-playlist-picker-close" onClick={() => setShowQueue(false)}>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                            </button>
                        </div>
                        <div className="music-queue-list">
                            {player.queue.map((t, idx) => {
                                const isCurrent = t.id === track.id;
                                return (
                                    <div
                                        key={t.id}
                                        className="music-queue-item"
                                        role="button"
                                        tabIndex={0}
                                        {...(isCurrent ? { "data-current": "" } : {})}
                                        onClick={() => { void handleSwitchToTrack(t); }}
                                    >
                                        <span className="music-queue-item-idx">{idx + 1}</span>
                                        <div className="music-queue-item-info">
                                            <div className="music-queue-item-title">{t.title}</div>
                                            <div className="music-queue-item-artist">{t.artist}</div>
                                        </div>
                                        {isCurrent && player.isPlaying && (
                                            <div className="music-wave music-queue-wave">{[0, 1, 2].map(i => <span key={i} className="music-wave-bar" style={{ animationDelay: `${i * 0.15}s` }} />)}</div>
                                        )}
                                        {!isCurrent && (
                                            <button
                                                className="music-queue-item-del"
                                                onClick={e => { e.stopPropagation(); player.removeFromQueue(t.id); }}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* Playlist picker overlay */}
            {showPlaylistPicker && (
                <div className="music-playlist-picker-overlay" onClick={() => setShowPlaylistPicker(false)}>
                    <div className="music-playlist-picker" onClick={e => e.stopPropagation()}>
                        <div className="music-playlist-picker-header">
                            <span>添加到播放列表</span>
                            <button className="music-playlist-picker-close" onClick={() => setShowPlaylistPicker(false)}>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                            </button>
                        </div>
                        <div className="music-playlist-picker-list">
                            {loadingPlaylists ? (
                                <div className="music-playlist-picker-loading">加载歌单...</div>
                            ) : playlists.length === 0 ? (
                                <div className="music-playlist-picker-loading">没有找到歌单</div>
                            ) : playlists.map(pl => (
                                <button key={pl.id} className="music-playlist-picker-item" onClick={() => handleAddToPlaylist(pl)}>
                                    <img src={pl.coverUrl} alt="" className="music-playlist-picker-cover" />
                                    <div className="music-playlist-picker-info">
                                        <div className="music-playlist-picker-name">{pl.name}</div>
                                        <div className="music-playlist-picker-count">{pl.trackCount}首</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Comments overlay */}
            {showComments && neteaseId > 0 && (
                <MusicCommentsPage
                    songId={neteaseId}
                    title={track.title}
                    artist={track.artist}
                    coverUrl={track.coverUrl}
                    onClose={() => setShowComments(false)}
                />
            )}

            {/* Artist overlay */}
            {artistView && (
                <MusicArtistPage
                    artistId={artistView.id}
                    artistName={artistView.name}
                    onClose={() => setArtistView(null)}
                />
            )}

            {/* Add result toast */}
            {addResult && (
                <div className={`music-toast ${addResult.ok ? "music-toast-ok" : "music-toast-err"}`}>
                    {addResult.ok ? "✓ " : "✗ "}{addResult.message}
                </div>
            )}
        </div>
    );
}
