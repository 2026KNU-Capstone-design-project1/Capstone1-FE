import { useEffect, useRef, useState } from 'react';
import { getCurrentLoginId, getUserRole } from '../../api/auth';
import { resolveReportImageUrl } from '../../api/reports';
import { assignRiskManager, getManagers } from '../../api/risks';
import { getBoundingBoxStyle } from '../../utils/boundingBox';
import { getRiskLevelDisplay } from '../../utils/riskLevel';
import { ANALYSIS_TIMEOUT_MS } from '../../utils/videoAnalysis';
import AppIcon from '../AppIcon';
import RiskReviewBadge from '../risks/RiskReviewBadge';

const UNKNOWN_LEVEL = { label: '위험도 미확정', style: 'bg-[#e9eef1] text-[#4f606c]' };
const RISK_LEVELS = {
  HIGH: { label: '고위험', style: 'bg-[#ffe1df] text-[#9f2625]' },
  MEDIUM: { label: '중위험', style: 'bg-[#fff1cf] text-[#825205]' },
  LOW: { label: '저위험', style: 'bg-[#e4f4eb] text-[#236649]' },
  UNDETERMINED: UNKNOWN_LEVEL,
};

function estimatedProgress(startedAt) {
  return Math.min(97, Math.max(0, Math.floor(((performance.now() - startedAt) / ANALYSIS_TIMEOUT_MS) * 97)));
}

function AnalysisProgress({ startedAt, videoCount, finished, onFinished }) {
  const [progress, setProgress] = useState(() => estimatedProgress(startedAt));

  useEffect(() => {
    if (!finished) {
      const timer = window.setInterval(() => {
        setProgress(current => Math.max(current, estimatedProgress(startedAt)));
      }, 700);
      return () => window.clearInterval(timer);
    }

    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
    const from = estimatedProgress(startedAt);
    const start = performance.now();
    let frame;
    let timer;
    function finish(now) {
      const fraction = duration ? Math.min((now - start) / duration, 1) : 1;
      const eased = 1 - (1 - fraction) ** 2;
      setProgress(Math.floor(from + (100 - from) * eased));
      if (fraction < 1) frame = requestAnimationFrame(finish);
      else timer = window.setTimeout(() => onFinished(true), 150);
    }
    frame = requestAnimationFrame(finish);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [finished, onFinished, startedAt]);

  return (
    <div className="px-5 py-9 text-center">
      <div className="relative mx-auto grid size-36 place-items-center" role="progressbar" aria-label="예상 분석 진행률" aria-valuenow={progress}>
        <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 144 144" fill="none" aria-hidden="true">
          <circle cx="72" cy="72" r="63" stroke="#f5e9dd" strokeWidth="9" />
          <circle cx="72" cy="72" r="63" stroke="#ff8118" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - progress} className={finished ? '' : 'motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700'} />
        </svg>
        <span className="flex items-baseline gap-0.5 text-[38px] leading-none font-black tabular-nums">{progress}<span className="text-lg font-bold text-[#a34e11]">%</span></span>
      </div>
      <h2 id="video-analysis-title" className="mt-5 text-xl font-black">영상 분석 중</h2>
      <p className="mt-2 text-sm leading-6 text-[#5b6b76]">{videoCount > 1 ? `${videoCount}개 영상의 결과를 확인하고 있어요.` : '영상 속 위험 요소를 확인하고 있어요.'}</p>
    </div>
  );
}

function RiskThumbnail({ imageUrl, bbox, hazard }) {
  const [image, setImage] = useState({ url: '', failed: false });

  useEffect(() => {
    if (!imageUrl) return undefined;
    const controller = new AbortController();
    resolveReportImageUrl(imageUrl, { signal: controller.signal })
      .then(url => {
        if (!controller.signal.aborted) setImage({ url, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setImage({ url: '', failed: true });
      });
    return () => controller.abort();
  }, [imageUrl]);

  const box = getBoundingBoxStyle(bbox);
  return (
    <div className="mt-4 overflow-hidden rounded-2xl bg-[#edf1f3] text-center">
      {image.url && !image.failed ? (
        <div className="relative inline-block max-w-full align-top">
          <img className="block h-auto max-h-[34dvh] w-auto max-w-full" src={image.url} alt={hazard ? `${hazard} 감지 장면` : '위험 감지 장면'} onError={() => setImage({ url: '', failed: true })} />
          {box && <span className="pointer-events-none absolute border-2 border-solid border-[#e42129]" style={box} aria-hidden="true" />}
        </div>
      ) : (
        <p className="grid min-h-24 place-items-center px-4 py-3 text-xs font-semibold text-[#586975]" role="status">
          {!imageUrl || image.failed ? '감지 이미지를 표시할 수 없습니다.' : '감지 이미지를 불러오는 중입니다.'}
        </p>
      )}
    </div>
  );
}

function RiskResult({ risk, assignment, onAssign }) {
  const { level, needsReview } = getRiskLevelDisplay(risk);
  const severity = level?.trim().toUpperCase();
  const levelMeta = RISK_LEVELS[severity];
  const canAssign = getUserRole() === 'SITE_MANAGER';
  const assigned = assignment?.status === 'assigned';
  const saving = assignment?.status === 'saving';

  return (
    <article aria-labelledby="video-analysis-title" className={`mt-4 min-w-0 rounded-[22px] border p-4 ${severity === 'HIGH' ? 'border-[#f4c5c1] bg-[#fff3f1]' : 'border-[#e0e7eb] bg-[#f7f9fa]'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-extrabold ${levelMeta?.style ?? UNKNOWN_LEVEL.style}`}>
          {levelMeta?.label ?? (severity ? level : UNKNOWN_LEVEL.label)}
        </span>
        {needsReview && <RiskReviewBadge />}
      </div>
      <h2 id="video-analysis-title" tabIndex={-1} className="mt-2 text-xl leading-snug font-black break-words">{risk.hazard || '위험 요소 감지'}</h2>
      {risk.riskType && <p className="mt-1 text-sm font-semibold break-words text-[#586975]">{risk.riskType}</p>}

      {risk.riskLevel === 'HIGH' && (
        <p className="mt-3 flex gap-2 rounded-xl bg-[#ffe6e3] px-3 py-2.5 text-sm leading-5 font-bold text-[#962628]">
          <AppIcon name="warning" className="size-5 shrink-0" />
          작업을 멈추고 안전한 장소로 이동해 주세요.
        </p>
      )}

      <RiskThumbnail imageUrl={risk.imageUrl} bbox={risk.bbox} hazard={risk.hazard} />

      {canAssign ? (
        <button type="button" className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#d9e2e7] bg-white px-3 text-sm font-bold text-[#263b49] hover:bg-[#eef2f5] disabled:opacity-60" disabled={saving || assigned} onClick={() => onAssign(risk.riskId)}>
          <AppIcon name={assigned ? 'check' : 'user'} className="size-4" />
          {assigned ? '내 담당으로 지정됨' : saving ? '담당자 지정 중…' : '처리 담당하기'}
        </button>
      ) : (
        <p className="mt-3 text-xs leading-5 text-[#586975]">현장 관리자 계정에서 처리 담당을 지정할 수 있어요.</p>
      )}
      {assignment?.error && <p className="mt-2 text-xs leading-5 font-semibold text-[#aa2526]" role="alert">{assignment.error}</p>}
    </article>
  );
}

function StatusResult({ result }) {
  const noRisks = result.status === 'COMPLETED';
  const failed = result.status === 'FAILED';
  const title = noRisks ? '위험사항 없음' : failed ? '영상 분석 실패' : '분석 결과를 확인하지 못했어요';
  const description = noRisks
    ? '영상에서 위험 요소가 감지되지 않았어요.'
    : result.analysisError || (result.status === 'TIMEOUT' ? '5분 동안 분석 결과가 도착하지 않았어요.' : '영상 분석 결과를 가져올 수 없었어요.');

  return (
    <div className="mt-4 text-center">
      <span className={`mx-auto grid size-14 place-items-center rounded-2xl ${noRisks ? 'bg-[#e4f4eb] text-[#236649]' : 'bg-[#fff0e4] text-[#a94c0b]'}`}>
        <AppIcon name={noRisks ? 'check' : 'warning'} className="size-7" />
      </span>
      <h2 id="video-analysis-title" tabIndex={-1} className="mt-3 text-xl font-black">{title}</h2>
      <p className="mt-2 text-sm leading-6 break-words text-[#586975]">{description}</p>
    </div>
  );
}

export default function WorkerVideoAnalysisDialog({ analysis, onClose }) {
  const dialogRef = useRef(null);
  const activeAssignmentRef = useRef(null);
  const [showResults, setShowResults] = useState(false);
  const [index, setIndex] = useState(0);
  const [assignments, setAssignments] = useState({});
  const { startedAt, videoCount, results } = analysis;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      activeAssignmentRef.current?.abort();
      dialog.close();
    };
  }, []);

  useEffect(() => {
    if (showResults) dialogRef.current.querySelector('#video-analysis-title')?.focus();
  }, [showResults, index]);

  const cards = results?.flatMap(result =>
    result.status === 'COMPLETED' && result.riskIssues.length > 0
      ? result.riskIssues.map(risk => ({ result, risk }))
      : [{ result }],
  );
  const card = cards?.[index];
  const assignment = assignments[card?.risk?.riskId];
  const saving = assignment?.status === 'saving';
  const lastCard = index === cards?.length - 1;

  async function assignToCurrentManager(riskId) {
    if (activeAssignmentRef.current) return;
    const controller = new AbortController();
    activeAssignmentRef.current = controller;
    setAssignments(current => ({ ...current, [riskId]: { status: 'saving' } }));

    try {
      const loginId = getCurrentLoginId();
      if (!loginId) throw new Error('로그인 계정을 확인할 수 없습니다. 다시 로그인해 주세요.');

      const managers = await getManagers({ signal: controller.signal });
      controller.signal.throwIfAborted();
      const manager = managers.find(item => item.loginId === loginId);
      if (!Number.isSafeInteger(manager?.id) || manager.id <= 0) {
        throw new Error('현재 계정을 지정 가능한 담당자 목록에서 찾을 수 없습니다.');
      }

      await assignRiskManager(riskId, manager.id);
      if (!controller.signal.aborted) {
        setAssignments(current => ({ ...current, [riskId]: { status: 'assigned' } }));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setAssignments(current => ({ ...current, [riskId]: { error: error.message || '담당자를 지정하지 못했습니다.' } }));
      }
    } finally {
      activeAssignmentRef.current = null;
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[390px] overflow-y-auto overscroll-contain rounded-[28px] border border-[#e0e7eb] bg-white p-5 text-[#14232e] shadow-2xl backdrop:bg-[#11222e]/60 backdrop:backdrop-blur-sm"
      aria-labelledby="video-analysis-title"
      onCancel={event => {
        event.preventDefault();
        if (showResults && !saving) onClose();
      }}
    >
      {showResults ? (
        <>
          <header className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-extrabold text-[#3f5261]">
              분석 결과
              {cards.length > 1 && <span className="rounded-full bg-[#eef3f6] px-2 py-1 text-xs tabular-nums">{index + 1} / {cards.length}</span>}
            </p>
            <button className="grid size-10 place-items-center rounded-full bg-[#f1f4f6] text-[#455965] hover:bg-[#e7edf0] disabled:opacity-50" type="button" aria-label="결과 닫기" disabled={saving} onClick={onClose}>
              <AppIcon name="close" className="size-5" />
            </button>
          </header>
          {videoCount > 1 && <p className="mt-2 text-xs break-all text-[#586975]">{card.result.fileName}</p>}
          {card.risk
            ? <RiskResult key={index} risk={card.risk} assignment={assignment} onAssign={assignToCurrentManager} />
            : <StatusResult result={card.result} />}
          <div className="mt-5 flex gap-2">
            {index > 0 && (
              <button type="button" className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl border border-[#dce5e9] text-sm font-bold text-[#455965] hover:bg-[#f5f8f9] disabled:opacity-50" disabled={saving} onClick={() => setIndex(index - 1)}>
                <AppIcon name="chevronLeft" className="size-4" />이전
              </button>
            )}
            <button type="button" className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-app-accent px-3 text-sm font-extrabold text-[#241304] hover:bg-[#ff9a48] disabled:opacity-50" disabled={saving} onClick={lastCard ? onClose : () => setIndex(index + 1)}>
              {lastCard ? '확인' : '다음'}
              {!lastCard && <AppIcon name="chevronRight" className="size-4" />}
            </button>
          </div>
        </>
      ) : (
        <AnalysisProgress startedAt={startedAt} videoCount={videoCount} finished={Boolean(results)} onFinished={setShowResults} />
      )}
    </dialog>
  );
}
