import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Volume2, VolumeX } from 'lucide-react';

const BG_AUDIO_SRC = '/assets/aistudio/WhatsApp_Audio_2026-12-27_at_5.21.49_PM_84a1e761.mpeg';
const MUTE_STORAGE_KEY = 'ff_store_bgm_muted';
const VOLUME_STORAGE_KEY = 'ff_store_bgm_volume';
const POS_STORAGE_KEY = 'ff_store_bgm_pos';
const DEFAULT_VOLUME = 0.35;
const BTN_SIZE = 36;
const VIEWPORT_MARGIN = 10;
const DRAG_THRESHOLD_PX = 6;
const EXPAND_DURATION_MS = 3200;

interface Position {
  x: number;
  y: number;
}

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readInitialVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw ? Number.parseFloat(raw) : Number.NaN;
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_VOLUME;
}

function clampPosition(pos: Position): Position {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - BTN_SIZE - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - BTN_SIZE - VIEWPORT_MARGIN);
  return {
    x: Math.min(Math.max(pos.x, VIEWPORT_MARGIN), maxX),
    y: Math.min(Math.max(pos.y, VIEWPORT_MARGIN), maxY),
  };
}

function readInitialPosition(): Position {
  if (typeof window === 'undefined') return { x: 16, y: 16 };
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Position>;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return clampPosition({ x: parsed.x, y: parsed.y });
      }
    }
  } catch {
    // Fall back to bottom-right corner
  }
  return clampPosition({
    x: window.innerWidth - BTN_SIZE - 16,
    y: window.innerHeight - BTN_SIZE - 16,
  });
}

export function BackgroundAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(readInitialMuted);
  const [volume, setVolume] = useState<number>(readInitialVolume);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [position, setPosition] = useState<Position>(readInitialPosition);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isAdjustingVolume, setIsAdjustingVolume] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>('Muted');

  const mutedRef = useRef(isMuted);
  const adjustingRef = useRef(false);
  const collapseTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  mutedRef.current = isMuted;
  adjustingRef.current = isAdjustingVolume;

  const clearCollapseTimer = () => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  };

  const scheduleCollapse = () => {
    clearCollapseTimer();
    collapseTimerRef.current = window.setTimeout(() => {
      if (!adjustingRef.current) {
        setIsExpanded(false);
      }
      collapseTimerRef.current = null;
    }, EXPAND_DURATION_MS);
  };

  const expandIsland = (label: string) => {
    setStatusText(label);
    setIsExpanded(true);
    scheduleCollapse();
  };

  const collapseIsland = () => {
    if (adjustingRef.current) return;
    clearCollapseTimer();
    setIsExpanded(false);
  };

  useEffect(() => {
    return () => clearCollapseTimer();
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
    audio.muted = isMuted;
  }, [isMuted, volume]);

  // Keep draggable button inside viewport on resize/orientation change.
  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => clampPosition(prev));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Attempt autoplay on mount; unlock seamlessly on first user interaction if blocked.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let disposed = false;

    const cleanupListeners = () => {
      window.removeEventListener('pointerdown', handleFirstInteraction, true);
      window.removeEventListener('keydown', handleFirstInteraction, true);
      window.removeEventListener('touchstart', handleFirstInteraction, true);
    };

    const handleFirstInteraction = (event: Event) => {
      if (mutedRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-bgm-control="true"]')) return;
      if (!audio.paused) {
        cleanupListeners();
        return;
      }
      void audio
        .play()
        .then(() => {
          if (!disposed) {
            setIsPlaying(true);
          }
          cleanupListeners();
        })
        .catch(() => {
          // Retry on next valid interaction
        });
    };

    if (!mutedRef.current) {
      audio.muted = false;
      audio.volume = readInitialVolume();
      void audio
        .play()
        .then(() => {
          if (!disposed) setIsPlaying(true);
        })
        .catch(() => {
          if (!disposed) setIsPlaying(false);
        });
    }

    window.addEventListener('pointerdown', handleFirstInteraction, true);
    window.addEventListener('keydown', handleFirstInteraction, true);
    window.addEventListener('touchstart', handleFirstInteraction, true);

    return () => {
      disposed = true;
      cleanupListeners();
    };
  }, []);

  const toggleSound = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isMuted || !isPlaying) {
      const nextVolume = volume <= 0.01 ? DEFAULT_VOLUME : volume;
      setIsMuted(false);
      setVolume(nextVolume);
      mutedRef.current = false;
      audio.muted = false;
      audio.volume = nextVolume;
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, 'false');
        window.localStorage.setItem(VOLUME_STORAGE_KEY, String(nextVolume));
      } catch {
        // Ignore storage errors
      }
      try {
        await audio.play();
        setIsPlaying(true);
        expandIsland('Not Muted');
      } catch {
        setIsPlaying(false);
        expandIsland('Tap Again');
      }
      return;
    }

    setIsMuted(true);
    mutedRef.current = true;
    audio.muted = true;
    audio.pause();
    setIsPlaying(false);
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    expandIsland('Muted');
  };

  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = Number.parseFloat(event.target.value);
    if (Number.isNaN(next)) return;
    setVolume(next);
    const shouldMute = next <= 0.001;
    setIsMuted(shouldMute);
    mutedRef.current = shouldMute;
    setStatusText(shouldMute ? 'Muted' : 'Not Muted');
    setIsExpanded(true);
    scheduleCollapse();

    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(next));
      window.localStorage.setItem(MUTE_STORAGE_KEY, shouldMute ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }

    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = next;
    audio.muted = shouldMute;
    if (shouldMute) {
      if (!audio.paused) audio.pause();
      setIsPlaying(false);
    } else if (audio.paused) {
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setStatusText('Not Muted');
        })
        .catch(() => {
          // Wait for direct play gesture if blocked
        });
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-bgm-slider="true"]')) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsDragging(true);
      clearCollapseTimer();
      setIsExpanded(false);
    }

    if (drag.moved) {
      setPosition(clampPosition({ x: drag.originX + dx, y: drag.originY + dy }));
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (drag.moved) {
      setIsDragging(false);
      const finalPos = clampPosition({
        x: drag.originX + (event.clientX - drag.startX),
        y: drag.originY + (event.clientY - drag.startY),
      });
      setPosition(finalPos);
      try {
        window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {
        // Ignore storage errors
      }
      return;
    }

    void toggleSound();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void toggleSound();
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      dragStateRef.current = null;
      setIsDragging(false);
    }
  };

  const soundActive = isPlaying && !isMuted;
  const volumePercent = Math.round((isMuted ? 0 : volume) * 100);
  const expandLeft =
    typeof window !== 'undefined' ? position.x > window.innerWidth / 2 : true;
  const expandUp =
    typeof window !== 'undefined' ? position.y > window.innerHeight / 2 : true;

  // Anchor the circle corner so the Dynamic Island always grows inward inside the viewport.
  const containerStyle = {
    ...(expandLeft
      ? {
          right:
            typeof window !== 'undefined'
              ? `${Math.max(VIEWPORT_MARGIN, window.innerWidth - (position.x + BTN_SIZE))}px`
              : '16px',
        }
      : {
          left: `${position.x}px`,
        }),
    ...(expandUp
      ? {
          bottom:
            typeof window !== 'undefined'
              ? `${Math.max(VIEWPORT_MARGIN, window.innerHeight - (position.y + BTN_SIZE))}px`
              : '16px',
        }
      : {
          top: `${position.y}px`,
        }),
  };

  return (
    <div
      data-bgm-control="true"
      onMouseLeave={collapseIsland}
      style={containerStyle}
      className={`fixed z-40 touch-none select-none flex ${
        expandLeft ? 'justify-end' : 'justify-start'
      } ${expandUp ? 'items-end' : 'items-start'}`}
    >
      <audio
        ref={audioRef}
        loop
        preload="auto"
        playsInline
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      >
        <source src={BG_AUDIO_SRC} type="audio/mpeg" />
      </audio>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onMouseEnter={() => {
          if (isExpanded) clearCollapseTimer();
        }}
        className={`dynamic-island-btn overflow-hidden rounded-full flex items-center border backdrop-blur-xl ${
          isDragging ? 'cursor-grabbing scale-105' : 'cursor-grab active:cursor-grabbing'
        } ${
          isExpanded
            ? soundActive
              ? 'w-[228px] h-[56px] px-3.5 gap-2.5 border-cyan/65 shadow-[0_14px_38px_rgba(0,0,0,0.75),0_0_20px_rgba(0,200,255,0.3)]'
              : 'w-[228px] h-[56px] px-3.5 gap-2.5 border-white/25 shadow-[0_14px_38px_rgba(0,0,0,0.75)]'
            : soundActive
              ? 'w-9 h-9 px-0 justify-center border-cyan/55 shadow-[0_6px_20px_rgba(0,0,0,0.6),0_0_12px_rgba(0,200,255,0.22)]'
              : 'w-9 h-9 px-0 justify-center border-white/25 shadow-[0_6px_20px_rgba(0,0,0,0.6)]'
        }`}
      >
        <button
          type="button"
          onKeyDown={handleKeyDown}
          aria-label={soundActive ? 'Mute background music' : 'Unmute background music'}
          aria-pressed={soundActive}
          title={soundActive ? 'Drag to move · Click to mute' : 'Drag to move · Click to unmute'}
          className={`shrink-0 flex items-center justify-center focus:outline-none ${
            isExpanded ? 'w-8 h-8 rounded-full bg-white/8' : 'w-full h-full'
          } ${soundActive ? 'text-cyan' : 'text-text-secondary'}`}
        >
          {soundActive ? (
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          ) : (
            <VolumeX className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {isExpanded && (
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
            <div className="flex items-center justify-between gap-2">
              <span
                role="status"
                className={`font-label text-[11px] font-bold tracking-wide whitespace-nowrap ${
                  soundActive ? 'text-white' : 'text-text-secondary'
                }`}
              >
                {statusText}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono text-[10px] font-bold text-cyan tabular-nums">
                  {volumePercent}%
                </span>
                <span aria-hidden="true" className="flex items-end gap-[2px] h-2.5">
                  <span
                    style={{ animationDelay: '0ms' }}
                    className={`w-[2px] rounded-full ${
                      soundActive ? 'h-2.5 bg-cyan dynamic-eq-bar' : 'h-1 bg-text-secondary/50'
                    }`}
                  />
                  <span
                    style={{ animationDelay: '180ms' }}
                    className={`w-[2px] rounded-full ${
                      soundActive ? 'h-2.5 bg-cyan dynamic-eq-bar' : 'h-1 bg-text-secondary/50'
                    }`}
                  />
                  <span
                    style={{ animationDelay: '340ms' }}
                    className={`w-[2px] rounded-full ${
                      soundActive ? 'h-2.5 bg-cyan dynamic-eq-bar' : 'h-1 bg-text-secondary/50'
                    }`}
                  />
                </span>
              </div>
            </div>

            <input
              data-bgm-slider="true"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onPointerDown={(e) => {
                e.stopPropagation();
                setIsAdjustingVolume(true);
                clearCollapseTimer();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setIsAdjustingVolume(false);
                scheduleCollapse();
              }}
              onPointerCancel={() => {
                setIsAdjustingVolume(false);
                scheduleCollapse();
              }}
              onChange={handleVolumeChange}
              aria-label="Adjust background music volume"
              className="w-full h-1.5 accent-cyan cursor-pointer touch-auto"
            />
          </div>
        )}
      </div>
    </div>
  );
}
