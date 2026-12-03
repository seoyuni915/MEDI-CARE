// 인바디 건강리포트 PDF 생성(Canvas → JPEG → 표준 PDF 1.4 바이너리) · 다운로드 · 공유 유틸
import { Platform, Share } from 'react-native';

export interface ReportExportData {
  ym: string;
  userName?: string;
  score: number;
  scoreSubtitle: string;
  heightCm: number;
  weight: number;
  muscle: number;
  bodyFat: number;
  bmi: number;
  hba1c: number;
  adherence: number;
  evals: {
    weight: { label: string; color: string; percent: number };
    muscle: { label: string; color: string; percent: number };
    bodyFat: { label: string; color: string; percent: number };
    bmi: { label: string; color: string; percent: number };
    hba1c: { label: string; color: string; percent: number };
    adherence: { label: string; color: string; percent: number };
  };
}

export function buildReportSummaryText(d: ReportExportData): string {
  return [
    `[MEDI:CARE 인바디 건강리포트 · ${d.ym}]`,
    d.userName ? `회원명: ${d.userName}` : '',
    `종합 건강 점수: ${d.score}점 (${d.scoreSubtitle})`,
    `신장 기준: ${d.heightCm} cm`,
    '',
    '■ 체성분 · 골격근 · 지방 분석',
    `- 체중: ${d.weight.toFixed(1)} kg (${d.evals.weight.label})`,
    `- 골격근량: ${d.muscle.toFixed(1)} kg (${d.evals.muscle.label})`,
    `- 체지방량: ${d.bodyFat.toFixed(1)} kg (${d.evals.bodyFat.label})`,
    '',
    '■ 대사 · 만성질환 지표 평가',
    `- 체질량지수(BMI): ${d.bmi.toFixed(1)} kg/m² (${d.evals.bmi.label})`,
    `- 당화혈색소 추정치(HbA1c): ${d.hba1c.toFixed(1)}% (${d.evals.hba1c.label})`,
    `- 월간 복약 순응도: ${Math.round(d.adherence)}% (${d.evals.adherence.label})`,
  ]
    .filter(Boolean)
    .join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// JPEG 바이트 배열을 A4 크기(595.28 x 841.89 pt) 단일 페이지 PDF 1.4 바이너리로 래핑
function wrapJpegAsPdf(jpegBytes: Uint8Array, imgWidth: number, imgHeight: number): Uint8Array {
  const encoder = new TextEncoder();
  const pageW = 595.28;
  const pageH = 841.89;
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    length += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    length += b.length;
  };
  const startObj = (num: number) => {
    offsets[num] = length;
    pushStr(`${num} 0 obj\n`);
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  startObj(3);
  pushStr(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );

  startObj(4);
  pushStr(
    `<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  startObj(5);
  pushStr(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefPos = length;
  pushStr('xref\n0 6\n0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function renderReportCanvasPdfBlob(d: ReportExportData): Blob | null {
  if (typeof document === 'undefined') return null;
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const font = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

  // 배경
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // 상단 헤더
  ctx.fillStyle = '#0F766E';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('MEDI:CARE', 80, 108);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 24px ${font}`;
  ctx.fillText(`인바디 종합 건강리포트 · ${d.ym}`, 285, 108);

  if (d.userName) {
    ctx.fillStyle = '#334155';
    ctx.font = `700 24px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(`회원명: ${d.userName}`, W - 80, 108);
    ctx.textAlign = 'left';
  }

  // 종합 점수 다크 카드
  drawRoundedRect(ctx, 80, 150, W - 160, 210, 32);
  ctx.fillStyle = '#1E293B';
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 20px ${font}`;
  ctx.fillText(`MEDI:CARE INBODY REPORT · ${d.ym}`, 124, 210);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 38px ${font}`;
  ctx.fillText('종합 건강 점수', 124, 268);

  ctx.fillStyle = '#34D399';
  ctx.font = `600 24px ${font}`;
  ctx.fillText(d.scoreSubtitle, 124, 318);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#34D399';
  ctx.font = `800 74px ${font}`;
  ctx.fillText(`${d.score}`, W - 168, 286);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `700 30px ${font}`;
  ctx.fillText('점', W - 124, 284);
  ctx.textAlign = 'left';

  // 카드 1: 체성분 · 골격근 · 지방 분석
  const card1Y = 400;
  drawRoundedRect(ctx, 80, card1Y, W - 160, 500, 32);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('체성분 · 골격근 · 지방 분석', 124, card1Y + 68);

  // 신장 배지
  drawRoundedRect(ctx, W - 310, card1Y + 34, 186, 46, 16);
  ctx.fillStyle = '#E6F7F2';
  ctx.fill();
  ctx.fillStyle = '#0F766E';
  ctx.font = `700 22px ${font}`;
  ctx.textAlign = 'center';
  ctx.fillText(`신장 ${d.heightCm}cm 기준`, W - 217, card1Y + 64);
  ctx.textAlign = 'left';

  // 스케일 라벨
  const barX = 290;
  const barW = W - 160 - 254;
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 20px ${font}`;
  ctx.fillText('표준이하', barX, card1Y + 128);
  ctx.fillStyle = '#14806C';
  ctx.font = `800 20px ${font}`;
  ctx.textAlign = 'center';
  ctx.fillText('표준', barX + barW * 0.5, card1Y + 128);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 20px ${font}`;
  ctx.textAlign = 'right';
  ctx.fillText('표준이상', barX + barW, card1Y + 128);
  ctx.textAlign = 'left';

  const bodyRows = [
    { label: '체중', val: `${d.weight.toFixed(1)} kg (${d.evals.weight.label})`, ev: d.evals.weight },
    { label: '골격근량', val: `${d.muscle.toFixed(1)} kg (${d.evals.muscle.label})`, ev: d.evals.muscle },
    { label: '체지방량', val: `${d.bodyFat.toFixed(1)} kg (${d.evals.bodyFat.label})`, ev: d.evals.bodyFat },
  ];

  bodyRows.forEach((row, idx) => {
    const ry = card1Y + 186 + idx * 104;
    ctx.fillStyle = '#1E293B';
    ctx.font = `700 26px ${font}`;
    ctx.fillText(row.label, 124, ry + 18);

    drawRoundedRect(ctx, barX, ry, barW, 22, 11);
    ctx.fillStyle = '#E8EDF3';
    ctx.fill();

    const fillW = Math.max(24, (barW * row.ev.percent) / 100);
    drawRoundedRect(ctx, barX, ry, fillW, 22, 11);
    ctx.fillStyle = row.ev.color;
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = row.ev.color;
    ctx.font = `800 24px ${font}`;
    ctx.fillText(row.val, barX + barW, ry + 56);
    ctx.textAlign = 'left';
  });

  // 카드 2: 대사 · 만성질환 지표 평가
  const card2Y = 940;
  drawRoundedRect(ctx, 80, card2Y, W - 160, 480, 32);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('대사 · 만성질환 지표 평가', 124, card2Y + 68);

  const metaRows = [
    { label: '체질량지수 (BMI)', val: `${d.bmi.toFixed(1)} kg/m² · ${d.evals.bmi.label}`, ev: d.evals.bmi },
    { label: '당화혈색소 추정치 (HbA1c)', val: `${d.hba1c.toFixed(1)} % · ${d.evals.hba1c.label}`, ev: d.evals.hba1c },
    { label: '월간 복약 순응도', val: `${Math.round(d.adherence)} % · ${d.evals.adherence.label}`, ev: d.evals.adherence },
  ];

  const metaW = W - 248;
  metaRows.forEach((row, idx) => {
    const ry = card2Y + 148 + idx * 110;
    ctx.fillStyle = '#334155';
    ctx.font = `700 25px ${font}`;
    ctx.fillText(row.label, 124, ry);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.ev.color;
    ctx.font = `800 25px ${font}`;
    ctx.fillText(row.val, 124 + metaW, ry);
    ctx.textAlign = 'left';

    drawRoundedRect(ctx, 124, ry + 20, metaW, 18, 9);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();

    const fillW = Math.max(24, (metaW * row.ev.percent) / 100);
    drawRoundedRect(ctx, 124, ry + 20, fillW, 18, 9);
    ctx.fillStyle = row.ev.color;
    ctx.fill();
  });

  // 하단 진료 참고 문구
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 20px ${font}`;
  ctx.fillText('※ 본 리포트는 MEDI:CARE 기록 데이터를 기반으로 생성된 건강 관리 참고 자료입니다.', 80, H - 110);
  ctx.fillText('진료 상담 시 담당 의료진과 함께 확인해 주세요.', 80, H - 76);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const b64 = dataUrl.split(',')[1];
  if (!b64) return null;
  const binary = atob(b64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    jpegBytes[i] = binary.charCodeAt(i);
  }
  const pdfBytes = wrapJpegAsPdf(jpegBytes, W, H);
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

async function copyTextFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(ta);
      return copied;
    }
  } catch {
    return false;
  }
  return false;
}

export async function saveHealthReportPdf(
  d: ReportExportData,
): Promise<{ status: 'downloaded' | 'shared' | 'copied' | 'failed'; message: string }> {
  const summaryText = buildReportSummaryText(d);
  const safeYm = d.ym.replace(/[^0-9.-]/g, '') || 'report';
  const filename = `MEDI-CARE_건강리포트_${safeYm}.pdf`;

  if (Platform.OS !== 'web') {
    try {
      await Share.share({
        title: `MEDI:CARE 인바디 건강리포트 (${d.ym})`,
        message: summaryText,
      });
      return { status: 'shared', message: '리포트 공유 창을 열었어요.' };
    } catch {
      return { status: 'failed', message: '리포트를 저장하거나 공유하지 못했어요.' };
    }
  }

  try {
    const pdfBlob = renderReportCanvasPdfBlob(d);
    if (pdfBlob) {
      // 모바일 브라우저에서 파일 공유 시트 지원 시 PDF 파일 직접 공유/저장
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      const isMobileUa =
        typeof nav?.userAgent === 'string' &&
        /iPhone|iPad|iPod|Android/i.test(nav.userAgent);

      if (isMobileUa && typeof File !== 'undefined' && nav?.share && nav?.canShare) {
        const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
        if (nav.canShare({ files: [pdfFile] })) {
          try {
            await nav.share({
              title: `MEDI:CARE 인바디 건강리포트 (${d.ym})`,
              files: [pdfFile],
            });
            return { status: 'shared', message: 'PDF 파일 공유·저장 창을 열었어요.' };
          } catch (err) {
            if ((err as { name?: string })?.name === 'AbortError') {
              return { status: 'shared', message: '' };
            }
          }
        }
      }

      // 데스크톱 / 일반 브라우저 직접 PDF 파일 다운로드
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return {
        status: 'downloaded',
        message: `${filename} 파일이 저장되었어요.`,
      };
    }
  } catch {
    // fallback below
  }

  const copied = await copyTextFallback(summaryText);
  if (copied) {
    return {
      status: 'copied',
      message: '브라우저에서 PDF 다운로드가 제한되어 리포트 요약을 클립보드에 복사했어요.',
    };
  }
  return { status: 'failed', message: '리포트 PDF를 생성하지 못했어요.' };
}

export async function shareHealthReportForClinic(
  d: ReportExportData,
): Promise<{ status: 'shared' | 'copied' | 'failed'; message: string }> {
  const summaryText = buildReportSummaryText(d);
  const title = `MEDI:CARE 인바디 건강리포트 (${d.ym})`;

  if (Platform.OS !== 'web') {
    try {
      await Share.share({ title, message: summaryText });
      return { status: 'shared', message: '' };
    } catch {
      return { status: 'failed', message: '공유 창을 열지 못했어요.' };
    }
  }

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.share) {
    try {
      // PDF 파일 첨부 공유 우선 시도
      const pdfBlob = renderReportCanvasPdfBlob(d);
      const safeYm = d.ym.replace(/[^0-9.-]/g, '') || 'report';
      if (pdfBlob && typeof File !== 'undefined' && nav.canShare) {
        const pdfFile = new File([pdfBlob], `MEDI-CARE_건강리포트_${safeYm}.pdf`, {
          type: 'application/pdf',
        });
        if (nav.canShare({ files: [pdfFile] })) {
          await nav.share({ title, text: summaryText, files: [pdfFile] });
          return { status: 'shared', message: '' };
        }
      }
      await nav.share({ title, text: summaryText });
      return { status: 'shared', message: '' };
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { status: 'shared', message: '' };
      }
    }
  }

  const copied = await copyTextFallback(summaryText);
  if (copied) {
    return {
      status: 'copied',
      message: '진료 시 공유할 수 있도록 건강리포트 요약을 클립보드에 복사했어요. 카카오톡·메모 등에 붙여넣어 공유해 보세요.',
    };
  }
  return { status: 'failed', message: summaryText };
}
