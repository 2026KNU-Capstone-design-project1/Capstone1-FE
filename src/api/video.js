import { authorizedRequest } from './auth';

export function getUploadOptions(signal) {
  return authorizedRequest('/api/video/upload-options', { signal });
}

export function uploadVideo(file, zoneId, facilityId, signal) {
  const body = new FormData();
  body.append('file', file);
  body.append('zoneId', zoneId);
  body.append('facilityId', facilityId);

  return authorizedRequest('/api/video/upload', { method: 'POST', body, signal });
}

export function getVideoAnalysis(videoId, signal) {
  return authorizedRequest(`/api/video/${encodeURIComponent(videoId)}/analysis`, { signal });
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
