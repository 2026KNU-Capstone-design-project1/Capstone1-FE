import { useEffect, useRef, useState } from 'react';
import AppIcon from './components/AppIcon';
import { getUploadOptions, uploadVideo } from './api/video';
import { FACTORY_FACILITY_POSITIONS } from './config/factoryFacilityPositions';
import { FACTORY_MAP_BOUNDS, FACTORY_MAP_GEOLOCATION_OPTIONS } from './config/factoryMapConfig';
import { gpsToMapPosition } from './utils/geoCoordinates';
import { startVideoAnalysis } from './utils/videoAnalysis';
import WorkerVideoAnalysisDialog from './components/worker/WorkerVideoAnalysisDialog';

function findNearestFacility(zones, coordinates) {
  const current = gpsToMapPosition(coordinates, FACTORY_MAP_BOUNDS);
  if (!current.isWithinBounds) return { status: 'outside' };

  const positions = new Map(FACTORY_FACILITY_POSITIONS.map(position => [position.engName.toUpperCase(), position]));
  const { northWest, southEast } = FACTORY_MAP_BOUNDS;
  const latitudeScale = northWest.latitude - southEast.latitude;
  const longitudeScale = (southEast.longitude - northWest.longitude) * Math.cos(coordinates.latitude * Math.PI / 180);
  let nearest = null;
  for (const zone of zones) {
    for (const facility of zone.facilities ?? []) {
      const position = positions.get(String(facility.engName ?? '').trim().toUpperCase());
      if (!position) continue;
      const distance = Math.hypot((position.x - current.xPercent) * longitudeScale, (position.y - current.yPercent) * latitudeScale);
      if (!nearest || distance < nearest.distance) nearest = { zone, facility, distance };
    }
  }
  return nearest ? { status: 'found', ...nearest } : { status: 'unmatched' };
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function WorkerUploadPage() {
  const inputRef = useRef(null);
  const uploadRef = useRef(null);
  const batchRef = useRef(null);
  const [manualSelection, setManualSelection] = useState(null);
  const [location, setLocation] = useState({ status: 'waiting' });
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [optionsResult, setOptionsResult] = useState({ key: null, zones: [], error: '' });
  const [optionsRefresh, setOptionsRefresh] = useState(0);
  const optionsLoading = optionsResult.key !== optionsRefresh;
  const optionsError = optionsLoading ? '' : optionsResult.error;
  const isBusy = isUploading || Boolean(analysis);

  useEffect(() => () => batchRef.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    getUploadOptions(controller.signal).then(data => {
      if (!Array.isArray(data)) throw new Error('구역 목록 응답 형식이 올바르지 않습니다.');
      setOptionsResult({ key: optionsRefresh, zones: data, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) setOptionsResult({ key: optionsRefresh, zones: [], error: error.message || '구역 목록을 불러오지 못했습니다.' });
    });
    return () => controller.abort();
  }, [optionsRefresh]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      position => { if (active) setLocation({ status: 'ready', coordinates: position.coords }); },
      () => { if (active) setLocation({ status: 'error' }); },
      FACTORY_MAP_GEOLOCATION_OPTIONS,
    );
    return () => { active = false; };
  }, []);

  const recommendation = location.status === 'ready' && !optionsLoading && !optionsError
    ? findNearestFacility(optionsResult.zones, location.coordinates)
    : null;
  const automaticSelection = recommendation?.status === 'found'
    ? { zoneId: String(recommendation.zone.id), facilityId: String(recommendation.facility.id) }
    : { zoneId: '', facilityId: '' };
  const { zoneId, facilityId } = manualSelection ?? automaticSelection;
  const selectedZone = optionsResult.zones.find(zone => String(zone.id) === zoneId);
  const facilities = selectedZone?.facilities ?? [];
  let locationMessage = '';
  if (typeof navigator === 'undefined' || !navigator.geolocation || location.status === 'error') {
    locationMessage = '현재 위치를 확인할 수 없어요. 구역과 시설을 직접 선택해 주세요.';
  } else if (location.status === 'waiting') {
    locationMessage = '현재 위치를 확인하고 있어요. 구역과 시설을 직접 선택할 수도 있어요.';
  } else if (recommendation?.status === 'outside') {
    locationMessage = '현재 위치가 공장 범위 밖으로 확인돼요. 구역과 시설을 직접 선택해 주세요.';
  } else if (recommendation?.status === 'unmatched') {
    locationMessage = '위치와 연결된 시설을 찾지 못했어요. 구역과 시설을 직접 선택해 주세요.';
  } else if (recommendation?.status === 'found' && !manualSelection) {
    locationMessage = '현재 위치를 기준으로 구역과 시설을 선택했어요. 촬영 위치와 다르면 변경해 주세요.';
  }

  function selectFiles(event) {
    const selectedFiles = Array.from(event.target.files || []);
    setFiles(currentFiles => {
      const existingKeys = new Set(
        currentFiles.map(file => `${file.name}-${file.size}-${file.lastModified}`),
      );
      const newFiles = selectedFiles.filter(file => {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      return [...currentFiles, ...newFiles];
    });
    setProgress(0);
    setMessage('');
    event.target.value = '';
  }

  function removeFile(index) {
    setFiles(currentFiles => currentFiles.filter((_, fileIndex) => fileIndex !== index));
    setProgress(0);
    setMessage('');
  }

  async function startUpload() {
    if (batchRef.current || analysis) return;
    if (!optionsResult.zones.some(zone => String(zone.id) === zoneId)) {
      setMessage('촬영 구역을 선택해 주세요.');
      return;
    }
    if (!facilities.some(facility => String(facility.id) === facilityId)) {
      setMessage('촬영 시설을 선택해 주세요.');
      return;
    }
    if (files.length === 0) {
      setMessage('업로드할 동영상을 한 개 이상 선택해 주세요.');
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    batchRef.current = controller;
    setMessage('');
    setProgress(0);
    setIsUploading(true);
    const pendingResults = [];
    let startedAt = 0;

    try {
      for (const file of files) {
        const upload = await uploadVideo(file, zoneId, facilityId, signal);
        if (signal.aborted) return;

        const videoAnalysis = startVideoAnalysis(upload?.videoId, signal);
        startedAt = videoAnalysis.startedAt;
        pendingResults.push(videoAnalysis.result.then(result => ({
          ...result,
          fileName: file.name,
        })));
        setProgress(Math.round((pendingResults.length / files.length) * 100));
      }
    } catch (error) {
      if (signal.aborted) return;
      setMessage(`${pendingResults.length}개 업로드 완료. ${error.message || '업로드에 실패했습니다.'} 남은 영상을 다시 시도해 주세요.`);
    } finally {
      if (!signal.aborted) setIsUploading(false);
    }

    setFiles(files.slice(pendingResults.length));
    if (pendingResults.length > 0) {
      const videoCount = pendingResults.length;
      setAnalysis({ startedAt, videoCount, results: null });
      const results = await Promise.all(pendingResults);
      if (!signal.aborted) setAnalysis({ startedAt, videoCount, results });
    }
    batchRef.current = null;
  }

  return (
    <section aria-labelledby="worker-upload-title">
      <h1 id="worker-upload-title" className="ml-[5px] text-[28px] leading-9 font-black tracking-[-1.15px]">동영상 업로드</h1>

      <div className="mt-[15px] rounded-[26px] bg-white p-5">
        <label className="block text-[14px] font-extrabold" htmlFor="upload-area">촬영 구역</label>
        <select id="upload-area" className={`mt-2 h-12 w-full rounded-2xl border border-[#dde4e7] bg-[#f8fafb] px-4 text-[14px] font-semibold outline-none focus:border-app-accent disabled:opacity-60 ${zoneId ? 'text-[#14232e]' : 'text-[#89939a]'}`} value={zoneId} disabled={isBusy || optionsLoading || !!optionsError || optionsResult.zones.length === 0} onChange={event => { setManualSelection({ zoneId: event.target.value, facilityId: '' }); setMessage(''); }}>
          <option value="">{optionsLoading ? '구역을 불러오는 중입니다' : optionsError ? '구역을 불러오지 못했습니다' : optionsResult.zones.length ? '촬영 구역을 선택하세요' : '선택할 수 있는 구역이 없습니다'}</option>
          {optionsResult.zones.map(zone => <option key={zone.id} value={String(zone.id)}>{zone.name}</option>)}
        </select>
        {optionsError && <p className="mt-2 text-[12px] text-[#d25b24]" role="alert">{optionsError} <button type="button" className="underline" onClick={() => setOptionsRefresh(value => value + 1)}>다시 시도</button></p>}

        <label className="mt-4 block text-[14px] font-extrabold" htmlFor="upload-facility">촬영 시설</label>
        <select id="upload-facility" className={`mt-2 h-12 w-full rounded-2xl border border-[#dde4e7] bg-[#f8fafb] px-4 text-[14px] font-semibold outline-none focus:border-app-accent disabled:opacity-60 ${facilityId ? 'text-[#14232e]' : 'text-[#89939a]'}`} value={facilityId} disabled={isBusy || optionsLoading || !!optionsError || !selectedZone || facilities.length === 0} onChange={event => { setManualSelection({ zoneId, facilityId: event.target.value }); setMessage(''); }}>
          <option value="">{!selectedZone ? '먼저 촬영 구역을 선택하세요' : facilities.length ? '촬영 시설을 선택하세요' : '선택할 수 있는 시설이 없습니다'}</option>
          {facilities.map(facility => <option key={facility.id} value={String(facility.id)}>{facility.name}</option>)}
        </select>
        {locationMessage && <p className="mt-3 text-[12px] leading-5 text-[#697780]" role="status">{locationMessage}</p>}

        <input ref={inputRef} className="sr-only" type="file" accept="video/*" multiple disabled={isBusy} onChange={selectFiles} />
        <button className="mt-5 flex min-h-[190px] w-full flex-col items-center justify-center rounded-[22px] border-2 border-dashed border-[#d8e0e4] bg-[#f8fafb] px-5 text-center transition-colors hover:border-app-accent disabled:cursor-wait disabled:opacity-60" type="button" disabled={isBusy} onClick={() => inputRef.current?.click()}>
          <span className="grid h-16 w-16 place-items-center rounded-full bg-[#fff0e5] text-app-accent"><AppIcon name="uploadCloud" className="h-8 w-8" strokeWidth={2} /></span>
          <span className="mt-4 text-[16px] font-black">{files.length > 0 ? `동영상 ${files.length}개 선택됨` : '동영상 여러 개 선택'}</span>
          <span className="mt-1 whitespace-pre-line text-[12px] leading-5 text-[#849099]">{files.length > 0 ? `총 ${formatBytes(files.reduce((total, file) => total + file.size, 0))}\n눌러서 동영상을 더 추가할 수 있습니다.` : '휴대폰에 저장된 동영상을\n한 번에 여러 개 선택할 수 있습니다.'}</span>
        </button>

        {files.length > 0 && (
          <ul className="mt-4 space-y-2" aria-label="선택된 동영상">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.size}-${file.lastModified}`} className="flex items-center gap-3 rounded-2xl bg-[#f5f7f8] px-3 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[#64717a]"><AppIcon name="video" className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold">{file.name}</span><span className="mt-0.5 block text-[11px] text-[#8a949b]">{formatBytes(file.size)}</span></span>
                <button className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[#78848c] hover:bg-white hover:text-[#d65d21] disabled:cursor-wait disabled:opacity-40" type="button" aria-label={`${file.name} 제거`} disabled={isBusy} onClick={() => removeFile(index)}><AppIcon name="close" className="h-5 w-5" /></button>
              </li>
            ))}
          </ul>
        )}

        {isUploading && (
          <div className="mt-5" aria-label={`업로드 ${progress}%`}>
            <div className="mb-2 flex justify-between text-[12px] font-bold"><span>{files.length}개 영상 업로드 중 (완료 기준)</span><span className="text-app-accent">{progress}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[#eef1f3]"><div className="h-full rounded-full bg-app-accent transition-[width]" style={{ width: `${progress}%` }} /></div>
          </div>
        )}

        <button ref={uploadRef} className="mt-5 h-14 w-full rounded-2xl bg-app-accent text-[16px] font-black text-white transition-colors hover:bg-app-accent-dark disabled:cursor-wait disabled:opacity-60" type="button" disabled={isBusy} onClick={startUpload}>업로드 시작</button>
        {message && <p className="mt-3 text-center text-[13px] font-semibold text-[#d25b24]" role="status">{message}</p>}
      </div>

      {analysis && <WorkerVideoAnalysisDialog analysis={analysis} onClose={() => {
        setAnalysis(null);
        requestAnimationFrame(() => uploadRef.current?.focus());
      }} />}
    </section>
  );
}
