import React, { useRef } from 'react';
import { Download, FileJson, FileSpreadsheet, Upload } from 'lucide-react';

interface DataPortBarProps {
  label?: string;
  onExportCsv: () => void;
  onExportJson: () => void;
  onDownloadTemplate: () => void;
  onImportFile: (file: File) => void | Promise<void>;
}

export const DataPortBar: React.FC<DataPortBarProps> = ({
  label,
  onExportCsv,
  onExportJson,
  onDownloadTemplate,
  onImportFile,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void onImportFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && <span className="text-xs font-semibold text-[#565E59] mr-1">{label}:</span>}
      <button
        type="button"
        onClick={onExportCsv}
        className="h-9 px-3 rounded-xl border border-[#D4D8D1] bg-white text-xs font-semibold text-[#141715] flex items-center gap-1.5 hover:bg-[#F2F4F1] cursor-pointer"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        <span>CSV</span>
      </button>
      <button
        type="button"
        onClick={onExportJson}
        className="h-9 px-3 rounded-xl border border-[#D4D8D1] bg-white text-xs font-semibold text-[#141715] flex items-center gap-1.5 hover:bg-[#F2F4F1] cursor-pointer"
      >
        <FileJson className="w-3.5 h-3.5" />
        <span>JSON</span>
      </button>
      <button
        type="button"
        onClick={onDownloadTemplate}
        className="h-9 px-3 rounded-xl border border-[#D4D8D1] bg-white text-xs font-semibold text-[#141715] flex items-center gap-1.5 hover:bg-[#F2F4F1] cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Template</span>
      </button>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="h-9 px-3 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#143326] cursor-pointer"
      >
        <Upload className="w-3.5 h-3.5" />
        <span>Import</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.json"
        onChange={handleChange}
        className="hidden"
      />
    </div>
  );
};
