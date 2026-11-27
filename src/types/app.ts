export type ViewKey = 'front' | 'kamal' | 'emanuel' | 'constellation';
export type CornerKey = 'kamal' | 'emanuel';

export type WeatherCondition =
  | 'clear_day'
  | 'clear_night'
  | 'partly_cloudy'
  | 'cloudy'
  | 'rain'
  | 'storm'
  | 'fog';

export interface WeatherLocationInfo {
  condition: WeatherCondition;
  label: string;
  temperatureC: number | null;
}

export interface DualWeatherState {
  indonesia: WeatherLocationInfo;
  tunisia: WeatherLocationInfo;
}

export interface PlaylistTrack {
  id: string;
  uri: string;
  title: string;
  artist: string;
  durationMs: number;
  previewUrl: string | null;
}

export interface PlaylistData {
  id: string;
  name: string;
  owner: string;
  coverUrl: string;
  url: string;
  tracks: PlaylistTrack[];
}

export interface CornerNote {
  id: string;
  corner: CornerKey;
  title: string;
  bodyHtml: string;
  bodyText: string;
  imageData: string;
  audioData: string;
  audioDurationMs: number;
  stamp: string;
  unlockDate: string;
  pinned: boolean;
  favorited: boolean;
  archived: boolean;
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NoteComment {
  id: string;
  noteId: string;
  corner: CornerKey;
  body: string;
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
}

export interface FrontPolaroid {
  id: string;
  imageData: string;
  caption: string;
  favorited: boolean;
  archived: boolean;
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
}

export interface StarNode {
  id: string;
  x: number;
  y: number;
  label: string;
  tone: 'silver' | 'gold';
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
}

export interface StarLine {
  id: string;
  fromStarId: string;
  toStarId: string;
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
}

export interface SavedConstellation {
  id: string;
  title: string;
  caption: string;
  stars: Array<{ id: string; x: number; y: number; label: string; tone: 'silver' | 'gold' }>;
  lines: Array<{ fromX: number; fromY: number; toX: number; toY: number }>;
  starCount: number;
  lineCount: number;
  authorUid: string;
  authorName: string;
  visibility: 'shared';
  createdAtMs: number;
}
