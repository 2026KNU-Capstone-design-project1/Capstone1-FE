import { authorizedRequest } from './auth';

export function getUploadOptions(signal) {
  return authorizedRequest('/api/video/upload-options', { signal });
}

export function uploadVideo(file, zoneId) {
  const body = new FormData();
  body.append('file', file);
  body.append('zoneId', zoneId);

  return authorizedRequest('/api/video/upload', { method: 'POST', body });
}

export function getVideoFolders(siteId, signal) {
  const query = new URLSearchParams();
  if (siteId != null) query.set('siteId', siteId);
  return authorizedRequest(`/api/video${query.size ? `?${query}` : ''}`, { signal });
}

export function getFolderVideos(date, siteId, signal) {
  const query = new URLSearchParams({ date });
  if (siteId != null) query.set('siteId', siteId);
  return authorizedRequest(`/api/video/folders?${query}`, { signal });
}

export function getVideo(videoId, signal) {
  return authorizedRequest(`/api/video/folders/${encodeURIComponent(videoId)}`, { signal });
}
