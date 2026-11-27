import React, { memo, useEffect, useState } from 'react';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, MoonStar, Sun } from 'lucide-react';
import type { DualWeatherState, WeatherCondition, WeatherLocationInfo } from '../types/app';

const ZONES = [
  { key: 'indonesia' as const, label: 'Indonesia', zoneLabel: 'WIB', timeZone: 'Asia/Jakarta' },
  { key: 'tunisia' as const, label: 'Tunisia', zoneLabel: 'CET', timeZone: 'Africa/Tunis' },
];

// Cached Intl.DateTimeFormat instances to avoid allocating formatters on every tick
const TIME_FORMATTERS = new Map<string, Intl.DateTimeFormat>();
const HOUR_FORMATTERS = new Map<string, Intl.DateTimeFormat>();
const DATE_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function getTimeFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = TIME_FORMATTERS.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    TIME_FORMATTERS.set(tz, fmt);
  }
  return fmt;
}

function getHourFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = HOUR_FORMATTERS.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      hour: '2-digit',
    });
    HOUR_FORMATTERS.set(tz, fmt);
  }
  return fmt;
}

function getDateFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = DATE_FORMATTERS.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    DATE_FORMATTERS.set(tz, fmt);
  }
  return fmt;
}

function formatZoneSnapshot(now: Date, tz: string) {
  const time = getTimeFormatter(tz).format(now);
  const hour = Number(getHourFormatter(tz).format(now));
  const dateText = getDateFormatter(tz).format(now);
  return { time, dateText, isDay: hour >= 6 && hour < 18 };
}

function WeatherIcon({ condition }: { condition: WeatherCondition }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (condition) {
    case 'clear_day':
      return <Sun className={cls} aria-hidden="true" />;
    case 'partly_cloudy':
      return <CloudSun className={cls} aria-hidden="true" />;
    case 'cloudy':
      return <Cloud className={cls} aria-hidden="true" />;
    case 'rain':
      return <CloudRain className={cls} aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className={cls} aria-hidden="true" />;
    case 'fog':
      return <CloudFog className={cls} aria-hidden="true" />;
    default:
      return <MoonStar className={cls} aria-hidden="true" />;
  }
}

function CelestialMelodyButton({
  isDay,
  isPlaying,
  onToggleCrescent,
  isSunPlaying,
  onToggleSun,
}: {
  isDay: boolean;
  isPlaying: boolean;
  onToggleCrescent: () => void;
  isSunPlaying: boolean;
  onToggleSun: () => void;
}) {
  if (isDay) {
    return (
      <button
        type="button"
        onClick={onToggleSun}
        aria-label={isSunPlaying ? 'Pause day melody' : 'Play day melody'}
        aria-pressed={isSunPlaying}
        className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all duration-200 hover:scale-125 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] dark:focus-visible:ring-[#f8fafc] ${
          isSunPlaying
            ? 'bg-white/80 text-[#334155] ring-1 ring-[#94a3b8]/75 shadow-[0_0_14px_rgba(255,255,255,0.95)] dark:bg-white/15 dark:text-[#f8fafc] dark:ring-[#f8fafc]/60 dark:shadow-[0_0_16px_rgba(248,250,252,0.5)]'
            : 'text-[#64748b] hover:bg-white/50 dark:text-[#e2e8f0] dark:hover:bg-white/10'
        }`}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" fill={isSunPlaying ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M12 2.5V5M12 19V21.5M2.5 12H5M19 12H21.5M5.3 5.3L7.1 7.1M16.9 16.9L18.7 18.7M18.7 5.3L16.9 7.1M7.1 16.9L5.3 18.7"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggleCrescent}
      aria-label={isPlaying ? 'Pause night melody' : 'Play night melody'}
      aria-pressed={isPlaying}
      className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all duration-200 hover:scale-125 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] dark:focus-visible:ring-[#f8fafc] ${
        isPlaying
          ? 'bg-white/75 text-[#334155] ring-1 ring-[#94a3b8]/70 shadow-[0_0_14px_rgba(226,232,240,0.95)] dark:bg-white/15 dark:text-[#f8fafc] dark:ring-[#f8fafc]/60 dark:shadow-[0_0_16px_rgba(248,250,252,0.5)]'
          : 'text-[#64748b] hover:bg-white/50 dark:text-[#e2e8f0] dark:hover:bg-white/10'
      }`}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill={isPlaying ? 'currentColor' : 'none'} aria-hidden="true">
        <path
          d="M20.2 14.5A8.5 8.5 0 0 1 9.5 3.8a8.5 8.5 0 1 0 10.7 10.7Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

function WeatherSummaryLine({ info }: { info: WeatherLocationInfo }) {
  return (
    <p className="mt-1.5 inline-flex items-center justify-center gap-1.5 text-xs text-[#5b4d78] dark:text-[#d5c8eb]">
      <WeatherIcon condition={info.condition} />
      {info.temperatureC !== null && (
        <>
          <span className="font-medium tabular-nums">{info.temperatureC}°C</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      <span>{info.label}</span>
    </p>
  );
}

export const DualClockWeather = memo(function DualClockWeather({
  weather,
  isPlaying,
  onToggleCrescent,
  isSunPlaying,
  onToggleSun,
}: {
  weather: DualWeatherState;
  isPlaying: boolean;
  onToggleCrescent: () => void;
  isSunPlaying: boolean;
  onToggleSun: () => void;
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let intervalId: number | null = null;
    const msToNextSecond = 1000 - (Date.now() % 1000);
    const alignTimer = window.setTimeout(() => {
      setNow(new Date());
      intervalId = window.setInterval(() => setNow(new Date()), 1000);
    }, msToNextSecond);
    return () => {
      window.clearTimeout(alignTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, []);

  const indo = formatZoneSnapshot(now, ZONES[0].timeZone);
  const tun = formatZoneSnapshot(now, ZONES[1].timeZone);
  const bothDay = indo.isDay && tun.isDay;
  const bothNight = !indo.isDay && !tun.isDay;

  return (
    <section
      aria-label="Current time and weather in Indonesia and Tunisia"
      className="silver-glitter-card relative z-[2] mt-6 w-full max-w-4xl overflow-hidden rounded-[1.75rem] bg-white/62 px-6 py-6 backdrop-blur-md dark:bg-[#161126]/82 sm:px-12 sm:py-7"
    >
      <div className="relative z-[1] grid grid-cols-1 gap-6 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-8">
        <div className="text-center">
          <div className="inline-flex min-h-7 items-center justify-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#475569] dark:text-[#cbd5e1]">
            <CelestialMelodyButton
              isDay={indo.isDay}
              isPlaying={isPlaying}
              onToggleCrescent={onToggleCrescent}
              isSunPlaying={isSunPlaying}
              onToggleSun={onToggleSun}
            />
            <span>
              {ZONES[0].label} · {ZONES[0].zoneLabel}
            </span>
          </div>
          <p className="font-display mt-1.5 text-4xl font-medium tracking-tight text-[#241b35] tabular-nums dark:text-[#f3ecfc] sm:text-[2.75rem]">
            {indo.time}
          </p>
          <p className="mt-1 text-xs text-[#4f4368] dark:text-[#c4b5d9]">{indo.dateText}</p>
          <WeatherSummaryLine info={weather.indonesia} />
        </div>

        <div className="flex flex-col items-center justify-center gap-1.5">
          <svg
            width="84"
            height="28"
            viewBox="0 0 84 28"
            fill="none"
            aria-hidden="true"
            className="hidden text-[#94a3b8] dark:text-[#cbd5e1] sm:block"
          >
            <path d="M4 22C22 4 62 4 80 22" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1" strokeDasharray="2 3" />
            <circle cx="4" cy="22" r="2" fill="currentColor" fillOpacity="0.7" />
            <circle cx="80" cy="22" r="2" fill="currentColor" fillOpacity="0.7" />
          </svg>
          {bothDay ? (
            <CelestialMelodyButton
              isDay={false}
              isPlaying={isPlaying}
              onToggleCrescent={onToggleCrescent}
              isSunPlaying={isSunPlaying}
              onToggleSun={onToggleSun}
            />
          ) : bothNight ? (
            <CelestialMelodyButton
              isDay={true}
              isPlaying={isPlaying}
              onToggleCrescent={onToggleCrescent}
              isSunPlaying={isSunPlaying}
              onToggleSun={onToggleSun}
            />
          ) : (
            <span aria-hidden="true" className="silver-shimmer-text text-xs leading-none">
              ✦
            </span>
          )}
          <div aria-hidden="true" className="silver-divider h-px w-24 sm:w-16" />
        </div>

        <div className="text-center">
          <div className="inline-flex min-h-7 items-center justify-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#475569] dark:text-[#cbd5e1]">
            <CelestialMelodyButton
              isDay={tun.isDay}
              isPlaying={isPlaying}
              onToggleCrescent={onToggleCrescent}
              isSunPlaying={isSunPlaying}
              onToggleSun={onToggleSun}
            />
            <span>
              {ZONES[1].label} · {ZONES[1].zoneLabel}
            </span>
          </div>
          <p className="font-display mt-1.5 text-4xl font-medium tracking-tight text-[#241b35] tabular-nums dark:text-[#f3ecfc] sm:text-[2.75rem]">
            {tun.time}
          </p>
          <p className="mt-1 text-xs text-[#4f4368] dark:text-[#c4b5d9]">{tun.dateText}</p>
          <WeatherSummaryLine info={weather.tunisia} />
        </div>
      </div>
    </section>
  );
});
