import { getVideoAnalysis } from '../api/video';

export const ANALYSIS_TIMEOUT_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 5000;

function waitForNextPoll(delay, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, delay);

    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }

    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function startVideoAnalysis(videoId, signal) {
  const startedAt = performance.now();
  return { startedAt, result: waitForVideoAnalysis(videoId, signal, startedAt) };
}

async function waitForVideoAnalysis(videoId, pageSignal, analysisStartedAt) {
  const timeout = new AbortController();
  const signal = AbortSignal.any([pageSignal, timeout.signal]);
  const deadline = analysisStartedAt + ANALYSIS_TIMEOUT_MS;
  // Allow the final scheduled check to read a backend timeout at the five-minute mark.
  const timer = setTimeout(() => timeout.abort(), ANALYSIS_TIMEOUT_MS + POLL_INTERVAL_MS);

  try {
    if (!Number.isSafeInteger(videoId) || videoId <= 0) {
      throw new Error('업로드 응답에서 영상 ID를 확인하지 못했습니다.');
    }

    while (true) {
      signal.throwIfAborted();
      const startedAt = performance.now();
      const result = await getVideoAnalysis(videoId, signal).catch(error => {
        signal.throwIfAborted();
        if (error instanceof TypeError || error.status === 408 || error.status === 429 || error.status >= 500) return undefined;
        throw error;
      });

      if (result?.status === 'FAILED') return result;
      if (result?.status === 'COMPLETED' && Array.isArray(result.riskIssues)) return result;
      if (result !== undefined && result?.status !== 'PENDING' && result?.status !== 'PROCESSING') {
        throw new Error('영상 분석 응답 형식이 올바르지 않습니다.');
      }

      if (startedAt >= deadline) return { status: 'TIMEOUT' };
      const nextPoll = Math.min(startedAt + POLL_INTERVAL_MS, deadline);
      await waitForNextPoll(Math.max(0, nextPoll - performance.now()), signal);
    }
  } catch (error) {
    if (pageSignal.aborted) return { status: 'CANCELLED' };
    if (timeout.signal.aborted) return { status: 'TIMEOUT' };
    return { status: 'LOOKUP_FAILED', analysisError: error.message };
  } finally {
    clearTimeout(timer);
  }
}
