import { getCollectionReport } from '../api/reports';
import { loadPdfImage } from '../utils/image';

export async function loadCollectionReportPdfData(reportId, options = {}) {
  const report = await getCollectionReport(reportId, options);
  const [analysisStart, analysisEnd] = (report.analysisPeriod ?? '').split('~').map(value => value.trim().replaceAll('-', '.'));
  const match = /^(\d{4})\.(\d{1,2})\.\d{1,2}$/.exec(analysisEnd ?? '');
  if (!analysisStart || !match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    throw new Error('보고서 분석 기간 형식이 올바르지 않습니다.');
  }

  const year = Number(match[1]) + (Number(match[2]) === 12 ? 1 : 0);
  const month = Number(match[2]) % 12 + 1;
  const createdAt = `${year}.${String(month).padStart(2, '0')}.01`;
  const risks = await Promise.all(report.content.risks.map(async risk => {
    if (!risk.imageUrl) return risk;
    const image = await loadPdfImage(risk.imageUrl, options);
    return { ...risk, imageUrl: image.dataUrl, imageWidth: image.width, imageHeight: image.height };
  }));

  return {
    ...report.content,
    id: `REPORT-${String(report.reportId).padStart(3, '0')}`,
    reportId: report.reportId,
    title: report.title,
    siteName: report.siteName ?? '-',
    analysisStart,
    analysisEnd,
    createdAt,
    risks,
  };
}

export function reportPdfFileName(data) {
  return `${(data.title ?? '종합 보고서').replace(/[\\/:*?"<>|]/g, '_')}.pdf`;
}

export function reportPdfPageCount(data) {
  return 3 + Math.ceil(data.risks.length / 2);
}
