/** 컴퓨터는 YouTube. 폰은 Spotify, Apple Music, YouTube Music 순의 https 주소라서 앱이 있으면 앱이 열리고, 없으면 그 웹으로 이동한다. */

const queryOf = (track) => [track.artist, track.name].filter(Boolean).join(' ').trim();

const isAndroidPhone = () => /Android/i.test(navigator.userAgent) && /Mobile/i.test(navigator.userAgent);

export function isPhone() {
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet/i.test(ua)) return false;
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return false;
  return /iPhone|iPod/.test(ua) || isAndroidPhone();
}

function spotifyId(track) {
  const raw = track.spotify || '';
  const fromUrl = /open\.spotify\.com\/track\/([A-Za-z0-9]+)/.exec(raw);
  if (fromUrl) return fromUrl[1];
  if (/^[A-Za-z0-9]{10,}$/.test(raw)) return raw;
  return '';
}

function videoId(track) {
  const raw = track.youtube || '';
  const fromUrl = /(?:[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(raw);
  return fromUrl ? fromUrl[1] : '';
}

function youtubeWatch(track) {
  const id = videoId(track);
  if (id) return `https://www.youtube.com/watch?v=${id}`;
  if (/^https?:\/\/(www\.)?youtube\.com\//i.test(track.youtube || '')) return track.youtube;
  const q = encodeURIComponent(queryOf(track));
  return `https://www.youtube.com/results?search_query=${q}`;
}

function spotifyWeb(track) {
  const id = spotifyId(track);
  if (id) return `https://open.spotify.com/track/${id}`;
  return `https://open.spotify.com/search/${encodeURIComponent(queryOf(track))}`;
}

function ytMusicWeb(track) {
  const id = videoId(track);
  if (id) return `https://music.youtube.com/watch?v=${id}`;
  return `https://music.youtube.com/search?q=${encodeURIComponent(queryOf(track))}`;
}

function listenUrl(track) {
  if (!isPhone()) return youtubeWatch(track);
  if (spotifyId(track)) return spotifyWeb(track);
  if (track.apple && /^https?:/i.test(track.apple)) return track.apple;
  if (videoId(track)) return ytMusicWeb(track);
  if (queryOf(track)) return spotifyWeb(track);
  return youtubeWatch(track);
}

export function listenPageUrl(track) {
  return listenUrl(track);
}

export function openListen(track) {
  const url = listenPageUrl(track);
  if (!url) return;
  if (isPhone()) {
    location.assign(url);
    return;
  }
  const opened = window.open(url, '_blank');
  if (opened) opened.opener = null;
  else location.assign(url);
}
