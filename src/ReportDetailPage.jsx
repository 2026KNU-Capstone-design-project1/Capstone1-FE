import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppIcon from './components/AppIcon';
import { ReportPdfDocument } from './components/reports/ReportPdfDocument';
import PdfPreviewWorkspace from './components/reports/PdfPreviewWorkspace';
import { loadCollectionReportPdfData, reportPdfFileName, reportPdfPageCount } from './data/collectionReportPdfData';

export default function ReportDetailPage() {
  const { reportId } = useParams();
  const [zoom, setZoom] = useState(100);
  const [pdfData, setPdfData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const pdfDocument = useMemo(() => pdfData ? <ReportPdfDocument data={pdfData} /> : null, [pdfData]);

  useEffect(() => {
    const controller = new AbortController();
    setPdfData(null);
    setError('');
    setIsLoading(true);
    const apiId = /^REPORT-(\d+)$/i.test(reportId) ? Number(reportId.match(/\d+$/)[0]) : reportId;
    loadCollectionReportPdfData(apiId, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setPdfData(data); })
      .catch(requestError => { if (requestError.name !== 'AbortError') setError(requestError.message || '종합 보고서를 불러오지 못했습니다.'); })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [reportId]);

  if (isLoading) return <section className="grid min-h-[calc(100vh-126px)] place-items-center text-app-muted">종합 보고서를 불러오는 중입니다.</section>;

  if (!pdfData || !pdfDocument) {
    return (
      <section className="grid min-h-[calc(100vh-126px)] place-items-center rounded-xl border border-app-border bg-app-panel p-8 text-center">
        <div>
          <AppIcon name="report" className="mx-auto h-12 w-12 text-app-muted" />
          <h2 className="mt-4 text-xl font-bold text-app-text">{error || '보고서를 찾을 수 없습니다.'}</h2>
          <Link className="mt-5 inline-flex text-sm font-medium text-app-accent hover:underline" to="/reports">보고서 목록으로 돌아가기</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="report-detail-section relative min-w-0 pb-1" style={{ maxWidth: 'calc(100vw - 40px)' }} aria-labelledby="report-detail-title">
      <PdfPreviewWorkspace
        document={pdfDocument}
        fileName={reportPdfFileName(pdfData)}
        report={{ ...pdfData, name: pdfData.title }}
        reportTypeLabel="정기 보고서"
        totalPages={reportPdfPageCount(pdfData)}
        zoom={zoom}
        setZoom={setZoom}
      />
    </section>
  );
}
