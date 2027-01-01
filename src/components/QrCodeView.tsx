import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeViewProps {
  url: string;
  code: string;
  size?: number;
  showDownloads?: boolean;
  className?: string;
}

export function QrCodeView({
  url,
  code,
  size = 168,
  showDownloads = true,
  className = '',
}: QrCodeViewProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: Math.max(size * 2, 320),
      margin: 2,
      color: {
        dark: '#080D18',
        light: '#FFFFFF',
      },
    })
      .then((res) => {
        if (active) {
          setDataUrl(res);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Unable to generate QR code.');
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  const handleDownloadPng = async () => {
    try {
      const pngUrl = await QRCode.toDataURL(url, {
        width: 720,
        margin: 2,
        color: { dark: '#080D18', light: '#FFFFFF' },
      });
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `anbusoft-${code}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setError('PNG download failed.');
    }
  };

  const handleDownloadSvg = async () => {
    try {
      const svgString = await QRCode.toString(url, {
        type: 'svg',
        width: 360,
        margin: 2,
        color: { dark: '#080D18', light: '#FFFFFF' },
      });
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `anbusoft-${code}.svg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      setError('SVG download failed.');
    }
  };

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      <div
        className="flex items-center justify-center rounded-xl bg-white p-2.5"
        style={{ width: size + 20, height: size + 20 }}
      >
        {error ? (
          <span className="px-2 text-center text-xs text-rose-600">{error}</span>
        ) : dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR code for ${url}`}
            width={size}
            height={size}
            className="block rounded"
          />
        ) : (
          <div
            className="animate-pulse rounded bg-slate-200"
            style={{ width: size, height: size }}
            aria-label="Generating QR code"
          />
        )}
      </div>

      {showDownloads && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            SVG
          </button>
        </div>
      )}
    </div>
  );
}
