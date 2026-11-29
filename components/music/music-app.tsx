// components/music/music-app.tsx — Complete Apple Music (iOS 26 Liquid Glass) rebuild
// Features: Auto Light/Dark, Dynamic Morphing Liquid Glass Dock, Home/Discover/Radio/Library/Search,
// Apple Music Replay (音乐回忆), Playlist & Album grids, Local library, and full cross-app linkages.
"use client";

import { useState, useEffect, useRef, useCallback, useMemo, type ReactNode } from "react";
import {
    loadAllTracks, saveTrack, deleteTrack,
    generateTrackId, parseFilename, getAudioDuration,
    type MusicTrack,
} from "@/lib/music-storage";
import { useMusicControls, type MusicControlsValue } from "@/lib/music-context";
import { SessionCustomCSS } from "@/components/ui/session-custom-css";
import {
    isNeteaseConfigured, loadMusicApiConfig, saveMusicApiConfig,
    searchNetease, getNeteasePlayInfo, getNeteaseLyrics, getNeteaseSongDetail,
    testNeteaseConnection, getQrKey, getQrImage, checkQrStatus, checkLoginStatus,
    getUserPlaylists, getPlaylistTracks, saveNeteaseCookie, clearNeteaseCookie,
    getDailyRecommendSongs, getHotSearchDetail, getPersonalizedPlaylists,
    getRecommendResource, getToplists, getUserRecordWithCounts,
    getPlaylistDetail, getUserDetail, subscribePlaylist,
    getDjSublist, getDjPrograms, getAlbumSublist, getAlbumTracks,
    getRecentSongs, getIntelligenceList,
    type NeteaseHotSearch, type NeteaseSearchResult,
    type NeteasePlaylist, type NeteaseToplist, type MusicApiConfig,
    type NeteasePlaylistDetail, type NeteaseUserDetail, type NeteasePlayRecord,
    type NeteaseDjRadio, type NeteaseDjProgram, type NeteaseAlbumSub,
} from "@/lib/music-service";
import { clearMusicCloudSyncData } from "@/lib/chat-engine";
import MusicCommentsPage from "./music-comments";
import {
    loadMusicBg, saveMusicBg, clearMusicBg, fileToCompressedDataUrl, appBgStyle,
    MUSIC_BG_EVENT, type MusicBgConfig, type MusicPlayerBgMode,
} from "@/lib/music-bg";
import { MUSIC_CSS_EXAMPLE } from "@/lib/css-examples";
import CSSSchemeBar from "@/components/ui/css-scheme-picker";
import { kvGet, kvSet, kvRemove } from "@/lib/kv-db";


function AppleLogo({ size = 12 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline-block", verticalAlign: "-1px", marginRight: 2 }} aria-hidden="true">
            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.67-.81 1.12-1.94.99-3.08-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1.01 2.96 1.07.08 2.17-.53 2.84-1.33z" />
        </svg>
    );
}

type Props = {
    onClose: () => void;
    /** 合并功能补齐：一起听入口透传。 */
    initialTogether?: boolean;
    listeningSessionId?: string;
    headerAccessory?: import("react").ReactNode;
};
type TabId = "home" | "discover" | "radio" | "library" | "search";
type LibrarySub = "root" | "playlists" | "artists" | "albums" | "local" | "recent";

const BROWSE_GENRES = [
    { id: "pop", label: "华语流行", query: "华语流行 热歌", gradient: "linear-gradient(135deg, #fa243c, #ff6b81)" },
    { id: "chill", label: "轻音乐 · 专注", query: "纯音乐 轻音乐 治愈", gradient: "linear-gradient(135deg, #2d8cff, #5ac8fa)" },
    { id: "rnb", label: "R&B / 灵魂", query: "R&B 灵魂乐", gradient: "linear-gradient(135deg, #af52de, #ff6482)" },
    { id: "indie", label: "独立音乐", query: "独立音乐 民谣", gradient: "linear-gradient(135deg, #ff9500, #ffcc00)" },
    { id: "acg", label: "ACG / 日系", query: "日语 ACG 动漫", gradient: "linear-gradient(135deg, #34c759, #30d158)" },
    { id: "kpop", label: "K-Pop 精选", query: "KPOP 韩语热歌", gradient: "linear-gradient(135deg, #5856d6, #af52de)" },
];

const MOOD_CARDS = [
    { id: "focus", title: "凝神专注", sub: "随音乐进入心流，全神贯注", query: "专注 轻音乐", gradient: "linear-gradient(145deg, #3a2d18, #8c6223)" },
    { id: "heartbreak", title: "心碎", sub: "一首首催泪之歌，安放情绪", query: "伤感 情歌", gradient: "linear-gradient(145deg, #4b151c, #992233)" },
    { id: "relax", title: "乐享悠闲", sub: "随舒缓旋律放慢呼吸节奏", query: "慵懒 下午茶", gradient: "linear-gradient(145deg, #163242, #2a6584)" },
];

export default function MusicApp({ onClose }: Props) {
    const [tracks, setTracks] = useState<MusicTrack[]>([]);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<TabId>("home");
    const [tabSlideKey, setTabSlideKey] = useState(0);
    const [librarySub, setLibrarySub] = useState<LibrarySub>("root");
    const [showReplay, setShowReplay] = useState(false);

    const [hasNetease, setHasNetease] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showAccount, setShowAccount] = useState(false);
    const [showTopMenu, setShowTopMenu] = useState(false);
    const [showCssEditor, setShowCssEditor] = useState(false);
    const [customCss, setCustomCss] = useState("");
    const [activePlaylist, setActivePlaylist] = useState<NeteasePlaylist | null>(null);
    const [dailyView, setDailyView] = useState<NeteaseSearchResult[] | null>(null);

    const [playlists, setPlaylists] = useState<NeteasePlaylist[]>([]);
    const [playlistsLoading, setPlaylistsLoading] = useState(true);
    const [dailySongs, setDailySongs] = useState<NeteaseSearchResult[]>(() => readMusicCache("music-recommend-daily", []));
    const [recPlaylists, setRecPlaylists] = useState<NeteasePlaylist[]>(() => readMusicCache("music-recommend-playlists", []));
    const [hotSearches, setHotSearches] = useState<NeteaseHotSearch[]>(() => readMusicCache("music-recommend-hot-search", []));
    const [toplists, setToplists] = useState<NeteaseToplist[]>(() => readMusicCache("music-recommend-toplists", []));
    const [weekRecords, setWeekRecords] = useState<NeteasePlayRecord[]>(() => readMusicCache("music-user-week-records", []));
    const [userDetail, setUserDetail] = useState<NeteaseUserDetail | null>(() => readMusicCache("music-user-detail", null));
    const [recentSongs, setRecentSongs] = useState<NeteaseSearchResult[]>(() => readMusicCache("music-user-recent-songs", []));
    const [djRadios, setDjRadios] = useState<NeteaseDjRadio[]>(() => readMusicCache("music-user-dj-sublist", []));
    const [subAlbums, setSubAlbums] = useState<NeteaseAlbumSub[]>(() => readMusicCache("music-user-album-sublist", []));

    const [isScrolled, setIsScrolled] = useState(false);
    const scrollAreaRef = useRef<HTMLDivElement>(null);

    const [musicToast, setMusicToast] = useState<string | null>(null);
    const [pendingPlayTrackId, setPendingPlayTrackId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const musicToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const musicLoadingFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [bgCfg, setBgCfg] = useState<MusicBgConfig>(() => loadMusicBg());
    const player = useMusicControls();

    const selectTab = useCallback((next: TabId) => {
        setTab(prev => {
            if (prev !== next) setTabSlideKey(k => k + 1);
            return next;
        });
        setActivePlaylist(null);
        setDailyView(null);
        setShowReplay(false);
        if (next === "library") setLibrarySub("root");
        setIsScrolled(false);
        if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
    }, []);

    useEffect(() => {
        const handleBgChange = () => setBgCfg(loadMusicBg());
        window.addEventListener(MUSIC_BG_EVENT, handleBgChange);
        return () => window.removeEventListener(MUSIC_BG_EVENT, handleBgChange);
    }, []);

    useEffect(() => {
        const timers = [300, 1200, 3000].map(ms => setTimeout(() => {
            setBgCfg(prev => {
                const fresh = loadMusicBg();
                return JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh;
            });
        }, ms));
        return () => timers.forEach(clearTimeout);
    }, []);

    const refreshNeteaseData = useCallback(() => {
        const neteaseOk = isNeteaseConfigured();
        setHasNetease(neteaseOk);
        if (!neteaseOk) {
            setPlaylistsLoading(false);
            return;
        }
        try {
            const cached = kvGet("music-playlists-cache");
            if (cached) { setPlaylists(JSON.parse(cached)); setPlaylistsLoading(false); }
        } catch { /* ignore */ }

        getUserPlaylists().then(p => {
            setPlaylists(p);
            setPlaylistsLoading(false);
            if (p.length > 0) kvSet("music-playlists-cache", JSON.stringify(p));
        }).catch(() => setPlaylistsLoading(false));

        Promise.all([
            getDailyRecommendSongs().catch(() => []),
            getRecommendResource().then(items => items.length > 0 ? items : getPersonalizedPlaylists(12)).catch(() => []),
            getHotSearchDetail().catch(() => []),
            getToplists().catch(() => []),
            getUserRecordWithCounts(1).catch(() => []),
            getUserDetail().catch(() => null),
            getRecentSongs().catch(() => []),
            getDjSublist().catch(() => []),
            getAlbumSublist().catch(() => []),
        ]).then(([daily, recPl, hot, charts, records, detail, recent, radios, albums]) => {
            if (daily.length > 0) { setDailySongs(daily); writeMusicCache("music-recommend-daily", daily); }
            if (recPl.length > 0) { setRecPlaylists(recPl); writeMusicCache("music-recommend-playlists", recPl); }
            if (hot.length > 0) { setHotSearches(hot); writeMusicCache("music-recommend-hot-search", hot); }
            if (charts.length > 0) { setToplists(charts); writeMusicCache("music-recommend-toplists", charts); }
            if (records.length > 0) { setWeekRecords(records); writeMusicCache("music-user-week-records", records); }
            if (detail) { setUserDetail(detail); writeMusicCache("music-user-detail", detail); }
            if (recent.length > 0) { setRecentSongs(recent); writeMusicCache("music-user-recent-songs", recent); }
            if (radios.length > 0) { setDjRadios(radios); writeMusicCache("music-user-dj-sublist", radios); }
            if (albums.length > 0) { setSubAlbums(albums); writeMusicCache("music-user-album-sublist", albums); }
        });
    }, []);

    useEffect(() => {
        loadAllTracks().then(t => { setTracks(t); setLoading(false); });
        setCustomCss(kvGet("music-custom-css") || "");
        refreshNeteaseData();
    }, [refreshNeteaseData]);

    useEffect(() => {
        const handleLibraryUpdated = () => {
            void loadAllTracks().then(setTracks);
        };
        window.addEventListener("music-library-updated", handleLibraryUpdated);
        return () => window.removeEventListener("music-library-updated", handleLibraryUpdated);
    }, []);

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
    }, []);

    // ── Upload handler ──
    const handleUpload = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        const newTracks: MusicTrack[] = [];
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
            const audioExts = ["mp3", "m4a", "aac", "ogg", "wav", "flac", "wma", "opus", "webm"];
            if (!file.type.startsWith("audio/") && !audioExts.includes(ext)) continue;
            const { title, artist } = parseFilename(file.name);
            const duration = await getAudioDuration(file);
            const track: MusicTrack = { id: generateTrackId(), title, artist, duration, liked: false, addedAt: new Date().toISOString() };
            await saveTrack(track, file);
            newTracks.push(track);
        }
        if (newTracks.length > 0) {
            setTracks(prev => [...newTracks, ...prev]);
            showMusicToast(`已导入 ${newTracks.length} 首本地音乐`);
        }
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handlePlay = (track: MusicTrack) => {
        if (!player.queue.some(t => t.id === track.id)) {
            player.setQueue([track, ...player.queue]);
        }
        player.playTrack(track);
    };

    const handleDelete = async (trackId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        await deleteTrack(trackId);
        setTracks(prev => prev.filter(t => t.id !== trackId));
        if (player.currentTrack?.id === trackId) player.stop();
    };

    const toMusicTrack = useCallback((r: NeteaseSearchResult, extra?: { lyrics?: string; coverUrl?: string; name?: string; artists?: string }): MusicTrack => ({
        id: `netease_${r.id}`,
        title: extra?.name || r.name,
        artist: extra?.artists || r.artists,
        duration: r.duration / 1000,
        coverUrl: extra?.coverUrl || r.coverUrl,
        lyrics: extra?.lyrics,
        liked: false,
        addedAt: new Date().toISOString(),
    }), []);

    const handlePlayNetease = useCallback(async (result: NeteaseSearchResult) => {
        const trackId = `netease_${result.id}`;
        beginMusicLoadingToast(trackId);
        const info = await getNeteasePlayInfo(result.id);
        if (!info.url) {
            showMusicToast(info.reason || "加载失败，请稍后重试", 2600);
            return;
        }
        const detail = await getNeteaseSongDetail(result.id);
        const lyrics = await getNeteaseLyrics(result.id);
        const track = toMusicTrack(result, { lyrics, coverUrl: detail?.coverUrl, name: detail?.name, artists: detail?.artists });
        if (!player.queue.some(t => t.id === track.id)) {
            player.setQueue([track, ...player.queue]);
        }
        player.playUrl(info.url, track);
        if (info.trial) showMusicToast("VIP 歌曲，当前播放 30 秒试听", 2600);
    }, [beginMusicLoadingToast, player, showMusicToast, toMusicTrack]);

    const handlePlayAllNetease = useCallback(async (results: NeteaseSearchResult[]) => {
        if (results.length === 0) return;
        const queue = results.map(r => toMusicTrack(r));
        player.setQueue(queue);
        beginMusicLoadingToast(`netease_${results[0].id}`);
        let playable: { song: NeteaseSearchResult; url: string; index: number; trial: boolean } | null = null;
        let firstReason = "";
        for (let i = 0; i < results.length; i++) {
            const song = results[i];
            const info = await getNeteasePlayInfo(song.id);
            if (info.url) {
                playable = { song, url: info.url, index: i, trial: info.trial };
                break;
            }
            if (!firstReason && info.reason) firstReason = info.reason;
        }
        if (!playable) {
            showMusicToast(firstReason || "歌单内暂无可播放歌曲", 2600);
            return;
        }
        beginMusicLoadingToast(`netease_${playable.song.id}`);
        const detail = await getNeteaseSongDetail(playable.song.id);
        const lyrics = await getNeteaseLyrics(playable.song.id);
        const track = toMusicTrack(playable.song, { lyrics, coverUrl: detail?.coverUrl, name: detail?.name, artists: detail?.artists });
        player.playUrl(playable.url, track);
        if (playable.index > 0) showMusicToast(`已跳过 ${playable.index} 首不可播放歌曲`);
        else if (playable.trial) showMusicToast("VIP 歌曲，当前播放 30 秒试听", 2600);
    }, [beginMusicLoadingToast, player, showMusicToast, toMusicTrack]);

    const handlePlayQueryKeyword = useCallback(async (keyword: string) => {
        showMusicToast(`正在探索「${keyword}」...`, 1600);
        const res = await searchNetease(keyword, 15);
        if (res.length > 0) {
            void handlePlayAllNetease(res);
        } else {
            showMusicToast("暂未找到相关曲目，请检查网络或 API");
        }
    }, [handlePlayAllNetease, showMusicToast]);

    const formatTime = (s: number) => {
        if (!s || !isFinite(s)) return "--:--";
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m}:${sec.toString().padStart(2, "0")}`;
    };

    const onSettingsSaved = () => {
        kvRemove("music-playlists-cache");
        setPlaylistsLoading(true);
        setPlaylists([]);
        setActivePlaylist(null);
        refreshNeteaseData();
    };

    const isSubView = Boolean(showReplay || dailyView || activePlaylist || (tab === "library" && librarySub !== "root"));
    const compactDock = Boolean(player.currentTrack && (isScrolled || showReplay || activePlaylist || dailyView));

    const handleBack = () => {
        if (showReplay) { setShowReplay(false); return; }
        if (dailyView) { setDailyView(null); return; }
        if (activePlaylist) { setActivePlaylist(null); return; }
        if (tab === "library" && librarySub !== "root") { setLibrarySub("root"); return; }
        onClose();
    };

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const y = e.currentTarget.scrollTop;
        setIsScrolled(prev => (y > 48 ? true : y < 16 ? false : prev));
    };

    const mainTabs: { id: TabId; label: string }[] = [
        { id: "home", label: "主页" },
        { id: "discover", label: "新发现" },
        { id: "radio", label: "广播" },
        { id: "library", label: "资料库" },
    ];
    const activeMainIdx = mainTabs.findIndex(t => t.id === tab);

    return (
        <div className={`music-app am-root ${showReplay ? "is-replay" : ""}`} style={appBgStyle(bgCfg)} {...(player.currentTrack ? { "data-nowbar": "" } : {})}>
            {customCss && <SessionCustomCSS css={customCss} scope=".music-app" />}
            <input ref={fileInputRef} type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav,.flac" multiple hidden onChange={(e) => handleUpload(e.target.files)} />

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

            {/* Apple Music Top Navigation Bar */}
            <div className="music-header am-top-nav">
                <div className="music-header-left">
                    <button className="am-nav-circle mp-jelly-btn" onClick={handleBack} title="返回">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 18 9 12 15 6" />
                        </svg>
                    </button>
                </div>
                <div className="music-header-title">
                    {showReplay ? "音乐回忆" : dailyView ? "每日推荐" : activePlaylist ? "" : tab === "library" && librarySub !== "root" ? (
                        librarySub === "playlists" ? "播放列表" : librarySub === "artists" ? "艺人" : librarySub === "albums" ? "专辑" : librarySub === "local" ? "歌曲 / 本地" : "最近播放"
                    ) : ""}
                </div>
                <div className="music-header-right am-top-right-group">
                    <div className="am-nav-pill">
                        {activePlaylist ? (
                            <button className="am-nav-pill-btn mp-jelly-btn" onClick={() => {
                                window.dispatchEvent(new CustomEvent("open-mini-chat", {
                                    detail: { share: { type: "music", title: `歌单：${activePlaylist.name}`, artist: activePlaylist.creator || "Apple Music" } },
                                }));
                            }} title="分享歌单到聊天">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
                                </svg>
                            </button>
                        ) : (
                            <button className="am-nav-pill-btn mp-jelly-btn" onClick={() => fileInputRef.current?.click()} title="导入本地音乐">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                            </button>
                        )}
                        <button className="am-nav-pill-btn mp-jelly-btn" onClick={() => setShowTopMenu(v => !v)} title="更多操作">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                                <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
                            </svg>
                        </button>
                    </div>
                    <button className="am-avatar-btn mp-jelly-btn" onClick={() => setShowAccount(true)} title="我的账号">
                        {userDetail?.avatarUrl ? (
                            <img src={userDetail.avatarUrl} alt="" />
                        ) : (
                            <span>{(userDetail?.nickname || "音").slice(0, 1)}</span>
                        )}
                    </button>
                </div>
            </div>

            {/* Scrollable Body */}
            <div className="am-scroll-body" ref={scrollAreaRef} onScroll={handleScroll}>
                {showReplay ? (
                    <ReplayPage
                        weekRecords={weekRecords}
                        recentSongs={recentSongs}
                        localTracks={tracks}
                        onPlayNetease={handlePlayNetease}
                        onPlayLocal={handlePlay}
                    />
                ) : dailyView ? (
                    <DailySongsPage
                        songs={dailyView}
                        player={player}
                        formatTime={formatTime}
                        onPlayNetease={handlePlayNetease}
                        onPlayAll={handlePlayAllNetease}
                    />
                ) : activePlaylist ? (
                    <PlaylistsTab
                        player={player}
                        formatTime={formatTime}
                        onPlayNetease={handlePlayNetease}
                        onPlayAll={handlePlayAllNetease}
                        activePlaylist={activePlaylist}
                        setActivePlaylist={setActivePlaylist}
                        playlists={playlists}
                        loading={playlistsLoading}
                        onToast={showMusicToast}
                    />
                ) : tab === "home" ? (
                    <HomeTab
                        hasNetease={hasNetease}
                        dailySongs={dailySongs}
                        recPlaylists={recPlaylists}
                        recentSongs={recentSongs}
                        localTracks={tracks}
                        playlists={playlists}
                        onPlayLocal={handlePlay}
                        onPlayNetease={handlePlayNetease}
                        onPlayAll={handlePlayAllNetease}
                        onOpenDaily={setDailyView}
                        onOpenPlaylist={setActivePlaylist}
                        onOpenReplay={() => setShowReplay(true)}
                        onOpenSettings={() => setShowSettings(true)}
                        onGoLocal={() => { selectTab("library"); setLibrarySub("local"); }}
                    />
                ) : tab === "discover" ? (
                    <DiscoverTab
                        toplists={toplists}
                        recPlaylists={recPlaylists}
                        onPlayMood={handlePlayQueryKeyword}
                        onOpenPlaylist={setActivePlaylist}
                    />
                ) : tab === "radio" ? (
                    <RadioTab
                        playlists={playlists}
                        djRadios={djRadios}
                        localTracks={tracks}
                        onPlayAll={handlePlayAllNetease}
                        onPlayNetease={handlePlayNetease}
                        onPlayLocal={handlePlay}
                        onToast={showMusicToast}
                        formatTime={formatTime}
                    />
                ) : tab === "library" ? (
                    <LibraryTab
                        librarySub={librarySub}
                        setLibrarySub={setLibrarySub}
                        localTracks={tracks}
                        loading={loading}
                        playlists={playlists}
                        subAlbums={subAlbums}
                        recentSongs={recentSongs}
                        weekRecords={weekRecords}
                        player={player}
                        formatTime={formatTime}
                        onPlayLocal={handlePlay}
                        onDeleteLocal={handleDelete}
                        onPlayNetease={handlePlayNetease}
                        onPlayAll={handlePlayAllNetease}
                        onOpenPlaylist={setActivePlaylist}
                        onOpenReplay={() => setShowReplay(true)}
                        onUploadClick={() => fileInputRef.current?.click()}
                        onOpenCss={() => setShowCssEditor(true)}
                        onToast={showMusicToast}
                    />
                ) : (
                    <SearchTab
                        hasNetease={hasNetease}
                        localTracks={tracks}
                        hotSearches={hotSearches}
                        player={player}
                        formatTime={formatTime}
                        onPlayLocal={handlePlay}
                        onPlayNetease={handlePlayNetease}
                        onPlayGenre={handlePlayQueryKeyword}
                    />
                )}
            </div>

            {/* iOS 26 Apple Music Dynamic Morphing Liquid Glass Dock */}
            <div className={`music-bottom-dock am-dock ${compactDock ? "is-compact" : ""}`}>
                {compactDock && player.currentTrack ? (
                    <div className="am-dock-compact-row">
                        <button className="am-dock-circle mp-jelly-btn" onClick={() => selectTab("home")} title="主页">
                            <svg width="21" height="21" viewBox="0 0 24 24" fill={tab === "home" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
                                <path d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3z" />
                            </svg>
                        </button>
                        <div className="am-dock-inline-player" onClick={player.openFullPlayer}>
                            <div className="am-dock-inline-cover">
                                {player.currentTrack.coverUrl ? (
                                    <img src={player.currentTrack.coverUrl} alt="" />
                                ) : (
                                    <span>♪</span>
                                )}
                            </div>
                            <div className="am-dock-inline-info">
                                <b>{player.currentTrack.title}</b>
                                <span>{player.currentTrack.artist || "未知歌手"}</span>
                            </div>
                            <button className="am-dock-inline-play mp-jelly-btn" onClick={(e) => { e.stopPropagation(); player.togglePlay(); }}>
                                {player.isPlaying ? (
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                                ) : (
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                                )}
                            </button>
                        </div>
                        <button className={`am-dock-circle mp-jelly-btn ${tab === "search" ? "is-active" : ""}`} onClick={() => selectTab("search")} title="搜索">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                        </button>
                    </div>
                ) : (
                    <>
                        {player.currentTrack && (
                            <div className="music-now-bar am-mini-player" onClick={player.openFullPlayer}>
                                <div className="music-now-bar-cover">
                                    {player.currentTrack.coverUrl ? (
                                        <img src={player.currentTrack.coverUrl} alt="" />
                                    ) : (
                                        <div className="music-now-bar-cover-placeholder">♪</div>
                                    )}
                                </div>
                                <div className="music-now-bar-info">
                                    <div className="music-now-bar-title">{player.currentTrack.title}</div>
                                    <div className="music-now-bar-artist">{player.currentTrack.artist || "未知歌手"}</div>
                                </div>
                                <div className="music-now-bar-controls">
                                    <button className="music-now-bar-btn mp-jelly-btn" onClick={(e) => { e.stopPropagation(); player.togglePlay(); }}>
                                        {player.isPlaying ? (
                                            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                                        ) : (
                                            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                                        )}
                                    </button>
                                    <button className="music-now-bar-btn mp-jelly-btn" onClick={(e) => { e.stopPropagation(); player.next(); }}>
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zm8.5 0h2V6h-2v12z" /></svg>
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="am-dock-expanded-row">
                            <div
                                className="music-tabbar am-tabbar-capsule"
                                style={{
                                    "--am-tab-count": mainTabs.length,
                                    "--am-tab-idx": activeMainIdx >= 0 ? activeMainIdx : 0,
                                } as React.CSSProperties}
                            >
                                {activeMainIdx >= 0 && (
                                    <div className="music-tabbar-pill" aria-hidden="true">
                                        <span key={tabSlideKey} className="music-tabbar-pill-inner" />
                                    </div>
                                )}
                                {mainTabs.map(item => {
                                    const active = tab === item.id;
                                    return (
                                        <button
                                            key={item.id}
                                            className="music-tabbar-item"
                                            {...(active ? { "data-active": "" } : {})}
                                            onClick={() => selectTab(item.id)}
                                        >
                                            {item.id === "home" && (
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3z" /></svg>
                                            )}
                                            {item.id === "discover" && (
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.8" /><rect x="13" y="3" width="8" height="8" rx="1.8" /><rect x="3" y="13" width="8" height="8" rx="1.8" /><rect x="13" y="13" width="8" height="8" rx="1.8" /></svg>
                                            )}
                                            {item.id === "radio" && (
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M8.5 15.5a5 5 0 0 1 0-7" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M5.5 18.5a9 9 0 0 1 0-13" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></svg>
                                            )}
                                            {item.id === "library" && (
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 4h12" /><path d="M4 8h16" /><rect x="4" y="11" width="16" height="10" rx="2" fill={active ? "currentColor" : "none"} /></svg>
                                            )}
                                            <span>{item.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <button
                                className={`am-dock-circle am-dock-search-btn mp-jelly-btn ${tab === "search" ? "is-active" : ""}`}
                                onClick={() => selectTab("search")}
                                title="搜索"
                            >
                                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                            </button>
                        </div>
                    </>
                )}
            </div>

            {showTopMenu && (
                <div className="am-popover-overlay" onClick={() => setShowTopMenu(false)}>
                    <div className="am-popover-menu" onClick={e => e.stopPropagation()}>
                        <button onClick={() => { setShowTopMenu(false); fileInputRef.current?.click(); }}>导入本地音频</button>
                        <button onClick={() => { setShowTopMenu(false); setShowReplay(true); }}>打开音乐回忆 Replay</button>
                        <button onClick={() => { setShowTopMenu(false); setShowCssEditor(true); }}>自定义界面 CSS</button>
                        <button onClick={() => { setShowTopMenu(false); refreshNeteaseData(); showMusicToast("正在刷新曲库..."); }}>刷新云端曲库</button>
                        <button onClick={() => { setShowTopMenu(false); setShowSettings(true); }}>曲库与背景设置</button>
                    </div>
                </div>
            )}

            {showAccount && (
                <div className="music-settings-modal-overlay" onClick={() => setShowAccount(false)}>
                    <div className="music-settings-modal-dialog" onClick={e => e.stopPropagation()}>
                        <AccountCenterModal
                            userDetail={userDetail}
                            localCount={tracks.length}
                            playlistCount={playlists.length}
                            recentCount={recentSongs.length}
                            onClose={() => setShowAccount(false)}
                            onOpenReplay={() => { setShowAccount(false); setShowReplay(true); }}
                            onOpenSettings={() => { setShowAccount(false); setShowSettings(true); }}
                            onOpenLocal={() => { setShowAccount(false); selectTab("library"); setLibrarySub("local"); }}
                        />
                    </div>
                </div>
            )}

            {showSettings && (
                <div className="music-settings-modal-overlay" onClick={() => setShowSettings(false)}>
                    <div className="music-settings-modal-dialog" onClick={(e) => e.stopPropagation()}>
                        <MusicSettingsTab onBack={() => setShowSettings(false)} onSaved={onSettingsSaved} />
                    </div>
                </div>
            )}

            {showCssEditor && (
                <div className="music-settings-modal-overlay" onClick={() => setShowCssEditor(false)}>
                    <div className="music-settings-modal-dialog" onClick={(e) => e.stopPropagation()}>
                        <MusicCssEditor onClose={() => setShowCssEditor(false)} onSave={setCustomCss} />
                    </div>
                </div>
            )}
        </div>
    );
}

// ── 1. Apple Music Home Tab ──
function HomeTab({
    hasNetease, dailySongs, recPlaylists, recentSongs, localTracks, playlists,
    onPlayLocal, onPlayNetease, onPlayAll, onOpenDaily, onOpenPlaylist, onOpenReplay, onOpenSettings, onGoLocal,
}: {
    hasNetease: boolean;
    dailySongs: NeteaseSearchResult[];
    recPlaylists: NeteasePlaylist[];
    recentSongs: NeteaseSearchResult[];
    localTracks: MusicTrack[];
    playlists: NeteasePlaylist[];
    onPlayLocal: (t: MusicTrack) => void;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayAll: (results: NeteaseSearchResult[]) => void;
    onOpenDaily: (songs: NeteaseSearchResult[]) => void;
    onOpenPlaylist: (pl: NeteasePlaylist) => void;
    onOpenReplay: () => void;
    onOpenSettings: () => void;
    onGoLocal: () => void;
}) {
    const today = new Date();
    const quickItems = useMemo(() => {
        const items: { id: string; title: string; cover?: string; onClick: () => void; badge?: string }[] = [];
        if (dailySongs.length > 0) {
            items.push({ id: "daily", title: "每日推荐", cover: dailySongs[0]?.coverUrl, onClick: () => onOpenDaily(dailySongs) });
        }
        items.push({ id: "replay", title: "音乐回忆 Replay", badge: "✦", onClick: onOpenReplay });
        if (playlists[0]) {
            items.push({ id: `pl_${playlists[0].id}`, title: playlists[0].name, cover: playlists[0].coverUrl, onClick: () => onOpenPlaylist(playlists[0]) });
        }
        if (localTracks.length > 0) {
            items.push({ id: "local", title: `本地曲库 (${localTracks.length})`, cover: localTracks[0]?.coverUrl, badge: "♪", onClick: onGoLocal });
        }
        return items.slice(0, 6);
    }, [dailySongs, localTracks, onGoLocal, onOpenDaily, onOpenPlaylist, onOpenReplay, playlists]);

    return (
        <div className="am-page">
            <h1 className="am-big-title">主页</h1>

            {/* Quick 2-column compact cards (Spotify/Apple hybrid shortcut grid from reference) */}
            <div className="am-quick-grid">
                {quickItems.map(item => (
                    <button key={item.id} className="am-quick-card mp-jelly-btn" onClick={item.onClick}>
                        <div className="am-quick-thumb">
                            {item.cover ? <img src={item.cover} alt="" /> : <span>{item.badge || "♪"}</span>}
                        </div>
                        <span className="am-quick-title">{item.title}</span>
                    </button>
                ))}
            </div>

            {/* 专属精选推荐 (Large Apple Music Featured Rail) */}
            <div className="am-sec-head">
                <h2>专属精选推荐</h2>
            </div>
            <div className="am-featured-rail">
                {dailySongs.length > 0 ? (
                    <div className="am-featured-card is-warm" onClick={() => onOpenDaily(dailySongs)}>
                        <div className="am-featured-brand"><AppleLogo size={13} />Music</div>
                        <div className="am-featured-collage">
                            {dailySongs.slice(0, 4).map(s => (
                                <div key={s.id} className="am-collage-tile">
                                    {s.coverUrl ? <img src={s.coverUrl} alt="" /> : <span>♪</span>}
                                </div>
                            ))}
                        </div>
                        <div className="am-featured-foot">
                            <span>{today.getMonth() + 1} 月 {today.getDate()} 日 · 更新 {dailySongs.length} 首</span>
                            <b>每日精选推荐</b>
                        </div>
                        <button className="am-featured-play mp-jelly-btn" onClick={(e) => { e.stopPropagation(); void onPlayAll(dailySongs); }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                        </button>
                    </div>
                ) : (
                    <div className="am-featured-card is-warm" onClick={localTracks.length > 0 ? () => onPlayLocal(localTracks[0]) : onOpenSettings}>
                        <div className="am-featured-brand"><AppleLogo size={13} />Music</div>
                        <div className="am-featured-empty-art">♪</div>
                        <div className="am-featured-foot">
                            <span>{hasNetease ? "云端暂未连接 · 点击检查设置" : "本地与云端双引擎"}</span>
                            <b>{localTracks.length > 0 ? `播放：${localTracks[0].title}` : "配置曲库或上传本地音乐"}</b>
                        </div>
                    </div>
                )}

                <div className="am-featured-card is-violet" onClick={onOpenReplay}>
                    <div className="am-featured-brand"><AppleLogo size={13} />Music Replay</div>
                    <div className="am-featured-empty-art">✦</div>
                    <div className="am-featured-foot">
                        <span>月度与年度听歌统计</span>
                        <b>你的音乐回忆</b>
                    </div>
                </div>

                {recPlaylists.slice(0, 4).map(pl => (
                    <div key={pl.id} className="am-featured-card is-slate" onClick={() => onOpenPlaylist(pl)}>
                        <div className="am-featured-brand"><AppleLogo size={13} />Music</div>
                        <div className="am-featured-single-cover">
                            {pl.coverUrl && <img src={pl.coverUrl} alt="" />}
                        </div>
                        <div className="am-featured-foot">
                            <span>精选歌单</span>
                            <b>{pl.name}</b>
                        </div>
                    </div>
                ))}
            </div>

            {/* 最近播放 / 本地曲库 */}
            {(recentSongs.length > 0 || localTracks.length > 0) && (
                <>
                    <div className="am-sec-head">
                        <h2>最近播放</h2>
                        <span onClick={onGoLocal}>全部 ›</span>
                    </div>
                    <div className="am-square-rail">
                        {localTracks.slice(0, 8).map(t => (
                            <div key={t.id} className="am-square-card mp-jelly-btn" onClick={() => onPlayLocal(t)}>
                                <div className="am-square-cover">
                                    {t.coverUrl ? <img src={t.coverUrl} alt="" /> : <span>♪</span>}
                                </div>
                                <b>{t.title}</b>
                                <span>{t.artist || "本地音乐"}</span>
                            </div>
                        ))}
                        {recentSongs.slice(0, 10).map(s => (
                            <div key={s.id} className="am-square-card mp-jelly-btn" onClick={() => void onPlayNetease(s)}>
                                <div className="am-square-cover">
                                    {s.coverUrl ? <img src={s.coverUrl} alt="" /> : <span>♪</span>}
                                </div>
                                <b>{s.name}</b>
                                <span>{s.artists}</span>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {/* 为你推荐歌单 */}
            {recPlaylists.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>继续听</h2>
                    </div>
                    <div className="am-square-rail">
                        {recPlaylists.slice(0, 12).map(pl => (
                            <div key={pl.id} className="am-square-card mp-jelly-btn" onClick={() => onOpenPlaylist(pl)}>
                                <div className="am-square-cover">
                                    {pl.coverUrl && <img src={pl.coverUrl} alt="" />}
                                </div>
                                <b>{pl.name}</b>
                                <span>歌单</span>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

// ── 2. Apple Music Discover Tab (新发现) ──
function DiscoverTab({
    toplists, recPlaylists, onPlayMood, onOpenPlaylist,
}: {
    toplists: NeteaseToplist[];
    recPlaylists: NeteasePlaylist[];
    onPlayMood: (query: string) => void;
    onOpenPlaylist: (pl: NeteasePlaylist) => void;
}) {
    return (
        <div className="am-page">
            <h1 className="am-big-title">新发现</h1>

            <div className="am-sec-head">
                <h2>心情与流派</h2>
            </div>
            <div className="am-mood-rail">
                {MOOD_CARDS.map(m => (
                    <button key={m.id} className="am-mood-card mp-jelly-btn" style={{ background: m.gradient }} onClick={() => onPlayMood(m.query)}>
                        <b>{m.title}</b>
                        <span>{m.sub}</span>
                    </button>
                ))}
            </div>

            {toplists.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>排行榜</h2>
                    </div>
                    <div className="am-chart-grid">
                        {toplists.slice(0, 4).map(chart => (
                            <button key={chart.id} className="am-chart-card mp-jelly-btn" onClick={() => onOpenPlaylist(chart)}>
                                <img src={chart.coverUrl} alt="" />
                                <div className="am-chart-info">
                                    <b>{chart.name}</b>
                                    {chart.tracks?.slice(0, 3).map((t, idx) => (
                                        <span key={idx}>{idx + 1}. {t.first}</span>
                                    ))}
                                </div>
                            </button>
                        ))}
                    </div>
                </>
            )}

            {recPlaylists.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>热门歌单</h2>
                    </div>
                    <div className="am-square-rail">
                        {recPlaylists.slice(0, 12).map(pl => (
                            <div key={pl.id} className="am-square-card mp-jelly-btn" onClick={() => onOpenPlaylist(pl)}>
                                <div className="am-square-cover">
                                    {pl.coverUrl && <img src={pl.coverUrl} alt="" />}
                                </div>
                                <b>{pl.name}</b>
                                <span>精选</span>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

// ── 3. Apple Music Radio Tab (广播) ──
function RadioTab({
    playlists, djRadios, localTracks, onPlayAll, onPlayNetease, onPlayLocal, onToast, formatTime,
}: {
    playlists: NeteasePlaylist[];
    djRadios: NeteaseDjRadio[];
    localTracks: MusicTrack[];
    onPlayAll: (results: NeteaseSearchResult[]) => void;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayLocal: (t: MusicTrack) => void;
    onToast: (text: string) => void;
    formatTime: (s: number) => string;
}) {
    const [busy, setBusy] = useState(false);
    const [openRadioId, setOpenRadioId] = useState<number | null>(null);
    const [radioPrograms, setRadioPrograms] = useState<Record<number, NeteaseDjProgram[]>>({});

    const startHeartRadio = async () => {
        if (busy) return;
        const likePl = playlists.find(pl => pl.specialType === 5) ?? playlists[0];
        if (!likePl) {
            if (localTracks.length > 0) {
                onPlayLocal(localTracks[0]);
                onToast("已为你随机播放本地曲库");
            } else {
                onToast("请先登录网易云或导入本地音乐");
            }
            return;
        }
        setBusy(true);
        try {
            const tracks = await getPlaylistTracks(likePl.id);
            const seed = tracks[0];
            if (!seed) { onToast("歌单暂无歌曲"); return; }
            const smart = await getIntelligenceList(seed.id, likePl.id);
            onPlayAll(smart.length > 0 ? [seed, ...smart] : tracks);
            onToast("已开启私人电台");
        } finally {
            setBusy(false);
        }
    };

    const toggleRadio = async (radio: NeteaseDjRadio) => {
        if (openRadioId === radio.id) { setOpenRadioId(null); return; }
        setOpenRadioId(radio.id);
        if (!radioPrograms[radio.id]) {
            const list = await getDjPrograms(radio.id);
            setRadioPrograms(prev => ({ ...prev, [radio.id]: list }));
        }
    };

    return (
        <div className="am-page">
            <h1 className="am-big-title">广播</h1>

            <div className="am-radio-hero" onClick={() => void startHeartRadio()}>
                <div className="am-radio-badge"><AppleLogo size={12} />Music 私人电台</div>
                <h2>你的专属频率 · 心动电台</h2>
                <p>根据你喜爱的曲风与播放记录持续为你选曲</p>
                <button className="am-pill-red mp-jelly-btn" disabled={busy}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                    <span>{busy ? "调频中..." : "立即收听"}</span>
                </button>
            </div>

            {djRadios.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>订阅电台与播客</h2>
                    </div>
                    <div className="am-library-group">
                        {djRadios.map(radio => (
                            <div key={radio.id}>
                                <button className="am-library-row" onClick={() => void toggleRadio(radio)}>
                                    <img src={radio.picUrl} alt="" className="am-row-thumb" />
                                    <div className="am-row-info">
                                        <b>{radio.name}</b>
                                        <span>{radio.dj}{radio.programCount ? ` · ${radio.programCount} 期` : ""}</span>
                                    </div>
                                    <span className="am-library-meta">›</span>
                                </button>
                                {openRadioId === radio.id && (
                                    <div className="am-radio-eps">
                                        {(radioPrograms[radio.id] || []).map(ep => (
                                            <button key={ep.id} className="am-radio-ep" onClick={() => onPlayNetease({
                                                id: ep.mainSongId,
                                                name: ep.name,
                                                artists: radio.dj || radio.name,
                                                album: radio.name,
                                                duration: ep.duration,
                                                coverUrl: ep.coverUrl || radio.picUrl,
                                            })}>
                                                <span>{ep.name}</span>
                                                <i>{formatTime(ep.duration / 1000)}</i>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

// ── 4. Apple Music Library Tab (资料库 — 完全重构，无旧版个人页拼接) ──
function LibraryTab({
    librarySub, setLibrarySub, localTracks, loading, playlists, subAlbums, recentSongs, weekRecords,
    player, formatTime, onPlayLocal, onDeleteLocal, onPlayNetease, onPlayAll, onOpenPlaylist, onOpenReplay,
    onUploadClick, onOpenCss, onToast,
}: {
    librarySub: LibrarySub;
    setLibrarySub: (sub: LibrarySub) => void;
    localTracks: MusicTrack[];
    loading: boolean;
    playlists: NeteasePlaylist[];
    subAlbums: NeteaseAlbumSub[];
    recentSongs: NeteaseSearchResult[];
    weekRecords: NeteasePlayRecord[];
    player: MusicControlsValue;
    formatTime: (s: number) => string;
    onPlayLocal: (t: MusicTrack) => void;
    onDeleteLocal: (id: string, e: React.MouseEvent) => void;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayAll: (results: NeteaseSearchResult[]) => void;
    onOpenPlaylist: (pl: NeteasePlaylist) => void;
    onOpenReplay: () => void;
    onUploadClick: () => void;
    onOpenCss: () => void;
    onToast: (text: string) => void;
}) {
    const recentList = recentSongs.length > 0 ? recentSongs : weekRecords.map(r => r.song);

    // Derive unique artists from local + recent + weekRecords
    const artistsList = useMemo(() => {
        const map = new Map<string, { name: string; count: number; cover?: string }>();
        for (const t of localTracks) {
            const name = (t.artist || "未知歌手").trim();
            const cur = map.get(name) || { name, count: 0, cover: t.coverUrl };
            cur.count += 1;
            map.set(name, cur);
        }
        for (const s of recentList) {
            const name = (s.artists || "未知歌手").split("/")[0].trim();
            const cur = map.get(name) || { name, count: 0, cover: s.coverUrl };
            cur.count += 1;
            if (!cur.cover && s.coverUrl) cur.cover = s.coverUrl;
            map.set(name, cur);
        }
        return [...map.values()].sort((a, b) => b.count - a.count);
    }, [localTracks, recentList]);

    if (librarySub === "playlists") {
        return (
            <div className="am-page">
                <div className="am-library-group">
                    {playlists.length === 0 ? (
                        <div className="am-empty-box">暂无云端歌单，请在右上角登录网易云</div>
                    ) : playlists.map(pl => (
                        <button key={pl.id} className="am-library-row" onClick={() => onOpenPlaylist(pl)}>
                            <img src={pl.coverUrl} alt="" className="am-row-thumb" />
                            <div className="am-row-info">
                                <b>{pl.name}</b>
                                <span>{pl.trackCount} 首</span>
                            </div>
                            <span className="am-library-meta">›</span>
                        </button>
                    ))}
                </div>
            </div>
        );
    }

    if (librarySub === "artists") {
        return (
            <div className="am-page">
                <div className="am-library-group">
                    {artistsList.length === 0 ? (
                        <div className="am-empty-box">暂无艺人记录</div>
                    ) : artistsList.map(a => (
                        <div key={a.name} className="am-library-row">
                            <div className="am-row-avatar">
                                {a.cover ? <img src={a.cover} alt="" /> : <span>{a.name.slice(0, 1)}</span>}
                            </div>
                            <div className="am-row-info">
                                <b>{a.name}</b>
                                <span>{a.count} 首相关曲目</span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (librarySub === "albums") {
        return (
            <div className="am-page">
                {subAlbums.length === 0 ? (
                    <div className="am-empty-box">暂无收藏专辑</div>
                ) : (
                    <div className="am-grid-2">
                        {subAlbums.map(album => (
                            <div key={album.id} className="am-grid-card mp-jelly-btn" onClick={async () => {
                                const tracks = await getAlbumTracks(album.id);
                                if (tracks.length === 0) { onToast("专辑曲目拉取失败"); return; }
                                onPlayAll(tracks);
                            }}>
                                <div className="am-grid-cover">{album.picUrl && <img src={album.picUrl} alt="" />}</div>
                                <b>{album.name}</b>
                                <span>{album.artist}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    if (librarySub === "local") {
        return (
            <div className="am-page">
                <div className="am-local-toolbar">
                    <button className="am-pill-red mp-jelly-btn" onClick={onUploadClick}>+ 导入音频</button>
                    <button className="am-pill-ghost mp-jelly-btn" onClick={onOpenCss}>自定义样式</button>
                </div>
                {loading ? (
                    <div className="am-empty-box">加载中...</div>
                ) : localTracks.length === 0 ? (
                    <div className="am-empty-box">还没有本地歌曲，点击上方「+ 导入音频」添加</div>
                ) : (
                    <SongList tracks={localTracks} player={player} formatTime={formatTime} onDelete={onDeleteLocal} onPlay={onPlayLocal} />
                )}
            </div>
        );
    }

    if (librarySub === "recent") {
        return (
            <div className="am-page">
                {recentList.length === 0 && localTracks.length === 0 ? (
                    <div className="am-empty-box">暂无最近播放记录</div>
                ) : (
                    <div className="am-track-list">
                        {localTracks.slice(0, 10).map((t, idx) => (
                            <div key={t.id} className="am-track-row" onClick={() => onPlayLocal(t)}>
                                <div className="am-track-cover">{t.coverUrl ? <img src={t.coverUrl} alt="" /> : <span>♪</span>}</div>
                                <div className="am-track-info">
                                    <b>{t.title}</b>
                                    <span>{t.artist || "本地音乐"}</span>
                                </div>
                                <span className="am-track-dur">{formatTime(t.duration)}</span>
                            </div>
                        ))}
                        {recentList.map((s, idx) => (
                            <div key={`${s.id}_${idx}`} className="am-track-row" onClick={() => void onPlayNetease(s)}>
                                <div className="am-track-cover">{s.coverUrl ? <img src={s.coverUrl} alt="" /> : <span>♪</span>}</div>
                                <div className="am-track-info">
                                    <b>{s.name}</b>
                                    <span>{s.artists}</span>
                                </div>
                                <span className="am-track-dur">{formatTime(s.duration / 1000)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    // Root Library View (matches Apple Music 资料库 Screenshot!)
    const recentCovers = [
        ...playlists.slice(0, 6).map(p => ({ id: `p_${p.id}`, title: p.name, cover: p.coverUrl, onClick: () => onOpenPlaylist(p) })),
        ...localTracks.slice(0, 6).map(t => ({ id: `l_${t.id}`, title: t.title, cover: t.coverUrl, onClick: () => onPlayLocal(t) })),
    ].slice(0, 6);

    return (
        <div className="am-page">
            <h1 className="am-big-title">资料库</h1>

            {/* Apple Music Red Icon Grouped List */}
            <div className="am-library-group">
                <button className="am-library-row" onClick={() => setLibrarySub("playlists")}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg></span>
                    <span className="am-library-label">播放列表</span>
                    <span className="am-library-meta">{playlists.length > 0 ? playlists.length : ""} ›</span>
                </button>
                <button className="am-library-row" onClick={() => setLibrarySub("artists")}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="22" /></svg></span>
                    <span className="am-library-label">艺人</span>
                    <span className="am-library-meta">{artistsList.length > 0 ? artistsList.length : ""} ›</span>
                </button>
                <button className="am-library-row" onClick={() => setLibrarySub("albums")}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="12" cy="12" r="3" /></svg></span>
                    <span className="am-library-label">专辑</span>
                    <span className="am-library-meta">{subAlbums.length > 0 ? subAlbums.length : ""} ›</span>
                </button>
                <button className="am-library-row" onClick={() => setLibrarySub("local")}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /></svg></span>
                    <span className="am-library-label">歌曲 / 本地曲库</span>
                    <span className="am-library-meta">{localTracks.length} ›</span>
                </button>
                <button className="am-library-row" onClick={() => setLibrarySub("recent")}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
                    <span className="am-library-label">最近播放</span>
                    <span className="am-library-meta">›</span>
                </button>
                <button className="am-library-row" onClick={onOpenReplay}>
                    <span className="am-library-ico"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></svg></span>
                    <span className="am-library-label">音乐回忆 Replay</span>
                    <span className="am-library-meta">›</span>
                </button>
            </div>

            {recentCovers.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>最近添加</h2>
                    </div>
                    <div className="am-grid-3">
                        {recentCovers.map(item => (
                            <div key={item.id} className="am-grid-card mp-jelly-btn" onClick={item.onClick}>
                                <div className="am-grid-cover">
                                    {item.cover ? <img src={item.cover} alt="" /> : <span>♪</span>}
                                </div>
                                <b>{item.title}</b>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

// ── 5. Apple Music Replay Page (音乐回忆 — from reference screenshots!) ──
function ReplayPage({
    weekRecords, recentSongs, localTracks, onPlayNetease, onPlayLocal,
}: {
    weekRecords: NeteasePlayRecord[];
    recentSongs: NeteaseSearchResult[];
    localTracks: MusicTrack[];
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayLocal: (t: MusicTrack) => void;
}) {
    const now = new Date();
    const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
    const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

    const totalMinutes = useMemo(() => {
        const neteaseMins = weekRecords.reduce((sum, r) => sum + r.playCount * (r.song.duration / 60000), 0);
        const localMins = localTracks.reduce((sum, t) => sum + (t.lastPlayedAt ? (t.duration || 180) / 60 : 0), 0);
        return Math.max(Math.round(neteaseMins + localMins), localTracks.length * 4 + recentSongs.length * 3);
    }, [localTracks, recentSongs.length, weekRecords]);

    const topArtists = useMemo(() => {
        const map = new Map<string, { name: string; minutes: number; cover?: string }>();
        for (const r of weekRecords) {
            const name = (r.song.artists || "未知艺人").split("/")[0].trim();
            const mins = Math.max(1, Math.round(r.playCount * (r.song.duration / 60000)));
            const cur = map.get(name) || { name, minutes: 0, cover: r.song.coverUrl };
            cur.minutes += mins;
            if (!cur.cover && r.song.coverUrl) cur.cover = r.song.coverUrl;
            map.set(name, cur);
        }
        if (map.size === 0) {
            for (const s of recentSongs.slice(0, 6)) {
                const name = (s.artists || "未知艺人").split("/")[0].trim();
                if (!map.has(name)) map.set(name, { name, minutes: Math.round((s.duration || 210000) / 60000) * 3, cover: s.coverUrl });
            }
            for (const t of localTracks.slice(0, 6)) {
                const name = (t.artist || "本地艺人").trim();
                if (!map.has(name)) map.set(name, { name, minutes: Math.max(4, Math.round((t.duration || 180) / 60) * 2), cover: t.coverUrl });
            }
        }
        return [...map.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 6);
    }, [localTracks, recentSongs, weekRecords]);

    return (
        <div className="am-page am-replay-page">
            <div className="am-replay-year-row">
                <span className="am-replay-year-pill">{now.getFullYear()} ⌄</span>
            </div>
            <div className="am-replay-months">
                {months.map(m => (
                    <button key={m} className={selectedMonth === m ? "is-active" : ""} onClick={() => setSelectedMonth(m)}>
                        {m}月
                    </button>
                ))}
            </div>

            <div className="am-replay-headline">
                <span>{selectedMonth}月，你聆听了</span>
                <b>{totalMinutes.toLocaleString()} 分钟。</b>
            </div>

            {topArtists.length > 0 && (
                <>
                    <div className="am-sec-head">
                        <h2>你的最爱艺人 ›</h2>
                    </div>
                    <div className="am-replay-artists">
                        {topArtists.map((a, idx) => (
                            <div key={a.name} className="am-replay-artist-card">
                                <span className="am-replay-rank">{idx + 1}</span>
                                {a.cover ? <img src={a.cover} alt="" /> : <div className="am-replay-artist-ph">{a.name.slice(0, 1)}</div>}
                                <div className="am-replay-artist-foot">
                                    <b>{a.name}</b>
                                    <span>{a.minutes} 分钟</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            <div className="am-sec-head">
                <h2>你的最爱歌曲 ›</h2>
            </div>
            <div className="am-track-list">
                {weekRecords.length > 0 ? weekRecords.slice(0, 10).map((r, idx) => (
                    <div key={r.song.id} className="am-track-row" onClick={() => void onPlayNetease(r.song)}>
                        <span className="am-track-num">{idx + 1}</span>
                        <div className="am-track-cover">{r.song.coverUrl ? <img src={r.song.coverUrl} alt="" /> : <span>♪</span>}</div>
                        <div className="am-track-info">
                            <b>{r.song.name}</b>
                            <span>{r.song.artists} · 播放 {r.playCount} 次</span>
                        </div>
                    </div>
                )) : localTracks.slice(0, 8).map((t, idx) => (
                    <div key={t.id} className="am-track-row" onClick={() => onPlayLocal(t)}>
                        <span className="am-track-num">{idx + 1}</span>
                        <div className="am-track-cover">{t.coverUrl ? <img src={t.coverUrl} alt="" /> : <span>♪</span>}</div>
                        <div className="am-track-info">
                            <b>{t.title}</b>
                            <span>{t.artist || "本地曲库"}</span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── 6. Apple Music Search Tab (搜索 + 浏览类别) ──
function SearchTab({
    hasNetease, localTracks, hotSearches, player, formatTime, onPlayLocal, onPlayNetease, onPlayGenre,
}: {
    hasNetease: boolean;
    localTracks: MusicTrack[];
    hotSearches: NeteaseHotSearch[];
    player: MusicControlsValue;
    formatTime: (s: number) => string;
    onPlayLocal: (t: MusicTrack) => void;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayGenre: (query: string) => void;
}) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<NeteaseSearchResult[]>([]);
    const [searching, setSearching] = useState(false);

    const localMatches = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return localTracks.filter(t => t.title.toLowerCase().includes(q) || (t.artist || "").toLowerCase().includes(q));
    }, [localTracks, query]);

    const doSearch = async (overrideQuery?: string) => {
        const q = (overrideQuery ?? query).trim();
        if (!q) return;
        if (!hasNetease) return;
        setSearching(true);
        try {
            const r = await searchNetease(q);
            setResults(r);
        } catch { /* ignore */ }
        setSearching(false);
    };

    return (
        <div className="am-page">
            <h1 className="am-big-title">搜索</h1>
            <div className="am-search-box">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                <input
                    placeholder="艺人、歌曲、歌词或本地曲目"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void doSearch()}
                />
                {query && (
                    <button className="am-search-clear" onClick={() => { setQuery(""); setResults([]); }}>✕</button>
                )}
            </div>

            {query.trim() ? (
                <>
                    {localMatches.length > 0 && (
                        <>
                            <div className="am-sec-head"><h2>资料库匹配</h2></div>
                            <div className="am-track-list">
                                {localMatches.map(t => (
                                    <div key={t.id} className="am-track-row" onClick={() => onPlayLocal(t)}>
                                        <div className="am-track-cover">{t.coverUrl ? <img src={t.coverUrl} alt="" /> : <span>♪</span>}</div>
                                        <div className="am-track-info">
                                            <b>{t.title}</b>
                                            <span>{t.artist || "本地音乐"}</span>
                                        </div>
                                        <span className="am-track-dur">{formatTime(t.duration)}</span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                    {searching ? (
                        <div className="am-empty-box">搜索中...</div>
                    ) : results.length > 0 ? (
                        <>
                            <div className="am-sec-head"><h2>云端结果</h2></div>
                            <div className="am-track-list">
                                {results.map(r => {
                                    const isCurrent = player.currentTrack?.id === `netease_${r.id}`;
                                    return (
                                        <div key={r.id} className={`am-track-row ${isCurrent ? "is-playing" : ""}`} onClick={() => void onPlayNetease(r)}>
                                            <div className="am-track-cover">{r.coverUrl ? <img src={r.coverUrl} alt="" /> : <span>♪</span>}</div>
                                            <div className="am-track-info">
                                                <b>{r.name}</b>
                                                <span>{r.artists}{r.album ? ` · ${r.album}` : ""}</span>
                                            </div>
                                            <span className="am-track-dur">{formatTime(r.duration / 1000)}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    ) : localMatches.length === 0 ? (
                        <div className="am-empty-box">按回车搜索云端曲库</div>
                    ) : null}
                </>
            ) : (
                <>
                    <div className="am-sec-head"><h2>浏览类别</h2></div>
                    <div className="am-genre-grid">
                        {BROWSE_GENRES.map(g => (
                            <button key={g.id} className="am-genre-card mp-jelly-btn" style={{ background: g.gradient }} onClick={() => {
                                setQuery(g.query);
                                void doSearch(g.query);
                            }}>
                                <span>{g.label}</span>
                            </button>
                        ))}
                    </div>

                    {hotSearches.length > 0 && (
                        <>
                            <div className="am-sec-head"><h2>热搜趋势</h2></div>
                            <div className="am-hot-chips">
                                {hotSearches.slice(0, 10).map((item, idx) => (
                                    <button key={`${item.keyword}_${idx}`} className="am-hot-chip mp-jelly-btn" onClick={() => {
                                        setQuery(item.keyword);
                                        void doSearch(item.keyword);
                                    }}>
                                        {item.keyword}
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                </>
            )}
        </div>
    );
}

// ── Daily Recommendation Page ──
function DailySongsPage({ songs, player, formatTime, onPlayNetease, onPlayAll }: {
    songs: NeteaseSearchResult[];
    player: MusicControlsValue;
    formatTime: (s: number) => string;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayAll: (results: NeteaseSearchResult[]) => void;
}) {
    const today = new Date();
    return (
        <div className="am-page">
            <div className="am-pl-hero">
                <div className="am-pl-cover">
                    {songs[0]?.coverUrl && <img src={songs[0].coverUrl} alt="" />}
                </div>
                <h1 className="am-pl-title">每日推荐</h1>
                <div className="am-pl-sub">{today.getMonth() + 1} 月 {today.getDate()} 日 · {songs.length} 首</div>
                <div className="am-pl-actions">
                    <button className="am-pl-btn is-red mp-jelly-btn" onClick={() => onPlayAll(songs)}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                        <span>播放</span>
                    </button>
                    <button className="am-pl-btn mp-jelly-btn" onClick={() => {
                        player.setPlayMode("shuffle");
                        onPlayAll([...songs].sort(() => Math.random() - 0.5));
                    }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 4l3 3-3 3M18 14l3 3-3 3M3 7h3a5 5 0 0 1 5 5 5 5 0 0 0 5 5h5M21 7h-5a5 5 0 0 0-3.16 1.13M3 17h3a5 5 0 0 0 3.16-1.13" /></svg>
                        <span>随机播放</span>
                    </button>
                </div>
            </div>

            <div className="am-track-list">
                {songs.map((r, idx) => {
                    const isCurrent = player.currentTrack?.id === `netease_${r.id}`;
                    return (
                        <div key={r.id} className={`am-track-row ${isCurrent ? "is-playing" : ""}`} onClick={() => onPlayNetease(r)}>
                            <span className="am-track-num">{idx + 1}</span>
                            <div className="am-track-cover">{r.coverUrl ? <img src={r.coverUrl} alt="" /> : <span>♪</span>}</div>
                            <div className="am-track-info">
                                <b>{r.name}</b>
                                <span>{r.artists}{r.album ? ` · ${r.album}` : ""}</span>
                            </div>
                            <span className="am-track-dur">{formatTime(r.duration / 1000)}</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// ── Song List (local) ──
function SongList({ tracks, player, formatTime, onDelete, onPlay }: {
    tracks: MusicTrack[];
    player: MusicControlsValue;
    formatTime: (s: number) => string;
    onDelete: (id: string, e: React.MouseEvent) => void;
    onPlay: (t: MusicTrack) => void;
}) {
    const [deleteTarget, setDeleteTarget] = useState<MusicTrack | null>(null);

    return (
        <div className="am-track-list">
            {tracks.map((track) => {
                const isCurrent = player.currentTrack?.id === track.id;
                return (
                    <div key={track.id} className={`am-track-row ${isCurrent ? "is-playing" : ""}`} onClick={() => onPlay(track)}>
                        <div className="am-track-cover">
                            {track.coverUrl ? <img src={track.coverUrl} alt="" /> : <span>♪</span>}
                        </div>
                        <div className="am-track-info">
                            <b>{track.title}</b>
                            <span>{track.artist || "本地音乐"}</span>
                        </div>
                        <span className="am-track-dur">{formatTime(track.duration)}</span>
                        <button className="music-song-action-btn" data-danger="" onClick={(e) => { e.stopPropagation(); setDeleteTarget(track); }}>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                        </button>
                    </div>
                );
            })}

            {deleteTarget && (
                <div className="music-settings-modal-overlay" onClick={() => setDeleteTarget(null)}>
                    <div className="music-settings-modal-dialog music-confirm-dialog" onClick={e => e.stopPropagation()}>
                        <div className="music-settings-header"><h2>删除确认</h2></div>
                        <div className="music-settings-body">
                            <div className="music-confirm-text">确定删除「{deleteTarget.title}」吗？</div>
                            <div className="music-settings-actions">
                                <button className="music-settings-btn" onClick={() => setDeleteTarget(null)}>取消</button>
                                <button className="music-settings-btn music-settings-btn-danger" onClick={(e) => { onDelete(deleteTarget.id, e); setDeleteTarget(null); }}>删除</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Playlist Detail Page (Apple Music centered hero + dual equal-width pills) ──
function PlaylistsTab({ player, formatTime, onPlayNetease, onPlayAll, activePlaylist, setActivePlaylist, playlists, loading, onToast }: {
    player: MusicControlsValue;
    formatTime: (s: number) => string;
    onPlayNetease: (r: NeteaseSearchResult) => void;
    onPlayAll: (results: NeteaseSearchResult[]) => void;
    activePlaylist: NeteasePlaylist | null;
    setActivePlaylist: (pl: NeteasePlaylist | null) => void;
    playlists: NeteasePlaylist[];
    loading: boolean;
    onToast: (text: string) => void;
}) {
    const [tracks, setTracks] = useState<NeteaseSearchResult[]>([]);
    const [loadingTracks, setLoadingTracks] = useState(false);
    const [detail, setDetail] = useState<NeteasePlaylistDetail | null>(null);
    const [isSubscribed, setIsSubscribed] = useState(false);
    const [subscribing, setSubscribing] = useState(false);
    const [showComments, setShowComments] = useState(false);

    useEffect(() => {
        setShowComments(false);
        setIsSubscribed(false);
        if (!activePlaylist) { setDetail(null); return; }
        let cancelled = false;
        const cacheKey = `music-playlist-detail-${activePlaylist.id}`;
        const cached = readMusicCache<NeteasePlaylistDetail | null>(cacheKey, null);
        if (cached) { setDetail(cached); setIsSubscribed(!!cached.subscribed); }
        getPlaylistDetail(activePlaylist.id).then(d => {
            if (cancelled || !d) return;
            setDetail(d);
            setIsSubscribed(!!d.subscribed);
            writeMusicCache(cacheKey, d);
        });
        return () => { cancelled = true; };
    }, [activePlaylist]);

    useEffect(() => {
        if (!activePlaylist) { setTracks([]); return; }
        let cancelled = false;
        const cacheKey = `music-playlist-tracks-${activePlaylist.id}`;
        try {
            const cached = kvGet(cacheKey);
            if (cached) { setTracks(JSON.parse(cached)); setLoadingTracks(false); }
            else { setLoadingTracks(true); }
        } catch { setLoadingTracks(true); }
        getPlaylistTracks(activePlaylist.id).then((nextTracks) => {
            if (cancelled) return;
            setTracks(nextTracks);
            setLoadingTracks(false);
            if (nextTracks.length > 0) kvSet(cacheKey, JSON.stringify(nextTracks));
        }).catch(() => { if (!cancelled) setLoadingTracks(false); });
        return () => { cancelled = true; };
    }, [activePlaylist]);

    const handleCollect = async () => {
        if (!activePlaylist || subscribing) return;
        const next = !isSubscribed;
        setSubscribing(true);
        const result = await subscribePlaylist(activePlaylist.id, next);
        setSubscribing(false);
        onToast(result.message);
        if (result.ok) setIsSubscribed(next);
    };

    if (!activePlaylist) {
        return (
            <div className="am-page">
                {loading ? <div className="am-empty-box">加载歌单...</div> : (
                    <div className="am-grid-2">
                        {playlists.map(pl => (
                            <div key={pl.id} className="am-grid-card" onClick={() => setActivePlaylist(pl)}>
                                <div className="am-grid-cover"><img src={pl.coverUrl} alt="" /></div>
                                <b>{pl.name}</b>
                                <span>{pl.trackCount} 首</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="am-page">
            <div className="am-pl-hero">
                <div className="am-pl-cover">
                    <img src={detail?.coverUrl || activePlaylist.coverUrl} alt="" />
                </div>
                <h1 className="am-pl-title">{activePlaylist.name}</h1>
                <div className="am-pl-sub">
                    {(detail?.creator || activePlaylist.creator) ? `${detail?.creator || activePlaylist.creator} · ` : ""}
                    {detail?.trackCount || activePlaylist.trackCount} 首
                </div>
                {detail?.description && <p className="am-pl-desc">{detail.description}</p>}

                <div className="am-pl-actions">
                    <button className="am-pl-btn is-red mp-jelly-btn" disabled={tracks.length === 0} onClick={() => onPlayAll(tracks)}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                        <span>播放</span>
                    </button>
                    <button className="am-pl-btn mp-jelly-btn" disabled={tracks.length === 0} onClick={() => {
                        player.setPlayMode("shuffle");
                        onPlayAll([...tracks].sort(() => Math.random() - 0.5));
                    }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 4l3 3-3 3M18 14l3 3-3 3M3 7h3a5 5 0 0 1 5 5 5 5 0 0 0 5 5h5M21 7h-5a5 5 0 0 0-3.16 1.13M3 17h3a5 5 0 0 0 3.16-1.13" /></svg>
                        <span>随机播放</span>
                    </button>
                </div>

                <div className="am-pl-meta-chips">
                    <button className={`am-mini-chip mp-jelly-btn ${isSubscribed ? "is-on" : ""}`} onClick={handleCollect} disabled={subscribing}>
                        {isSubscribed ? "★ 已收藏" : "☆ 收藏歌单"}
                    </button>
                    <button className="am-mini-chip mp-jelly-btn" onClick={() => setShowComments(true)}>
                        评论{detail?.commentCount ? ` (${formatMusicCount(detail.commentCount)})` : ""}
                    </button>
                </div>
            </div>

            {loadingTracks ? (
                <div className="am-empty-box">加载曲目中...</div>
            ) : (
                <div className="am-track-list">
                    {tracks.map((r, idx) => {
                        const isCurrent = player.currentTrack?.id === `netease_${r.id}`;
                        return (
                            <div key={r.id} className={`am-track-row ${isCurrent ? "is-playing" : ""}`} onClick={() => onPlayNetease(r)}>
                                <span className="am-track-num">{idx + 1}</span>
                                <div className="am-track-cover">{r.coverUrl ? <img src={r.coverUrl} alt="" /> : <span>♪</span>}</div>
                                <div className="am-track-info">
                                    <b>{r.name}</b>
                                    <span>{r.artists}{r.album ? ` · ${r.album}` : ""}</span>
                                </div>
                                <span className="am-track-dur">{formatTime(r.duration / 1000)}</span>
                            </div>
                        );
                    })}
                </div>
            )}

            {showComments && (
                <MusicCommentsPage
                    songId={activePlaylist.id}
                    resType={2}
                    title={activePlaylist.name}
                    artist={detail?.creator || activePlaylist.creator || "歌单"}
                    coverUrl={detail?.coverUrl || activePlaylist.coverUrl}
                    onClose={() => setShowComments(false)}
                />
            )}
        </div>
    );
}

// ── Settings Tab ──
function MusicSettingsTab({ onBack, onSaved }: { onBack: () => void; onSaved: () => void }) {
    const [config, setConfig] = useState<MusicApiConfig>(() => loadMusicApiConfig());
    const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
    const [testing, setTesting] = useState(false);

    const [qrImg, setQrImg] = useState<string | null>(null);
    const [qrStatus, setQrStatus] = useState<string>("");
    const [qrPolling, setQrPolling] = useState(false);
    const [loginNickname, setLoginNickname] = useState<string | null>(null);
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const [bg, setBg] = useState<MusicBgConfig>(() => loadMusicBg());
    const [bgMsg, setBgMsg] = useState<string | null>(null);
    const [bgUrlDraft, setBgUrlDraft] = useState(() => {
        const cfg = loadMusicBg();
        return cfg.image.startsWith("data:") ? "" : cfg.image;
    });
    const [playerUrlDraft, setPlayerUrlDraft] = useState(() => {
        const cfg = loadMusicBg();
        return cfg.playerImage.startsWith("data:") ? "" : cfg.playerImage;
    });
    const bgFileRef = useRef<HTMLInputElement>(null);
    const playerFileRef = useRef<HTMLInputElement>(null);

    const applyBg = (next: MusicBgConfig) => {
        const result = saveMusicBg(next);
        setBgMsg(result.ok ? null : result.message);
        if (result.ok) setBg(next);
    };

    const handleBgUpload = async (files: FileList | null, target: "app" | "player") => {
        const file = files?.[0];
        if (!file) return;
        try {
            const dataUrl = await fileToCompressedDataUrl(file);
            if (target === "app") { applyBg({ ...bg, image: dataUrl }); setBgUrlDraft(""); }
            else { applyBg({ ...bg, playerImage: dataUrl, playerMode: "custom" }); setPlayerUrlDraft(""); }
        } catch (e) {
            setBgMsg(e instanceof Error ? e.message : "图片处理失败");
        }
        if (bgFileRef.current) bgFileRef.current.value = "";
        if (playerFileRef.current) playerFileRef.current.value = "";
    };

    const handleBgUrl = (target: "app" | "player") => {
        const url = (target === "app" ? bgUrlDraft : playerUrlDraft).trim();
        if (!url) return;
        if (!/^https?:\/\//.test(url)) { setBgMsg("请输入 http(s) 图片链接"); return; }
        const secure = url.replace(/^http:\/\//, "https://");
        if (target === "app") applyBg({ ...bg, image: secure });
        else applyBg({ ...bg, playerImage: secure, playerMode: "custom" });
    };

    const handleBgClear = () => {
        clearMusicBg();
        setBg(loadMusicBg());
        setBgUrlDraft("");
        setPlayerUrlDraft("");
        setBgMsg(null);
    };

    const setPlayerMode = (mode: MusicPlayerBgMode) => {
        applyBg({ ...bg, playerMode: mode });
    };

    useEffect(() => {
        const base = config.baseUrl.trim();
        if (!base) return;
        checkLoginStatus(base).then(s => {
            if (s.loggedIn && s.nickname) setLoginNickname(s.nickname);
        });
    }, [config.baseUrl]);

    useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

    const handleSave = () => {
        const nextConfig = { ...config, baseUrl: config.baseUrl.trim(), enabled: true };
        saveMusicApiConfig(nextConfig);
        setConfig(nextConfig);
        onSaved();
        onBack();
    };

    const handleTest = async () => {
        if (!config.baseUrl.trim()) return;
        setTesting(true);
        setTestResult(null);
        const result = await testNeteaseConnection(config.baseUrl.trim());
        setTestResult(result);
        setTesting(false);
    };

    const startQrLogin = async () => {
        const base = config.baseUrl.trim();
        if (!base) return;
        setQrStatus("获取二维码...");
        setQrImg(null);
        if (pollRef.current) clearInterval(pollRef.current);
        const key = await getQrKey(base);
        if (!key) { setQrStatus("获取二维码失败"); return; }
        const img = await getQrImage(base, key);
        if (!img) { setQrStatus("生成二维码失败"); return; }
        setQrImg(img);
        setQrStatus("请用网易云音乐 App 扫码");
        setQrPolling(true);
        pollRef.current = setInterval(async () => {
            const res = await checkQrStatus(base, key);
            if (res.code === 803) {
                if (res.cookie) saveNeteaseCookie(res.cookie);
                const nextConfig = { ...config, baseUrl: base, enabled: true };
                saveMusicApiConfig(nextConfig);
                setConfig(nextConfig);
                if (pollRef.current) clearInterval(pollRef.current);
                setQrPolling(false);
                setQrImg(null);
                setQrStatus("");
                setLoginNickname(res.nickname || "已登录");
                onSaved();
            } else if (res.code === 802) {
                setQrStatus("已扫码，请在手机上确认");
            } else if (res.code === 800) {
                if (pollRef.current) clearInterval(pollRef.current);
                setQrPolling(false);
                setQrImg(null);
                setQrStatus("二维码已过期，请重新获取");
            }
        }, 2000);
    };

    const handleLogout = () => {
        if (pollRef.current) clearInterval(pollRef.current);
        setQrPolling(false);
        setQrImg(null);
        setQrStatus("");
        setLoginNickname(null);
        clearNeteaseCookie();
        clearMusicCloudSyncData();
        onSaved();
    };

    return (
        <div className="music-settings">
            <div className="music-settings-header">
                <h2>设置</h2>
                <button className="music-settings-close" onClick={onBack}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
            </div>
            <div className="music-settings-body">
                <div className="music-settings-section">
                    <div className="music-settings-label">网易云 API 地址</div>
                    <div className="music-settings-hint">默认使用公共服务，也可以改成自己的 NeteaseCloudMusicApi 地址</div>
                    <input className="music-settings-input" placeholder="https://your-api.vercel.app" value={config.baseUrl} onChange={(e) => setConfig(prev => ({ ...prev, baseUrl: e.target.value }))} />
                </div>
                <div className="music-settings-actions">
                    <button className="music-settings-btn" onClick={handleTest} disabled={testing || !config.baseUrl.trim()}>{testing ? "测试中..." : "测试连接"}</button>
                    <button className="music-settings-btn music-settings-btn-primary" onClick={handleSave}>保存</button>
                </div>
                {testResult && (
                    <div className={`music-settings-result ${testResult.ok ? "music-settings-result-ok" : "music-settings-result-err"}`}>
                        {testResult.ok ? "✓ " : "✗ "}{testResult.message}
                    </div>
                )}
                {config.baseUrl.trim() && (
                    <div className="music-settings-section music-qr-section">
                        <div className="music-settings-label">网易云账号登录</div>
                        <div className="music-settings-hint">登录后可同步云端歌单与播放 VIP 歌曲</div>
                        {loginNickname ? (
                            <div className="music-qr-logged">
                                <span className="music-qr-nickname">{loginNickname}</span>
                                <span className="music-qr-badge">已登录</span>
                            </div>
                        ) : (
                            <>
                                <div className="music-settings-actions" style={{ marginTop: "8px" }}>
                                    <button className="music-settings-btn" onClick={startQrLogin} disabled={qrPolling}>{qrPolling ? "等待扫码中..." : "扫码登录"}</button>
                                </div>
                                {qrImg && <div className="music-qr-wrap"><img src={qrImg} alt="QR Code" className="music-qr-img" /></div>}
                            </>
                        )}
                        {qrStatus && <div className="music-qr-status">{qrStatus}</div>}
                    </div>
                )}
                {loginNickname && (
                    <div className="music-settings-actions" style={{ marginTop: 20 }}>
                        <button className="music-settings-btn" onClick={handleLogout}>退出登录</button>
                    </div>
                )}
                <div className="music-settings-section music-qr-section">
                    <div className="music-settings-label">App 页面背景</div>
                    <div className="music-settings-hint">首页/歌单/资料库等页面的背景图</div>
                    {bg.image && <div className="music-bg-preview" style={{ backgroundImage: `url("${bg.image}")` }}><span style={{ opacity: bg.dim / 100 }} /></div>}
                    <input ref={bgFileRef} type="file" accept="image/*" hidden onChange={e => { void handleBgUpload(e.target.files, "app"); }} />
                    <div className="music-settings-actions" style={{ marginTop: 8 }}>
                        <button className="music-settings-btn" onClick={() => bgFileRef.current?.click()}>上传图片</button>
                        {bg.image && <button className="music-settings-btn" onClick={() => applyBg({ ...bg, image: "" })}>清除此图</button>}
                    </div>
                    <div className="music-settings-actions">
                        <input className="music-settings-input" placeholder="https:// 图片链接" value={bgUrlDraft} onChange={e => setBgUrlDraft(e.target.value)} onKeyDown={e => e.key === "Enter" && handleBgUrl("app")} />
                        <button className="music-settings-btn" style={{ flex: "0 0 76px" }} onClick={() => handleBgUrl("app")} disabled={!bgUrlDraft.trim()}>使用</button>
                    </div>
                </div>
                <div className="music-settings-section music-qr-section">
                    <div className="music-settings-label">播放页背景</div>
                    <div className="music-bg-modes">
                        <button className="music-bg-mode" {...(bg.playerMode === "cover" ? { "data-on": "" } : {})} onClick={() => setPlayerMode("cover")}>封面取色</button>
                        <button className="music-bg-mode" {...(bg.playerMode === "follow" ? { "data-on": "" } : {})} onClick={() => setPlayerMode("follow")}>跟随App背景</button>
                        <button className="music-bg-mode" {...(bg.playerMode === "custom" ? { "data-on": "" } : {})} onClick={() => setPlayerMode("custom")}>独立图片</button>
                    </div>
                    {bg.playerMode === "custom" && (
                        <>
                            {bg.playerImage && <div className="music-bg-preview" style={{ backgroundImage: `url("${bg.playerImage}")` }}><span style={{ opacity: bg.playerDim / 100 }} /></div>}
                            <input ref={playerFileRef} type="file" accept="image/*" hidden onChange={e => { void handleBgUpload(e.target.files, "player"); }} />
                            <div className="music-settings-actions" style={{ marginTop: 8 }}>
                                <button className="music-settings-btn" onClick={() => playerFileRef.current?.click()}>上传图片</button>
                                {bg.playerImage && <button className="music-settings-btn" onClick={() => applyBg({ ...bg, playerImage: "" })}>清除此图</button>}
                            </div>
                            <div className="music-settings-actions">
                                <input className="music-settings-input" placeholder="https:// 图片链接" value={playerUrlDraft} onChange={e => setPlayerUrlDraft(e.target.value)} onKeyDown={e => e.key === "Enter" && handleBgUrl("player")} />
                                <button className="music-settings-btn" style={{ flex: "0 0 76px" }} onClick={() => handleBgUrl("player")} disabled={!playerUrlDraft.trim()}>使用</button>
                            </div>
                        </>
                    )}
                    {(bg.image || bg.playerImage) && (
                        <div className="music-settings-actions" style={{ marginTop: 8 }}>
                            <button className="music-settings-btn" onClick={handleBgClear}>全部恢复默认背景</button>
                        </div>
                    )}
                    {bgMsg && <div className="music-qr-status">{bgMsg}</div>}
                </div>
            </div>
        </div>
    );
}

function MusicCssEditor({ onClose, onSave }: { onClose: () => void; onSave: (css: string) => void }) {
    const [css, setCss] = useState(() => kvGet("music-custom-css") || "");
    const handleSave = () => {
        const trimmed = css.trim();
        if (trimmed) kvSet("music-custom-css", trimmed);
        else kvRemove("music-custom-css");
        onSave(trimmed);
        window.dispatchEvent(new CustomEvent("music-css-change", { detail: trimmed }));
        onClose();
    };
    return (
        <div className="music-settings">
            <div className="music-settings-header">
                <h2>自定义样式</h2>
                <button className="music-settings-close" onClick={onClose}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
            </div>
            <div className="music-settings-body">
                <div className="music-settings-hint">输入 CSS 代码，覆盖音乐页面任意样式</div>
                <textarea
                    className="music-settings-input"
                    style={{ height: 280, resize: "none", fontFamily: "'SF Mono', 'Menlo', 'Monaco', monospace", fontSize: "calc(13px*var(--app-text-scale,1))", lineHeight: 1.6, padding: "12px 14px", whiteSpace: "pre-wrap", wordBreak: "break-all" }}
                    value={css}
                    onChange={e => setCss(e.target.value)}
                    placeholder="/* 在此输入自定义 CSS... */"
                    spellCheck={false}
                />
                <div className="music-settings-actions">
                    <CSSSchemeBar target="music" currentCSS={css} onLoad={setCss} btnStyle={{ border: "1px solid var(--c-music-surface-solid)", background: "var(--c-music-surface)", color: "var(--c-music-text)" }} modalVars={{ panel: "var(--c-music-bg)", border: "var(--c-music-surface-solid)", text: "var(--c-music-text)", textDim: "var(--c-music-accent)", input: "var(--c-music-surface)", inputBorder: "var(--c-music-surface-solid)", accent: "var(--c-music-accent)" }} />
                    <button className="music-settings-btn" onClick={() => setCss(MUSIC_CSS_EXAMPLE)}>示例</button>
                    <button className="music-settings-btn" onClick={() => setCss("")}>清空</button>
                    <button className="music-settings-btn music-settings-btn-primary" onClick={handleSave}>保存</button>
                </div>
            </div>
        </div>
    );
}

function readMusicCache<T>(key: string, fallback: T): T {
    try {
        const raw = kvGet(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && "data" in parsed) return parsed.data as T;
        return parsed as T;
    } catch { return fallback; }
}

function writeMusicCache<T>(key: string, data: T): void {
    try { kvSet(key, JSON.stringify({ data, updatedAt: Date.now() })); } catch { /* ignore */ }
}

function formatMusicCount(value: number): string {
    if (!Number.isFinite(value)) return "0";
    if (value >= 100000000) return `${Math.round(value / 10000000) / 10}亿`;
    if (value >= 10000) return `${Math.round(value / 1000) / 10}万`;
    return String(value);
}


function AccountCenterModal({
    userDetail, localCount, playlistCount, recentCount,
    onClose, onOpenReplay, onOpenSettings, onOpenLocal,
}: {
    userDetail: NeteaseUserDetail | null;
    localCount: number;
    playlistCount: number;
    recentCount: number;
    onClose: () => void;
    onOpenReplay: () => void;
    onOpenSettings: () => void;
    onOpenLocal: () => void;
}) {
    return (
        <div className="music-settings am-account-modal">
            <div className="music-settings-header">
                <h2>账号</h2>
                <button className="music-settings-close" onClick={onClose}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
            </div>
            <div className="music-settings-body">
                <div className="am-account-profile">
                    <div className="am-account-avatar">
                        {userDetail?.avatarUrl ? <img src={userDetail.avatarUrl} alt="" /> : <span>{(userDetail?.nickname || "音").slice(0, 1)}</span>}
                    </div>
                    <div className="am-account-meta">
                        <b>{userDetail?.nickname || "Apple Music 听众"}</b>
                        <span>{userDetail?.signature || (userDetail ? `Lv.${userDetail.level || 1} · 已听 ${userDetail.listenSongs || 0} 首` : "本地曲库与云端已就绪")}</span>
                    </div>
                </div>

                <div className="am-account-stats">
                    <div><b>{playlistCount}</b><span>歌单</span></div>
                    <div><b>{localCount}</b><span>本地曲目</span></div>
                    <div><b>{recentCount}</b><span>最近播放</span></div>
                </div>

                <div className="am-library-group" style={{ marginTop: 14 }}>
                    <button className="am-library-row" onClick={onOpenReplay}>
                        <span className="am-library-label">查看我的音乐回忆 Replay</span>
                        <span className="am-library-meta">›</span>
                    </button>
                    <button className="am-library-row" onClick={onOpenLocal}>
                        <span className="am-library-label">管理本地音乐文件</span>
                        <span className="am-library-meta">›</span>
                    </button>
                    <button className="am-library-row" onClick={onOpenSettings}>
                        <span className="am-library-label">网易云登录、API 与背景设置</span>
                        <span className="am-library-meta">›</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
